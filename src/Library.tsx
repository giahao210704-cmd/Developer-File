import { useState, useEffect } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GripVertical,
  Keyboard,
  Plus,
  Search,
  TrendingUp,
  X,
} from 'lucide-react'
import { agentIcons, kinds, modules, skills, type Agent, type Kind, type FusionModule } from './workflow'
import { SkillIcon } from './ui'

type Props = {
  agents: Agent[]
  active: string
  choose: (id: string) => void
  create: (module: FusionModule) => void
  add: (kind: Kind) => void
  shortcuts: () => void
}
export function Library({ agents, active, choose, create, add, shortcuts }: Props) {
  const [filter, setFilter] = useState<'All' | FusionModule>('All')
  const [search, setSearch] = useState('')
  const [showAgents, toggleAgents] = useState(true)
  const [showSkills, toggleSkills] = useState(true)
  const matches = (name: string) => name.toLowerCase().includes(search.trim().toLowerCase())
  const results = agents.filter((a) => (filter === 'All' || a.module === filter) && matches(a.name))
  const available = kinds.filter((k) => matches(skills[k].name))
  useEffect(() => {
    setSearch('')
    setFilter('All')
    toggleAgents(true)
  }, [active])
  return (
    <aside className="library panel flex min-h-0 flex-col">
      <div className="side-title">
        <h2>Library</h2>
        <button className="primary" onClick={() => create(filter === 'All' ? 'ERP' : filter)}>
          <Plus />
          New Agent
        </button>
      </div>
      <div className="px-4 pt-1">
        <div className="search">
          <Search size={16} />
          <input
            aria-label="Search agents and skills"
            placeholder="Search agents & skills"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearch('')
                e.currentTarget.blur()
              }
            }}
          />
          {search ? (
            <button aria-label="Clear search" onClick={() => setSearch('')}>
              <X size={14} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <div className="filters flex justify-between">
          {(['All', ...modules] as const).map((module) => (
            <button key={module} aria-pressed={filter === module} onClick={() => setFilter(module)}>
              {module}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="group-block">
          <button
            className="group-title"
            aria-expanded={showAgents}
            onClick={() => toggleAgents(!showAgents)}
          >
            {showAgents ? <ChevronDown /> : <ChevronRight />} Agents <span>{results.length}</span>
          </button>
          {showAgents &&
            results.map((agent) => {
              const Icon = agentIcons[agent.icon]
              return (
                <button
                  key={agent.id}
                  className="agent-row"
                  aria-current={agent.id === active}
                  onClick={() => choose(agent.id)}
                >
                  <i className={'agent-icon ' + agent.module}>
                    <Icon size={17} />
                  </i>
                  <span className="truncate" title={agent.name}>
                    {agent.name}
                  </span>
                  <span className="module">{agent.module}</span>
                </button>
              )
            })}
          {showAgents && !results.length && <div className="empty-list">No matching agents</div>}
        </div>
        <div className="group-block skills">
          <button
            className="group-title"
            aria-expanded={showSkills}
            onClick={() => toggleSkills(!showSkills)}
          >
            {showSkills ? <ChevronDown /> : <ChevronRight />} Skills <span>{available.length}</span>
          </button>
          {showSkills &&
            available.map((kind) => (
              <button
                key={kind}
                className="skill-row"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/fusion-skill', kind)
                  e.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => add(kind)}
                title="Drag onto canvas or click to add"
              >
                <SkillIcon kind={kind} />
                {skills[kind].name}
                <GripVertical size={15} className="ml-auto text-slate-400" />
              </button>
            ))}
          {showSkills && !available.length && <div className="empty-list">No matching skills</div>}
        </div>
      </div>
      <div className="library-footer">
        <button onClick={shortcuts}>
          <Keyboard size={17} />
          Keyboard shortcuts
        </button>
        <a href="/allocation/" title="Smart Allocation" aria-label="Smart Allocation">
          <TrendingUp size={16} />
        </a>
        <a href="/hcm/" title="Open HCM workspace" aria-label="Open HCM workspace">
          <ExternalLink size={16} />
        </a>
      </div>
    </aside>
  )
}
