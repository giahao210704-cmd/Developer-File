import { useRef, type ReactNode } from 'react'
import {
  Braces,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Code2,
  FlaskConical,
  PanelRightClose,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquareTerminal,
  Unplug,
  X,
  Expand,
} from 'lucide-react'
import { type Agent, models, skills, type Trace, type Step } from './workflow'
import { IconButton, Modal, SkillIcon } from './ui'
import { useState } from 'react'

const tabs = [
  { name: 'Prompt & System', icon: SquareTerminal },
  { name: 'Tool Binding', icon: Unplug },
  { name: 'Guardrails', icon: ShieldCheck },
  { name: 'Test Runner', icon: FlaskConical },
] as const
export type Tab = (typeof tabs)[number]['name']
interface Props {
  agent: Agent
  edit: (agent: Agent, group?: string) => void
  selected?: string
  select: (id: string) => void
  tab: Tab
  setTab: (tab: Tab) => void
  close: () => void
  trace?: Trace
  run: () => void
  decide: (accept: boolean) => void
}

function variables(sample: string) {
  try {
    const data: unknown = JSON.parse(sample)
    if (data && typeof data === 'object' && !Array.isArray(data))
      return Object.keys(data).filter((key) => /^[\w.-]+$/.test(key))
  } catch {
    /* The Test Runner shows the parsing error on submit. */
  }
  return []
}

