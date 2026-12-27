import { oracleVersion, compile, validLayout } from './oracle.mjs'
import http from 'node:http'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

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
  return {
    backend,
    models,
    token: env.STUDIO_ACCESS_TOKEN?.length >= 32 ? env.STUDIO_ACCESS_TOKEN : null,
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
function proxy(req, res, backend) {
  // Pass only headers needed by the existing app. An untrusted client cannot assert Fusion identity.
  const headers = {}
  for (const name of [
    'accept',
    'accept-language',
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
  const actual = Buffer.from(req.headers.authorization || '')
  const expected = Buffer.from('Bearer ' + token)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
export function gateway(env = process.env, transport = fetch, log = console.log) {
  const config = configuration(env)
  const models = Object.fromEntries(providers.map((id) => [id, { ok: 0, error: 0 }]))
  const counters = { requests: 0, errors: 0, seconds: 0 }
  const buckets = levels.map(() => 0)
  let minute = 0,
    used = 0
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
    const route = path === '/api/devops/ask' ? 'chat' : path.startsWith('/api/') ? 'api' : 'ui'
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
    if (path === '/metrics' || !req.url.startsWith('/') || req.url.startsWith('//'))
      return send(res, 404, {})
    if (!path.startsWith('/api/devops/')) return proxy(req, res, config.backend)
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
      let length = 0
      const chunks = []
      for await (const chunk of req) {
        length += chunk.length
        if (length > 20000) return send(res, 413, {})
        chunks.push(chunk)
      }
      input = JSON.parse(Buffer.concat(chunks).toString())
    } catch {
      return send(res, 400, {})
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
    const period = Math.floor(Date.now() / 60000)
    if (period !== minute) {
      minute = period
      used = 0
    }
    if (++used > 30) return send(res, 429, { error: 'Rate limit' })
    try {
      const result = await ask(config, input, transport)
      models[id].ok++
      send(res, 200, result)
    } catch {
      models[id].error++
      send(res, 502, { error: 'No verified model response' })
    }
  })
  return { publicServer, metrics }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { publicServer, metrics } = gateway()
  publicServer.listen(Number(process.env.PORT || 8080), process.env.BIND || '127.0.0.1')
  metrics.listen(Number(process.env.METRICS_PORT || 9091), process.env.METRICS_BIND || '127.0.0.1')
}
