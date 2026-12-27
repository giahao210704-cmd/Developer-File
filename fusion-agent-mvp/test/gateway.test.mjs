import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { gateway, configuration, probe } from '../gateway/server.mjs'
const session = 'x'.repeat(48)
async function setup(
  t,
  env = {},
  transport = async () => {
    throw Error('Unexpected network')
  },
) {
  const logs = []
  const app = createServer((req, res) => {
    if (req.url === '/error') {
      res.writeHead(503).end()
      return
    }
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        path: req.url,
        secret: req.headers['x-studio-secret'],
        auth: req.headers.authorization,
        storage: 'sqlite',
        rows: [['District', 'City', 1.2, 4, 80, 90]],
      }),
    )
  })
  async function serve(s) {
    await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve))
    t.after(() => {
      s.closeAllConnections()
      s.close()
    })
    return 'http://127.0.0.1:' + s.address().port
  }
  const backend = await serve(app)
  const { publicServer, metrics } = gateway({ ...env, STUDIO_BACKEND: backend }, transport, (x) =>
    logs.push(x),
  )
  const url = await serve(publicServer),
    internal = await serve(metrics)
  const post = (data, token = session) =>
    fetch(url + '/api/devops/ask', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  return { post, url, internal, logs }
}
const q = { provider: 'openai', prompt: 'private question', locale: 'vi-VN', scope: 'operations' }
const auth = { STUDIO_ACCESS_TOKEN: session, OPENAI_API_KEY: 'provider-a', GLM_API_KEY: 'provider-b' }
test('no keys: reports disabled providers, never silently invents replies', async (t) => {
  const { url, post } = await setup(t)
  const response = await fetch(url + '/api/devops/status')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal((await response.json()).providers.openai.enabled, false)
  assert.equal((await post(q)).status, 503)
})
test('reject unauthenticated calls and untrusted data sources before contacting model', async (t) => {
  const { post, url } = await setup(t, auth)
  assert.equal((await post(q, 'invalid')).status, 401)
  for (const item of [
    { ...q, endpoint: 'https://example.org' },
    { ...q, provider: 'constructor' },
    { ...q, prompt: '' },
    { ...q, scope: 'admin' },
    { ...q, prompt: 'a'.repeat(4100) },
    null,
  ])
    assert.equal((await post(item)).status, 400)
  assert.equal((await fetch(url + '/api/devops/ask')).status, 405)
  assert.equal(
    (
      await fetch(url + '/api/devops/ask', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + session },
        body: 'bad',
      })
    ).status,
    415,
  )
  assert.equal((await post({ ...q, prompt: 'z'.repeat(30000) })).status, 413)
})
test('both models get their own credentials and locale, no private strings in logs', async (t) => {
  const calls = []
  const { post, logs, url, internal } = await setup(t, auth, async (url, opts) => {
    calls.push({ url, opts })
    return Response.json(
      url.includes('openai.com')
        ? { output: [{ content: [{ type: 'output_text', text: 'xin chào' }] }] }
        : { choices: [{ message: { content: 'GLM answer' } }] },
    )
  })
  assert.equal((await (await post(q)).json()).text, 'xin chào')
  assert.equal((await (await post({ ...q, provider: 'glm' })).json()).text, 'GLM answer')
  assert.equal(calls[0].url, 'https://api.openai.com/v1/responses')
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer provider-a')
  assert.equal(calls[1].opts.headers.Authorization, 'Bearer provider-b')
  assert.match(calls[1].url, /api\.z\.ai.*chat\/completions/)
  for (const { opts } of calls) {
    assert.equal(opts.redirect, 'error')
    assert.match(opts.body, /vi-VN/)
  }
  const stats = await (await fetch(internal + '/metrics')).text()
  assert.match(stats, /studio_model_requests_total\{provider="glm",result="ok"\} 1/)
  assert.match(stats, /studio_http_duration_seconds_bucket/)
  assert.doesNotMatch(
    JSON.stringify(logs) + stats + (await (await fetch(url + '/api/devops/status')).text()),
    /private question|provider-a|provider-b|xxxxxx/,
  )
})
test('uses only approved aggregate context when enabled', async (t) => {
  let body = ''
  const { post } = await setup(t, { ...auth, STUDIO_SHARE_AGGREGATES: 'true' }, async (_, opts) => {
    body = opts.body
    return Response.json({ output_text: 'ok' })
  })
  assert.equal((await post({ ...q, scope: 'retail' })).status, 200)
  assert.match(body, /stockRisk/)
  assert.doesNotMatch(body, /District|City/)
})
test('model failures are sanitized, including malformed replies', async (t) => {
  let i = 0
  const { post } = await setup(t, auth, async () => {
    if (++i === 1) return new Response('secret', { status: 429 })
    if (i === 2) return Response.json({})
    throw Error('sensitive details')
  })
  for (let k = 0; k < 3; k++) {
    const res = await post(q)
    assert.equal(res.status, 502)
    assert.doesNotMatch(await res.text(), /secret|sensitive/)
  }
})
test('proxy preserves paths, strips client authority headers and has private metrics', async (t) => {
  const { url, internal } = await setup(t)
  const response = await fetch(url + '/apps/?q=1', {
    headers: { authorization: 'Bearer test', 'x-studio-secret': 'client' },
  })
  assert.deepEqual(await response.json(), {
    path: '/apps/?q=1',
    storage: 'sqlite',
    rows: [['District', 'City', 1.2, 4, 80, 90]],
  })
  assert.equal((await fetch(url + '/readyz')).status, 200)
  assert.equal((await fetch(url + '/healthz')).status, 200)
  assert.equal((await fetch(url + '/metrics')).status, 404)
  assert.equal((await fetch(internal + '/private')).status, 404)
  assert.equal((await fetch(url + '/error')).status, 503)
})
test('no redirects or credential sharing across provider origins', async () => {
  assert.throws(() => configuration({ OPENAI_ENDPOINT: 'http://example.net' }))
  assert.throws(() => configuration({ GLM_ENDPOINT: 'https://api.openai.com/v1/responses' }))
  assert.throws(() => configuration({ OPENAI_ENDPOINT: 'https://u:p@api.openai.com/v1/responses' }))
  assert.throws(() => configuration({ STUDIO_BACKEND: 'https://example.net' }))
  assert.equal((await probe('openai', {})).state, 'missing')
  assert.equal(
    (await probe('glm', auth, async () => new Response(null, { status: 200 }))).state,
    'reachable',
  )
})
test('connector health checks use only configured service identities', async () => {
  const calls = []
  const transport = async (url, opts) => {
    calls.push({ url, opts })
    return new Response('neither profile nor payment data')
  }
  const env = {
    GMAIL_ACCESS_TOKEN: 'gmail-test',
    SUPABASE_ANON_KEY: 'db-test',
    SUPABASE_URL: 'https://project.supabase.co',
    PAYPAL_CLIENT_ID: 'client',
    PAYPAL_CLIENT_SECRET: 'paypal-test',
  }
  for (const name of ['gmail', 'supabase', 'paypal', 'pubmed'])
    assert.deepEqual(await probe(name, env, transport), { name, state: 'reachable', status: 200 })
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer gmail-test')
  assert.equal(calls[1].opts.headers.apikey, 'db-test')
  assert.equal(calls[2].url, 'https://api-m.sandbox.paypal.com/v1/oauth2/token')
  assert.equal(calls[2].opts.body, 'grant_type=client_credentials')
  assert.deepEqual(calls[3].opts.headers, {})
  assert.equal(
    (await probe('gmail', env, async () => new Response(null, { status: 403 }))).state,
    'refused',
  )
  assert.equal(
    (await probe('supabase', { ...env, SUPABASE_URL: 'https://unapproved.example' }, transport)).state,
    'missing',
  )
  assert.equal(
    (
      await probe('pubmed', env, async () => {
        throw Error()
      })
    ).state,
    'unreachable',
  )
})
test('no snapshot without opt-in, limit excessive requests', async (t) => {
  t.mock.method(Date, 'now', () => 1700000000000)
  const { post } = await setup(t, auth, async (_, opts) => {
    assert.doesNotMatch(opts.body, /stockRisk/)
    return Response.json({ output_text: 'OK' })
  })
  for (let n = 0; n < 30; n++) assert.equal((await post({ ...q, scope: 'retail' })).status, 200)
  assert.equal((await post(q)).status, 429)
})
test('Draft compiler only accepts validated input and never returns access credentials', async (t) => {
  const { url, logs } = await setup(t, auth)
  const endpoint = url + '/api/devops/oracle'
  const info = await (await fetch(endpoint)).json()
  assert.equal(info.mode, 'local-draft')
  assert.equal(info.tokenRequired, true)
  const post = (data, headers = {}) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: 'Bearer ' + session, ...headers },
      body: JSON.stringify(data),
    })
  assert.equal((await post({}, { authorization: '' })).status, 401)
  assert.equal((await post({ code: '../../invalid' })).status, 400)
  if (info.version) {
    const spec = {
      title: 'Regional review',
      subtitle: '',
      code: 'XX_REGIONAL_REVIEW',
      summary: '',
      columns: 1,
      slots: [{ title: 'Sales', code: 'XX_SALES', prompt: 'Review pipeline', display: 'Chart' }],
    }
    const response = await post(spec)
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.checked, true)
    assert.equal(result.artifact.status, 'DRAFT')
    assert.equal(result.artifact.specification.applicationMetadata.pageConfig.firstLane.length, 1)
    assert.ok(!JSON.stringify(logs).includes('Regional review'))
    assert.ok(!JSON.stringify(result).includes(session))
  }
})

test('Linux telemetry is opt-in and read-only, with no forwarded identity or query input', async (t) => {
  const offline = await setup(t)
  assert.equal((await fetch(offline.url + '/api/devops/system')).status, 404)
  const { url } = await setup(t, { STUDIO_TELEMETRY: '1' }, async (path, options) => {
    assert.equal(path, 'http://telemetry:9101/snapshot')
    assert.equal(options.headers, undefined)
    return Response.json({ time: Math.floor(Date.now() / 1000), cpu: { cores: 4 } })
  })
  assert.equal((await fetch(url + '/api/devops/system', { method: 'POST' })).status, 405)
  const r = await fetch(url + '/api/devops/system?source=outside', {
    headers: { authorization: 'Bearer ignored' },
  })
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.equal((await r.json()).cpu.cores, 4)
})
test('Unavailable or stale metrics fail closed', async (t) => {
  const { url } = await setup(t, { STUDIO_TELEMETRY: '1' }, async () => Response.json({ time: 1 }))
  assert.equal((await fetch(url + '/api/devops/system')).status, 503)
})
