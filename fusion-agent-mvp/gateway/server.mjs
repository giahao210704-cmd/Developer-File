import { oracleVersion, compile, validLayout } from './oracle.mjs'
import http from 'node:http'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { capabilities, createRuntime, services } from './agent-runtime.mjs'
import { runRegistry } from './run-events.mjs'
import { RuntimeError, requireInput } from './runtime-tools.mjs'

const design = JSON.parse(readFileSync(new URL('./Thiết kế.json', import.meta.url), 'utf8'))
const providers = ['openai', 'glm']
const levels = [0.05, 0.2, 0.5, 1, 3, 10, 30, 60]
const send = (res, status, body) =>
  res
    .writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    .end(JSON.stringify(body))
function checked(value, origin) {
  const u = new URL(value)
  if (u.protocol !== 'https:' || u.origin !== origin || u.username || u.password || u.hash || u.search)
    throw Error('Invalid provider origin')
  return u.href
}
export function configuration(env) {
  const backend = new URL(env.STUDIO_BACKEND || 'http://127.0.0.1:3000')
  if (
    backend.protocol !== 'http:' ||
    !['127.0.0.1', 'studio', 'localhost', 'studio-blue', 'studio-green'].includes(backend.hostname) ||
    backend.href !== backend.origin + '/'
  )
    throw Error('Invalid internal backend')
  const models = {}
  for (const name of providers) {
    const prefix = name.toUpperCase()
    const origin = name === 'openai' ? 'https://api.openai.com' : 'https://api.z.ai'
    const model = env[prefix + '_MODEL'] || design[name].model
    if (!/^[a-zA-Z0-9_.:-]{1,90}$/.test(model)) throw Error('Invalid model')
    models[name] = {
      model,
      key: env[prefix + '_API_KEY'],
      endpoint: checked(env[prefix + '_ENDPOINT'] || design[name].endpoint, origin),
      probe: checked(design[name].models, origin),
    }
  }
  const token = env.STUDIO_ACCESS_TOKEN?.length >= 32 ? env.STUDIO_ACCESS_TOKEN : null
  const oci =
    token && env.STUDIO_OCI_SECRET?.length >= 32
      ? {
          key: env.STUDIO_OCI_SECRET,
          operations: (env.STUDIO_OCI_OPERATIONS || '').split(',').map((s) => s.trim()),
        }
      : null
  let mcp
  if (env.STUDIO_MCP_URL) {
    const url = new URL(env.STUDIO_MCP_URL)
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hash ||
      url.search ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(env.STUDIO_MCP_READ_TOOL || '')
    )
      throw Error('Invalid approved MCP reader')
    mcp = { url: url.href, tool: env.STUDIO_MCP_READ_TOOL }
  }
  return {
    backend,
    oci,
    mcp,
    token,
    local: env.STUDIO_LOCAL_RUNTIME === '1' && !env.STUDIO_PROXY_SECRET,
    proxySecret: env.STUDIO_PROXY_SECRET,
    models,
    share: env.STUDIO_SHARE_AGGREGATES === 'true',
  }
}

