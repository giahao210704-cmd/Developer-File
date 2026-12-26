#!/usr/bin/env node
// DEV client for this repository. Vendor binaries are never fetched from unofficial sources.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { probe } from '../gateway/server.mjs'
const [command, arg, ...args] = process.argv.slice(2)
async function run() {
  if (command === 'oracle') {
    const vendor = fileURLToPath(new URL('../gateway/vendor/aistudio.mjs', import.meta.url))
    const path = process.env.FUSION_CLI_PATH || process.execPath
    if (!path?.startsWith('/'))
      throw Error('Set FUSION_CLI_PATH to the absolute path of the verified Oracle executable.')
    const result = spawnSync(
      path,
      [...(process.env.FUSION_CLI_PATH ? [] : [vendor]), ...(arg ? [arg, ...args] : ['--help'])],
      { stdio: 'inherit', shell: false },
    )
    process.exitCode = result.status ?? 1
    return
  }
  if (command === 'probe') {
    if (!['openai', 'glm', 'supabase', 'gmail', 'paypal', 'pubmed'].includes(arg))
      throw Error('Select a connector')
    const result = await probe(arg, process.env)
    console.log(JSON.stringify(result))
    if (result.state !== 'reachable') process.exitCode = 2
    return
  }
  const url = new URL(process.env.STUDIO_URL || 'http://127.0.0.1:3010')
  if (
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) ||
    url.href !== url.origin + '/'
  )
    throw Error('Expected HTTPS or local DEV endpoint')
  const request = { redirect: 'error', signal: AbortSignal.timeout(55000) }
  let path = '/api/devops/status'
  if (command === 'ask') {
    if (!['glm', 'openai'].includes(arg) || !process.env.STUDIO_ACCESS_TOKEN)
      throw Error('Set STUDIO_ACCESS_TOKEN and select openai or glm.')
    path = '/api/devops/ask'
    Object.assign(request, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.STUDIO_ACCESS_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        provider: arg,
        prompt: readFileSync(0, 'utf8').trim(),
        scope: 'operations',
        locale: process.env.STUDIO_LOCALE || 'vi-VN',
      }),
    })
  } else if (command === 'accept') {
    for (const route of [
      '/healthz',
      '/readyz',
      '/',
      '/applications/',
      '/workflows/',
      '/designer/',
      '/actions/',
    ]) {
      const r = await fetch(url.origin + route, request)
      if (!r.ok) throw Error('Acceptance failed: ' + route)
      const text = await r.text()
      if (
        route === '/readyz'
          ? !JSON.parse(text).ready
          : route === '/healthz'
            ? JSON.parse(text).status !== 'up'
            : !text.includes('AI Agent Studio')
      )
        throw Error('Invalid response: ' + route)
    }
  } else if (command !== 'status')
    throw Error(
      'Usage: studio.mjs status | accept | ask <openai|glm> | probe <connector> | oracle [args]',
    )
  const res = await fetch(url.origin + path, request)
  if (!res.ok) throw Error('Gateway status ' + res.status)
  const json = await res.json()
  if (command !== 'ask' && (!json.providers?.glm || !json.providers.openai))
    throw Error('Invalid gateway status')
  console.log(command === 'ask' ? json.text : JSON.stringify(json, null, 2))
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
