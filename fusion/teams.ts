import { locale } from './locale'
import { z } from 'zod'
import catalog from '../data/approved-tools.json'
export { catalog }
export const templates = ['Learning Creation Assistant', 'Benefit Policy Advisor'] as const
export const credentials = [
  'Unassigned',
  'Learning sandbox · create draft',
  'Benefits sandbox · read only',
] as const
export const teamConfig = z.object({
  template: z.enum(templates),
  name: z.string(),
  prompt: z.string(),
  workers: z.array(z.string()),
  topics: z.array(z.enum(catalog.topics)),
  tools: z.array(z.enum(catalog.categories)),
  approval: z.boolean(),
  credential: z.enum(credentials),
  trigger: z.boolean(),
  inputType: z.enum(['string', 'number', 'object']),
  variable: z.string(),
  expression: z.string(),
  format: z.enum(['Text', 'JSON']),
})
export type Config = z.infer<typeof teamConfig>
export const teamSchema = z.object({
  id: z.string(),
  draft: teamConfig,
  release: teamConfig.optional(),
  version: z.number().int().nonnegative(),
})
export type Team = z.infer<typeof teamSchema>
export function createCopy(template: Config['template'], count: number): Config {
  const learning = template === templates[0]
  return {
    template,
    name: template + ' · Copy ' + (count + 1),
    prompt: learning
      ? 'Create a learning draft from the REST input and send it to a reviewer.'
      : 'Answer only from approved benefits policies. Escalate questions without a matching policy.',
    workers: [template],
    approval: true,
    credential: credentials[learning ? 1 : 2],
    topics: [...catalog.topics],
    tools: [...catalog.categories],
    trigger: false,
    inputType: 'string',
    variable: '',
    expression: '',
    format: 'Text',
  }
}
export const restExample = JSON.stringify(
  { learningCreationInput: 'Create an onboarding course for store managers' },
  null,
  2,
)
export const sampleFor = (c: Config) =>
  c.template === templates[0] ? restExample : 'How do I enroll in health insurance?'
export function configError(c: Config) {
  const learning = c.template === templates[0]
  if (!c.name.trim() || !c.prompt.trim() || !c.workers.includes(c.template))
    return 'Enter a team name, instructions and the required worker.'
  if (c.credential !== credentials[learning ? 1 : 2])
    return 'Select the approved credential for this assistant.'
  if (!c.tools.includes(learning ? 'Process' : 'Retrieve'))
    return 'Enable the approved ' + (learning ? 'Process' : 'Retrieve') + ' tool.'
  if (!c.approval) return 'Human approval is required before external changes or escalation.'
  if (!learning && !c.topics.length) return 'Choose at least one supported topic.'
  if (learning) {
    if (!c.trigger || c.inputType !== 'string' || c.variable !== catalog.variable)
      return 'Add a REST trigger with learningCreationInput of type string.'
    if (c.expression.trim() !== catalog.expression)
      return 'Set Input from message must use ' + catalog.expression
  }
  return ''
}
export const answerSchema = z.object({
  topic: z.string(),
  text: z.string(),
  source: z.string(),
  review: z.boolean(),
  trace: z.array(z.string()),
})
export type Answer = z.infer<typeof answerSchema>
function local(c: Config, input: string): Answer {
  const response = (topic: string, text: string, source: string, review: boolean, trace: string[]) => ({
    topic,
    text,
    source,
    review,
    trace,
  })
  if (c.template === templates[0]) {
    let body
    try {
      body = JSON.parse(input)
    } catch {
      throw Error('Enter a JSON object with learningCreationInput.')
    }
    const value = body?.[catalog.variable]
    if (typeof value !== 'string' || !value.trim() || value.length > 2000)
      throw Error('learningCreationInput must be a non-empty string of at most 2,000 characters.')
    return response('Learning draft', value.trim(), 'REST · ' + catalog.variable, true, [
      'REST',
      'Set Input from message',
      'Learning Creation Assistant',
      'Human approval',
    ])
  }
  const q = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .trim()
    .normalize('NFC')
  const lang = locale()
  const [escalate, benefits, greetings] = catalog.topics
  const topic = /^(hi|hello|hey|xin chao|chao|こんにちは|مرحبا)[.!?。！ ]*$/.test(q)
    ? greetings
    : /human|escalate|lawyer|legal advice|luat su|chuyen vien|担当者|弁護士|محام|مختص/.test(q)
      ? escalate
      : benefits
  if (!c.topics.includes(topic)) throw Error('Topic disabled · ' + topic)
  if (topic === greetings)
    return response(
      topic,
      lang === 'en-US'
        ? 'Hello. Ask about health coverage, annual leave or dependents.'
        : catalog.hello[lang],
      'Greetings',
      false,
      ['Greetings'],
    )
  const words = ' ' + q.replace(/[^a-z0-9]+/g, ' ') + ' '
  const policy =
    topic === benefits
      ? catalog.policies.find(
          (p) =>
            p.keywords.some((k) => words.includes(' ' + k + ' ')) ||
            p.terms.some((term) => q.includes(term)),
        )
      : undefined
  if (!policy) {
    if (!c.topics.includes(escalate)) throw Error('No matching policy. Enable Conversation escalation.')
    return response(
      escalate,
      lang === 'en-US'
        ? 'No approved policy answer. Refer this question to a benefits specialist.'
        : catalog.review[lang],
      'Benefits policy lookup · no answer',
      true,
      ['Retrieve', 'Human approval'],
    )
  }
  return response(
    topic,
    lang === 'en-US' ? policy.answer : policy.translation[lang],
    policy.id + ' · ' + policy.name,
    false,
    ['Retrieve', 'Benefits policy lookup', 'Cite policy'],
  )
}
export async function testTeam(config: Config, input: string) {
  const issue = configError(config)
  if (issue) throw Error(issue)
  if (!input.trim() || input.length > 4000) throw Error('Provide a test input of 1–4,000 characters.')
  if (location.protocol.startsWith('http')) {
    const res = await fetch('/api/fusion/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config, input, locale: locale() }),
    })
    if (![404, 405].includes(res.status)) {
      if (!res.headers.get('content-type')?.includes('application/json'))
        throw Error('Assistant validation unavailable.')
      const result = await res.json()
      if (!res.ok) throw Error(result.error || 'Validation failed.')
      return answerSchema.parse(result)
    }
  }
  return local(config, input)
}