// Operator-only probes. No message, payment, query result or credential is returned.
export async function probe(name, env, transport = fetch) {
  const model = configuration(env).models[name]
  let url,
    method = 'GET',
    headers = {},
    body
  if (providers.includes(name) && model.key) {
    url = model.probe
    headers.Authorization = 'Bearer ' + model.key
  }
  if (name === 'gmail' && env.GMAIL_ACCESS_TOKEN) {
    url = checked(design.gmail, 'https://gmail.googleapis.com')
    headers.Authorization = 'Bearer ' + env.GMAIL_ACCESS_TOKEN
  }
  if (
    name === 'supabase' &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL) &&
    env.SUPABASE_ANON_KEY
  ) {
    url = env.SUPABASE_URL + '/auth/v1/health'
    headers.apikey = env.SUPABASE_ANON_KEY
  }
  if (name === 'paypal' && env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET) {
    url = checked(design.paypal, 'https://api-m.sandbox.paypal.com')
    method = 'POST'
    headers.Authorization =
      'Basic ' + Buffer.from(env.PAYPAL_CLIENT_ID + ':' + env.PAYPAL_CLIENT_SECRET).toString('base64')
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = 'grant_type=client_credentials'
  }
  if (name === 'pubmed') url = design.pubmed
  if (!url) return { name, state: 'missing' }
  try {
    const response = await transport(url, {
      method,
      headers,
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    await response.body?.cancel()
    return { name, state: response.ok ? 'reachable' : 'refused', status: response.status }
  } catch {
    return { name, state: 'unreachable' }
  }
}
async function ask(config, input, transport) {
  const { provider, prompt, scope, locale } = input
  const { endpoint, model, key } = config.models[provider]
  let instructions =
    'Answer in ' +
    locale +
    '. You are a read-only ' +
    scope +
    ' advisor. Give evidence, operational risk, and one next step. Never claim to execute a change. Do not ask for secrets.'
  if (config.share && scope === 'retail') {
    const response = await fetch(
      config.backend.origin + '/api/fusion/retail?source=Vietnam%20retail%20network',
      { redirect: 'error', signal: AbortSignal.timeout(5000) },
    )
    if (!response.ok) throw Error('Unavailable')
    const { rows } = await response.json()
    if (!Array.isArray(rows) || !rows.length || rows.some((r) => ![r[2], r[3]].every(Number.isFinite)))
      throw Error('Invalid snapshot')
    instructions +=
      ' Approved totals only: ' +
      JSON.stringify({
        stockRisk: rows.reduce((s, r) => s + r[3], 0),
        revenueVnd: Math.round(rows.reduce((s, r) => s + r[2], 0) * 1e9),
      })
  }
  const openai = provider === 'openai'
  const payload = openai
    ? { model, instructions, input: prompt, store: false, max_output_tokens: 800 }
    : {
        model,
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: prompt },
        ],
        max_tokens: 800,
      }
  const response = await transport(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error('Provider refused')
  }
  const result = await response.json()
  const text = openai
    ? (result.output_text ??
      result.output
        ?.flatMap((item) => item.content || [])
        .filter((c) => c.type === 'output_text')
        .map((c) => c.text)
        .join('\n'))
    : result.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw Error('No model text')
  return { text: text.slice(0, 12000), model, provider }
}
function proxy(req, res, backend, identity) {
  // Pass only headers needed by the existing app. An untrusted client cannot assert Fusion identity.
  const headers = { ...identity }
  for (const name of [
    'accept',
    'accept-language',
    'last-event-id',
    'content-type',
    'content-length',
    'cookie',
    'if-none-match',
    'if-modified-since',
    'user-agent',
    'origin',
    'referer',
    'sec-fetch-site',
  ])
    if (req.headers[name]) headers[name] = req.headers[name]
  const next = http.request(
    { hostname: backend.hostname, port: backend.port || 80, path: req.url, method: req.method, headers },
    (upstream) => {
      res.writeHead(upstream.statusCode, upstream.headers)
      upstream.pipe(res)
      upstream.on('error', () => res.destroy())
    },
  )
  next.on('error', () =>
    res.headersSent ? res.destroy() : send(res, 502, { error: 'Backend unavailable' }),
  )
  next.setTimeout(90000, () => next.destroy())
  res.on('close', () => next.destroy())
  req.pipe(next)
}
function valid(q) {
  return (
    q &&
    providers.includes(q.provider) &&
    typeof q.prompt === 'string' &&
    q.prompt.trim() &&
    q.prompt.length <= 4000 &&
    ['operations', 'retail', 'agent'].includes(q.scope) &&
    ['en-US', 'vi-VN', 'ja-JP', 'ar-AE'].includes(q.locale) &&
    Object.keys(q).length === 4
  )
}
function authorized(req, token) {
  return equalSecret(req.headers.authorization, 'Bearer ' + token)
}
function equalSecret(value, secret) {
  const actual = Buffer.from(value || '')
  const expected = Buffer.from(secret)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
// A Fusion IAM reverse proxy must remove caller-provided identity headers first.
function trustedContext(req, config) {
  if (
    !config.proxySecret ||
    config.proxySecret.length < 32 ||
    !equalSecret(req.headers['x-studio-secret'], config.proxySecret)
  )
    return {}
  const keys = [
    'x-studio-secret',
    'x-studio-subject',
    'x-studio-roles',
    'x-studio-teams',
    'x-studio-trigger',
    'x-studio-actor',
  ]
  const path = req.url.split('?')[0]
  const snapshot = /^\/api\/fusion\/v1\/workspaces\/(scm|erp|cx|talent)\/snapshot$/.test(path)
  if (
    snapshot ||
    ['/api/fusion/applications', '/api/fusion/team', '/api/fusion/workflows'].includes(path)
  )
    keys.push('x-fusion-privileges')
  if (
    snapshot ||
    path === '/api/fusion/team' ||
    (path === '/api/fusion/applications' && new URLSearchParams(req.url.split('?')[1]).has('business'))
  )
    keys.push('x-fusion-token-subject', 'x-fusion-user-token', 'x-fusion-data-scope')
  if (keys.some((k) => req.headersDistinct[k]?.length > 1)) return {}
  return Object.fromEntries(keys.filter((k) => req.headers[k]).map((k) => [k, req.headers[k]]))
}
async function ociRequest(config, input, transport) {
  requireInput(input && Object.values(services).flat().includes(input.operation))
  if (!config.oci?.operations.includes(input.operation))
    throw new RuntimeError(503, 'OCI operation disabled')
  const response = await transport(config.backend.origin + '/internal/oci', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
    headers: { 'Content-Type': 'application/json', 'X-OCI-Bridge': config.oci.key },
    body: JSON.stringify(input),
  })
  if (!response.ok)
    throw new RuntimeError(
      [400, 413, 503].includes(response.status) ? response.status : 502,
      'OCI request failed',
    )
  return await response.json()
}
async function jsonBody(req, max = 64000) {
  let length = 0
  const chunks = []
  for await (const chunk of req) {
    length += chunk.length
    if (length > max) throw Error('Payload too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
export function gateway(env = process.env, transport = fetch, log = console.log) {
  const config = configuration(env)
  const runRuntime = createRuntime()
  const runs = runRegistry()
  const models = Object.fromEntries(providers.map((id) => [id, { ok: 0, error: 0 }]))
  const counters = { requests: 0, errors: 0, seconds: 0 }
  const buckets = levels.map(() => 0)
  let minute = 0,
    used = 0
  function limited() {
    const period = Math.floor(Date.now() / 60000)
    if (period !== minute) {
      minute = period
      used = 0
    }
    return ++used > 30
  }
  const metrics = http.createServer((req, res) => {
    if (req.url !== '/metrics') return send(res, 404, {})
    const lines = [
      '# TYPE studio_http_requests_total counter',
      'studio_http_requests_total ' + counters.requests,
      '# TYPE studio_http_errors_total counter',
      'studio_http_errors_total ' + counters.errors,
      '# TYPE studio_http_duration_seconds histogram',
      ...levels.map((s, i) => 'studio_http_duration_seconds_bucket{le="' + s + '"} ' + buckets[i]),
      'studio_http_duration_seconds_bucket{le="+Inf"} ' + counters.requests,
      'studio_http_duration_seconds_count ' + counters.requests,
      'studio_http_duration_seconds_sum ' + counters.seconds,
      '# TYPE studio_model_requests_total counter',
    ]
    for (const id of providers)
      for (const [result, n] of Object.entries(models[id]))
        lines.push('studio_model_requests_total{provider="' + id + '",result="' + result + '"} ' + n)
    res
      .writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' })
      .end(lines.join('\n') + '\n')
  })
  const cli = oracleVersion().catch(() => null)
  let building = false
  let lastBuild = -Infinity
  const publicServer = http.createServer(async (req, res) => {
    const start = performance.now(),
      requestId = randomUUID()
    res.setHeader('X-Request-Id', requestId)
    const path = req.url.split('?')[0]
    const route =
      path === '/api/devops/ask' || path.startsWith('/v1/')
        ? 'chat'
        : path.startsWith('/api/')
          ? 'api'
          : 'ui'
    const identity = trustedContext(req, config)
    res.on('finish', () => {
      const seconds = (performance.now() - start) / 1000
      counters.requests++
      counters.seconds += seconds
      if (res.statusCode >= 500) counters.errors++
      levels.forEach((v, i) => {
        if (seconds <= v) buckets[i]++
      })
      log(
        JSON.stringify({
          at: new Date().toISOString(),
          requestId,
          route,
          status: res.statusCode,
          ms: Math.round(seconds * 1000),
        }),
      )
    })
    if (path === '/healthz') return send(res, 200, { status: 'up' })
    if (path === '/readyz') {
      let ready = false
      try {
        const r = await fetch(config.backend.origin + '/', {
          method: 'HEAD',
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
        })
        ready = r.ok
      } catch {
        ready = false
      }
      return send(res, ready ? 200 : 503, { ready })
    }
    if (path === '/api/devops/capabilities') {
      if (req.method !== 'GET') return send(res, 405, {})
      return send(res, 200, capabilities(config))
    }
    const oci = path === '/api/devops/oci'
    const status = path.match(/^\/v1\/runs\/([a-f0-9-]{36})(\/decision)?$/)
    if (oci || status || path === '/v1/responses' || path === '/v1/chat/completions') {
      if (req.method !== (status && !status[2] ? 'GET' : 'POST')) return send(res, 405, {})
      if (!config.token && (oci || !config.local))
        return send(res, 503, { error: 'Gateway authentication is not configured' })
      if (config.token && !authorized(req, config.token))
        return send(res, 401, { error: 'Access denied' })
      if (
        req.headers['sec-fetch-site'] === 'cross-site' ||
        (config.proxySecret && !identity['x-studio-subject'])
      )
        return send(res, 403, { error: 'Access denied' })
      if (req.method === 'POST' && req.headers['content-type']?.split(';')[0] !== 'application/json')
        return send(res, 415, {})
      if (req.method === 'POST' && limited()) return send(res, 429, { error: 'Rate limit' })
      let provider
      try {
        const input =
          req.method === 'GET'
            ? {}
            : await jsonBody(req, oci ? 4200000 : 64000).catch((e) => {
                throw new RuntimeError(e.message === 'Payload too large' ? 413 : 400, 'Invalid payload')
              })
        if (oci) return send(res, 200, await ociRequest(config, input, transport))
        const session =
          req.headers['x-studio-session'] ||
          req.headers.cookie?.match(/(?:^|; *)studio_runtime=([a-f0-9-]{36})(?:;|$)/)?.[1] ||
          randomUUID()
        requireInput(/^[a-f0-9-]{36}$/.test(session))
        if (!req.headers['x-studio-session'])
          res.setHeader(
            'Set-Cookie',
            'studio_runtime=' + session + '; Path=/v1/; SameSite=Strict; HttpOnly; Max-Age=900',
          )
        provider = providers.find((p) => config.models[p].model === input?.model)
        const scope = [
          session,
          identity['x-studio-subject'],
          identity['x-studio-roles'],
          identity['x-studio-teams'],
          identity['x-studio-actor'],
          identity['x-studio-trigger'],
        ]
        const owner = JSON.stringify(scope)
        // Only the local fixture has an implicit reviewer. A gateway token
        // alone never grants a reviewer role on a connected deployment.
        const canReview =
          (config.local && !config.token) ||
          Boolean(
            identity['x-studio-subject'] && identity['x-studio-roles']?.split(/[, ]+/).includes('COO'),
          )
        if (status) {
          if (status[2])
            requireInput(input && Object.keys(input).length === 1 && typeof input.decision === 'string')
          return send(
            res,
            200,
            runs.state(status[1], owner, canReview, status[2] ? input.decision : undefined),
          )
        }
        const execute = async (progress) => {
          try {
            const result = await runRuntime(
              input,
              path === '/v1/chat/completions',
              { ...config, identity },
              transport,
              scope,
              progress,
            )
            if (provider) models[provider].ok++
            return result
          } catch (error) {
            if (provider) models[provider].error++
            throw error
          }
        }
        if (req.headers.accept === 'text/event-stream') {
          return await runs.stream(
            res,
            req.headers['x-studio-run-id'],
            owner,
            canReview,
            input,
            path,
            execute,
          )
        }
        return send(res, 200, await execute())
      } catch (error) {
        if (error instanceof RuntimeError) return send(res, error.status, { error: error.message })
        return send(res, 502, { error: 'Runtime unavailable' })
      }
    }
    if (path.startsWith('/internal/') || path.startsWith('/v1/')) return send(res, 404, {})
    if (path === '/metrics' || !req.url.startsWith('/') || req.url.startsWith('//'))
      return send(res, 404, {})
    if (!path.startsWith('/api/devops/')) return proxy(req, res, config.backend, identity)
    if (path === '/api/devops/system') {
      if (req.method !== 'GET') return send(res, 405, {})
      if (env.STUDIO_TELEMETRY !== '1') return send(res, 404, {})
      try {
        const response = await transport('http://telemetry:9101/snapshot', {
          redirect: 'error',
          signal: AbortSignal.timeout(2500),
        })
        if (response.ok) {
          const metrics = await response.json()
          if (Number.isInteger(metrics.time) && Math.abs(Date.now() / 1000 - metrics.time) <= 15)
            return send(res, 200, metrics)
        }
      } catch {
        // Never expose network diagnostics or a stale snapshot as live.
      }
      return send(res, 503, { error: 'Metrics unavailable' })
    }
    if (path === '/api/devops/status')
      return send(res, 200, {
        providers: Object.fromEntries(
          providers.map((id) => [
            id,
            {
              model: config.models[id].model,
              enabled: Boolean(config.token && config.models[id].key),
              ...models[id],
            },
          ]),
        ),
        share: config.share,
        requests: counters.requests,
        errors: counters.errors,
        meanMs: Math.round((1000 * counters.seconds) / Math.max(counters.requests, 1)),
      })
    const draft = path === '/api/devops/oracle'
    if (draft && req.method === 'GET') {
      return send(res, 200, { version: await cli, tokenRequired: !!config.token, mode: 'local-draft' })
    }
    if (!draft && path !== '/api/devops/ask') return send(res, 404, {})
    if (req.method !== 'POST') return send(res, 405, {})
    if (!config.token && !draft)
      return send(res, 503, { error: 'Gateway authentication is not configured' })
    if (config.token && !authorized(req, config.token)) return send(res, 401, { error: 'Access denied' })
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(res, 415, {})
    let input
    try {
      input = await jsonBody(req, 20000)
    } catch (error) {
      return send(res, error.message === 'Payload too large' ? 413 : 400, {})
    }
    if (draft) {
      if (
        req.headers['sec-fetch-site'] &&
        !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])
      )
        return send(res, 403, {})
      if (!validLayout(input)) return send(res, 400, {})
      if (!(await cli)) return send(res, 503, {})
      if (building || performance.now() - lastBuild < 3000) return send(res, 429, {})
      building = true
      lastBuild = performance.now()
      try {
        return send(res, 200, await compile(input))
      } catch {
        return send(res, 422, { error: 'Draft did not pass Oracle CLI checks' })
      } finally {
        building = false
      }
    }
    if (!valid(input)) return send(res, 400, { error: 'Invalid request' })
    const id = input.provider
    if (!config.models[id].key) return send(res, 503, { error: 'Provider disabled' })
    if (limited()) return send(res, 429, { error: 'Rate limit' })
    try {
      const result = await ask(config, input, transport)
      models[id].ok++
      send(res, 200, result)
    } catch {
      models[id].error++
      send(res, 502, { error: 'No verified model response' })
    }
  })
  const sweep = setInterval(() => {
    runs.prune()
    runRuntime.prune()
  }, 60000)
  sweep.unref()
  publicServer.once('close', () => clearInterval(sweep))
  return { publicServer, metrics }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { publicServer, metrics } = gateway()
  publicServer.listen(Number(process.env.PORT || 8080), process.env.BIND || '127.0.0.1')
  metrics.listen(Number(process.env.METRICS_PORT || 9091), process.env.METRICS_BIND || '127.0.0.1')
}
