import { randomUUID, createHash } from 'node:crypto'
import { RuntimeError, requireInput } from './runtime-tools.mjs'

// Only hold short-lived snapshots in this gateway. An interrupted connection
// never cancels the request and a GET never calls a model or business tool.
export function runRegistry() {
  const runs = new Map()
  function lookup(id, owner) {
    for (const [key, run] of runs) if (run.until < Date.now()) runs.delete(key)
    const current = runs.get(id)
    if (!current || current.owner !== owner) throw new RuntimeError(404, 'Run not found')
    return current
  }
  function state(id, owner, canReview, decision) {
    const run = lookup(id, owner)
    const view = run.view
    if (decision !== undefined) {
      if (!canReview || !view.review?.allowed) throw new RuntimeError(403, 'Access denied')
      requireInput(['approve', 'reject'].includes(decision))
      // This records the decision only. No external orders, transfers or messages.
      if (view.status === 'approval') {
        view.status = decision === 'approve' ? 'approved' : 'rejected'
        view.transaction = randomUUID()
        run.decision = decision
      } else if (decision !== run.decision) throw new RuntimeError(409, 'Already decided')
    }
    return view
  }
  async function stream(res, id, owner, canReview, input, path, execute) {
    requireInput(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id))
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([path, input]))
      .digest('hex')
    for (const [key, item] of runs) if (item.until < Date.now()) runs.delete(key)
    const previous = runs.get(id)
    if (previous && (previous.owner !== owner || previous.fingerprint !== fingerprint))
      throw new RuntimeError(409, 'Run ID already in use')
    if (!previous && runs.size >= 512) throw new RuntimeError(429, 'Rate limit')
    const run = previous ?? {
      owner,
      fingerprint,
      until: Date.now() + 900000,
      view: { runId: id, status: 'running' },
    }
    runs.set(id, run)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    })
    function emit(event) {
      if (!res.destroyed && !res.writableEnded)
        res.write('data: ' + JSON.stringify({ runId: id, ...event }) + '\n\n')
    }
    if (!previous) {
      emit({ type: 'start' })
      try {
        const result = await execute((step) => {
          if (step.delta) {
            run.view.text = ((run.view.text || '') + step.delta).slice(0, 12000)
            delete run.view.step
            emit({ type: 'delta', text: step.delta })
          } else {
            run.view.step = step
            run.view.text = ''
            emit({ type: 'step', step })
          }
        })
        const { evidence, metadata } = result
        const count = Number(evidence?.facts.find((f) => f.key === 'inventory')?.value)
        const review =
          input.block === 'actions' &&
          evidence?.metric === 'inventory' &&
          Number.isSafeInteger(count) &&
          count > 0
            ? {
                action: 'Review replenishment',
                target: metadata.source,
                quantity: count,
                approver: 'COO',
                allowed: canReview,
              }
            : undefined
        run.view = { runId: id, status: review ? 'approval' : 'completed', result, review }
      } catch (err) {
        run.view = { runId: id, status: 'failed', code: err instanceof RuntimeError ? err.status : 502 }
      }
    }
    emit({ type: 'snapshot', snapshot: run.view })
    res.end()
  }
  return { stream, state }
}

// Consume native Responses or Chat Completions frames. The provider's
// completion marker remains mandatory even when we already have text.
export async function readProviderStream(response, chat, progress) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '',
    content = '',
    usage,
    stop,
    total = 0
  const calls = []
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.length
      if (total > 1000000) throw new RuntimeError(502, 'Response too large')
      buffer += value
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop()
      for (const frame of frames) {
        const data = frame
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trimStart())
          .join('\n')
        if (!data) continue
        if (data === '[DONE]') {
          if (chat && ['stop', 'tool_calls'].includes(stop)) {
            const message = { role: 'assistant', content }
            if (calls.length) message.tool_calls = calls
            return { choices: [{ message }], usage }
          }
          throw new RuntimeError(502, 'Incomplete stream')
        }
        const event = JSON.parse(data)
        if (event.error || event.type === 'error') throw new RuntimeError(502, 'Model failed')
        if (!chat && event.type === 'response.completed') {
          if (event.response?.status !== 'completed') throw new RuntimeError(502, 'Incomplete stream')
          return event.response
        }
        const choice = event.choices?.[0]
        if (chat) {
          usage = event.usage ?? usage
          stop = choice?.finish_reason ?? stop
          for (const item of choice?.delta?.tool_calls ?? []) {
            requireInput(Number.isInteger(item.index) && item.index >= 0 && item.index < 3)
            const call = (calls[item.index] ??= {
              id: '',
              type: 'function',
              function: { name: '', arguments: '' },
            })
            call.id += item.id ?? ''
            call.function.name += item.function?.name ?? ''
            call.function.arguments += item.function?.arguments ?? ''
          }
        }
        const delta = chat
          ? choice?.delta?.content
          : event.type === 'response.output_text.delta'
            ? event.delta
            : null
        if (typeof delta === 'string' && delta) {
          content += delta
          if (content.length > 12000) throw new RuntimeError(502, 'Response too large')
          progress({ delta })
        }
      }
    }
    throw new RuntimeError(502, 'Incomplete stream')
  } finally {
    await reader.cancel().catch(() => {})
  }
}
