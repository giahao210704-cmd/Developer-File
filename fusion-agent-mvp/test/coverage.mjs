// Measure executable statement lines, excluding comments, blanks and braces.
import { registerHooks } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import instrument from 'istanbul-lib-instrument'
import coverage from 'istanbul-lib-coverage'
const targets = new Map(
  ['server.mjs', 'agent-runtime.mjs', 'runtime-tools.mjs', 'run-events.mjs'].map((name) => [
    new URL('../gateway/' + name, import.meta.url).href,
    name,
  ]),
)
const instrumenter = instrument.createInstrumenter({ esModules: true })
registerHooks({
  load(url, context, next) {
    if (!targets.has(url)) return next(url, context)
    return {
      format: 'module',
      shortCircuit: true,
      source: instrumenter.instrumentSync(
        readFileSync(new URL(url), 'utf8'),
        'gateway/' + targets.get(url),
      ),
    }
  },
})
process.on('exit', () => {
  const map = coverage.createCoverageMap(globalThis.__coverage__ || {})
  const { lines, branches } = map.getCoverageSummary().toJSON()
  mkdirSync('coverage', { recursive: true })
  writeFileSync('coverage/gateway.json', JSON.stringify({ lines, branches }, null, 2))
  console.log('Gateway coverage', JSON.stringify({ lines, branches }))
  if (!(lines.total > 0 && branches.total > 0 && lines.pct >= 75 && branches.pct >= 65))
    process.exitCode = 1
})
