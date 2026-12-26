import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, oracleVersion, validLayout } from '../gateway/oracle.mjs'
const draft = {
  title: 'Executive Decision Support Workspace',
  code: 'XX_RETAIL_EXECUTIVE',
  subtitle: 'Operations and sales',
  summary: 'Identify immediate risks.',
  columns: 2,
  slots: [
    { title: 'Sales pipeline', code: 'XX_SALES', display: 'Chart', prompt: 'Report sales by region.' },
    { title: 'Inventory', code: 'XX_SCM', display: 'Card', prompt: 'Review current stock.' },
  ],
}
test('Reject arbitrary file and command parameters', () => {
  for (const change of [
    { title: '--help' },
    { code: '../escape' },
    { columns: 3 },
    { slots: [null] },
    { slots: [] },
    { slots: Array(17).fill(draft.slots[0]) },
  ]) {
    assert.equal(validLayout({ ...draft, ...change }), false)
  }
})
test('Pinned Oracle CLI builds a validated two-lane DRAFT', async () => {
  assert.ok(await oracleVersion())
  const { artifact, checked } = await compile(draft)
  assert.equal(checked, true)
  assert.equal(artifact.status, 'DRAFT')
  const meta = artifact.specification.applicationMetadata
  assert.equal(meta.agents.slot_1.agent, 'XX_SALES')
  assert.equal(meta.pageConfig.secondLane.length, 1)
  assert.equal(meta.pageConfig.agentContainers.length, 2)
  assert.equal(meta.enableFileUpload, false)
})