function Prompts({ agent, edit }: Props) {
  const [expanded, expand] = useState<'system' | 'prompt'>()
  const prompt = useRef<HTMLTextAreaElement>(null)
  const fields = { system: 'System prompt', prompt: 'User prompt' }
  function field(key: 'system' | 'prompt') {
    return (
      <div className="prompt-field">
        <div className="label-line">
          <label htmlFor={key}>{fields[key]}</label>
          <IconButton label={'Expand ' + fields[key]} onClick={() => expand(key)}>
            <Expand size={14} />
          </IconButton>
        </div>
        <textarea
          id={key}
          value={agent[key]}
          ref={key === 'prompt' ? prompt : undefined}
          maxLength={4000}
          onChange={(event) => edit({ ...agent, [key]: event.target.value }, key)}
        />
      </div>
    )
  }
  return (
    <>
      <div>
        <label className="label-line" htmlFor="model">
          Model
        </label>
        <div className="select model-select">
          <Sparkles size={17} />
          <select
            id="model"
            value={agent.model}
            onChange={(e) => edit({ ...agent, model: e.target.value })}
          >
            {models.map((model) => (
              <option key={model}>{model}</option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </div>
      {field('system')}
      {field('prompt')}
      <div className="variables">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500">
          <Braces size={14} /> Insert variable
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {variables(agent.sample).map((key) => (
            <button
              key={key}
              onClick={() => {
                const input = prompt.current!
                const start = input.selectionStart,
                  token = '{{' + key + '}}'
                edit({
                  ...agent,
                  prompt: agent.prompt.slice(0, start) + token + agent.prompt.slice(input.selectionEnd),
                })
                input.focus()
                requestAnimationFrame(() =>
                  input.setSelectionRange(start + token.length, start + token.length),
                )
              }}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
      <div className="temperature">
        <div className="label-line">
          <label htmlFor="temperature" className="flex items-center gap-1.5">
            Temperature
            <span title="Lower values favor predictable responses. Higher values allow more variation.">
              <CircleHelp size={14} />
            </span>
          </label>
          <output>{agent.temperature.toFixed(1)}</output>
        </div>
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={agent.temperature}
          id="temperature"
          style={{
            background: `linear-gradient(to right, var(--teal) ${agent.temperature * 100}%, #dae2e6 ${agent.temperature * 100}%)`,
          }}
          onChange={(e) => edit({ ...agent, temperature: e.target.valueAsNumber }, 'temperature')}
        />
        <div className="mt-2 flex justify-between text-xs text-slate-500">
          <span>Precise</span>
          <span>Creative</span>
        </div>
      </div>
      {expanded && (
        <Modal title={fields[expanded]} close={() => expand(undefined)}>
          <textarea
            rows={12}
            maxLength={4000}
            aria-label={fields[expanded]}
            value={agent[expanded]}
            onChange={(e) => edit({ ...agent, [expanded]: e.target.value }, expanded)}
          />
          <button className="primary ml-auto mt-4" onClick={() => expand(undefined)}>
            Done
          </button>
        </Modal>
      )}
    </>
  )
}

function Bindings({ agent, selected, select, edit }: Props) {
  const node = agent.nodes.find((n) => n.id === selected)
  function update(node: Step, key: 'label' | 'binding', value: string) {
    edit(
      {
        ...agent,
        nodes: agent.nodes.map((n) =>
          n.id === node.id ? { ...n, data: { ...n.data, [key]: value } } : n,
        ),
      },
      node.id + key,
    )
  }
  return (
    <>
      <label>
        Workflow step
        <div className="select mt-2">
          <select value={node?.id || ''} onChange={(event) => select(event.target.value)}>
            <option value="" disabled>
              Select a node
            </option>
            {agent.nodes.map((n) => (
              <option value={n.id} key={n.id}>
                {skills[n.data.kind].name} · {n.data.label}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </label>
      {node ? (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <SkillIcon kind={node.data.kind} />
            <h3>{skills[node.data.kind].name}</h3>
          </div>
          <label>
            Step label
            <input
              className="mt-2"
              value={node.data.label}
              maxLength={80}
              onChange={(e) => update(node, 'label', e.target.value)}
            />
          </label>
          <label>
            {skills[node.data.kind].binding}
            <textarea
              className="mt-2 font-mono!"
              rows={3}
              value={node.data.binding}
              onChange={(e) => update(node, 'binding', e.target.value)}
            />
          </label>
          {['rest', 'write'].includes(node.data.kind) && (
            <div className="hint">
              <Code2 size={18} />
              {node.data.kind === 'rest' ? 'GET' : 'PATCH'} · Use a relative Fusion REST path with{' '}
              {'{field}'} placeholders from the test input.
            </div>
          )}
        </div>
      ) : (
        <p className="hint">Select a node on the canvas or add a skill to configure its binding.</p>
      )}
    </>
  )
}

function Guards({ agent, edit }: Props) {
  function toggle(field: 'requireApproval' | 'maskEmail', title: string, desc: string) {
    return (
      <div className="flex items-start gap-3">
        <div>
          <h3>{title}</h3>
          <p className="mt-1 text-[13px] text-slate-500">{desc}</p>
        </div>
        <button
          className="switch"
          role="switch"
          aria-label={title}
          aria-checked={agent[field]}
          onClick={() => edit({ ...agent, [field]: !agent[field] })}
        >
          <span />
        </button>
      </div>
    )
  }
  return (
    <>
      {toggle(
        'requireApproval',
        'Require human approval',
        'Every writeback must depend on a human approval step.',
      )}
      {toggle(
        'maskEmail',
        'Mask email addresses',
        'Redact email addresses in resolved input variables during simulation.',
      )}
      <p className="hint">
        <ShieldCheck size={19} /> Simulations use mock data in every environment. No records are written
        to Fusion.
      </p>
    </>
  )
}

function TestRunner({ agent, edit, trace, run, decide }: Props) {
  const waiting = agent.nodes.find((n) => n.id === trace?.waiting)
  return (
    <>
      <label>
        Test input · JSON
        <textarea
          className="mt-2 font-mono!"
          rows={6}
          value={agent.sample}
          onChange={(e) => edit({ ...agent, sample: e.target.value }, 'sample')}
        />
      </label>
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500">Mock data only</span>
        <button className="primary" onClick={run}>
          <Play />
          Run test
        </button>
      </div>
      {trace && (
        <section className="trace" aria-live="polite">
          {trace.error ? (
            <div className="hint danger whitespace-pre-line">
              <CircleAlert />
              {trace.error}
            </div>
          ) : (
            <>
              <h3>
                {waiting ? 'Awaiting approval' : trace.rejected ? 'Run rejected' : 'Simulation complete'}
              </h3>
              <p className="mt-2 text-[13px] text-slate-600">{trace.prompt}</p>
              {trace.steps.map((step) => (
                <div key={step.id} className="mt-4 flex items-start gap-2">
                  <CircleCheck size={17} className="shrink-0 text-teal-700" />
                  <div>
                    <b>{step.name}</b>
                    <p>{step.detail}</p>
                  </div>
                </div>
              ))}
              {waiting && (
                <div className="mt-5 rounded-lg bg-orange-50 p-3">
                  <b>HITL Approval · {waiting.data.binding}</b>
                  <div className="mt-3 flex gap-2">
                    <button className="primary" onClick={() => decide(true)}>
                      <Check />
                      Approve
                    </button>
                    <button className="outline-btn" onClick={() => decide(false)}>
                      <X />
                      Reject
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </>
  )
}

export function Inspector(props: Props) {
  const content: Record<Tab, ReactNode> = {
    'Prompt & System': <Prompts {...props} />,
    'Tool Binding': <Bindings {...props} />,
    Guardrails: <Guards {...props} />,
    'Test Runner': <TestRunner {...props} />,
  }
  return (
    <aside className="inspector panel flex min-h-0 flex-col">
      <div className="side-title">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={18} />
          <h2>Inspector</h2>
        </div>
        <IconButton label="Collapse inspector" onClick={props.close}>
          <PanelRightClose />
        </IconButton>
      </div>
      <div className="tabs" role="tablist">
        {tabs.map(({ name, icon: Icon }) => (
          <button
            key={name}
            role="tab"
            aria-selected={props.tab === name}
            onClick={() => props.setTab(name)}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </div>
      <div className="inspector-body" role="tabpanel" key={props.tab}>
        {content[props.tab]}
      </div>
    </aside>
  )
}
