import { SystemMenu } from './SystemMenu'
import { PromptTools } from './PromptTools'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, ArrowRight, LayoutTemplate, Search, X } from 'lucide-react'
import { tr, LanguagePicker } from './locale'
import { Logo } from './ui'
import { modal } from './store'

export function matches(query: string, ...texts: string[]) {
  const term = query.trim().toLocaleLowerCase()
  return texts.some((t) => (t + ' ' + tr(t)).toLocaleLowerCase().includes(term))
}

export function SearchBar({
  value,
  change,
  placeholder,
}: {
  value: string
  change: (s: string) => void
  placeholder: string
}) {
  return (
    <form
      className="fusionSearch cleanPrompt"
      onSubmit={(e) => {
        e.preventDefault()
        change(value.trim())
        e.currentTarget.querySelector('input')?.focus()
      }}
    >
      <Logo />
      <input
        type="search"
        aria-label={tr(placeholder)}
        value={value}
        onChange={(e) => change(e.target.value)}
        title={tr(placeholder)}
      />
      <PromptTools value={value} change={change} />
      <button className="promptSend" type="submit" aria-label={tr('Search')} disabled={!value.trim()}>
        <ArrowUp />
      </button>
    </form>
  )
}

export function NoMatches({ reset }: { reset: () => void }) {
  return (
    <div className="moduleEmpty" role="status">
      <Search />
      <strong>{tr('No matches')}</strong>
      <button onClick={reset}>
        <X />
        {tr('Reset')}
      </button>
    </div>
  )
}

// The title, locale, filter and commands stay in place while each module owns its results.
export function ModuleLayer({
  title,
  query,
  search,
  placeholder,
  actions,
  children,
  className = '',
  paged = false,
  library = true,
}: {
  title: string
  query: string
  search: (value: string) => void
  placeholder: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  paged?: boolean
  library?: boolean
}) {
  const results = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (results.current) results.current.scrollTop = 0
  }, [query])
  return (
    <section className={'catalogPage moduleLayer ' + className} aria-label={tr(title)}>
      <header className="catalogTitle">
        <h1>{tr(title)}</h1>
        <SystemMenu always />
        <LanguagePicker />
      </header>
      <div className="moduleQuery">
        <SearchBar value={query} change={search} placeholder={placeholder} />
        {library && (
          <button
            className="moduleLibrary"
            aria-label={tr('Templates & models')}
            title={tr('Templates & models')}
            onClick={() => modal('patterns')}
          >
            <LayoutTemplate />
            <span>{tr('Templates & models')}</span>
          </button>
        )}
      </div>
      {actions && <div className="catalogControls">{actions}</div>}
      {paged ? (
        children
      ) : (
        <div className="moduleBody auto" ref={results}>
          {children}
        </div>
      )}
    </section>
  )
}

export function ModuleDirectory({
  items,
  close,
}: {
  items: ReadonlyArray<{ title: string; description: string; icon: ReactNode; onOpen: () => void }>
  close: () => void
}) {
  const [query, search] = useState('')
  const rows = items.filter((m) => matches(query, m.title, m.description))
  return (
    <ModuleLayer
      title="AI Agent Studio"
      query={query}
      search={search}
      placeholder="Search modules"
      actions={
        <button onClick={close}>
          <X />
          {tr('Close')}
        </button>
      }
    >
      <div className="moduleDirectory">
        {rows.map(({ title, description, icon, onOpen }) => (
          <button key={title} onClick={onOpen}>
            {icon}
            <span>
              <strong>{tr(title)}</strong>
              <small>{tr(description)}</small>
            </span>
            <ArrowRight />
          </button>
        ))}
      </div>
      {!rows.length && <NoMatches reset={() => search('')} />}
    </ModuleLayer>
  )
}
