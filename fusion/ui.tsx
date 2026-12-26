import { tr } from './locale'
import * as Dialog from '@radix-ui/react-dialog'
import * as Switch from '@radix-ui/react-switch'
import * as Tabs from '@radix-ui/react-tabs'
import * as Dropdown from '@radix-ui/react-dropdown-menu'
import { type ReactNode } from 'react'
import { X, type LucideIcon, Check, LoaderCircle } from 'lucide-react'
import { modal } from './store'
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 44 28" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="38" height="22" rx="11" stroke="currentColor" strokeWidth="5.5" />
    </svg>
  )
}
export function Icon({
  i: I,
  name,
  on,
  disabled,
  active,
}: {
  i: LucideIcon
  name: string
  on: () => void
  disabled?: boolean
  active?: boolean
}) {
  return (
    <button
      type="button"
      title={tr(name)}
      aria-label={tr(name)}
      onClick={on}
      disabled={disabled}
      className={'icon ' + (active ? 'is-active' : '')}
    >
      <I />
    </button>
  )
}
export function Field({
  title,
  value,
  change,
  rows,
  placeholder,
  mono,
}: {
  title: string
  value: string
  change: (s: string) => void
  rows?: number
  placeholder?: string
  mono?: boolean
}) {
  return (
    <label className="field">
      {tr(title)}
      {rows ? (
        <textarea
          aria-label={tr(title)}
          className={mono ? 'mono' : ''}
          value={value}
          rows={rows}
          onChange={(e) => change(e.target.value)}
          placeholder={placeholder && tr(placeholder)}
        />
      ) : (
        <input
          value={value}
          onChange={(e) => change(e.target.value)}
          placeholder={placeholder && tr(placeholder)}
        />
      )}
    </label>
  )
}
export function Select<T extends string>({
  title,
  value,
  options,
  change,
  inline = false,
}: {
  title: string
  value: T
  options: readonly T[]
  change: (v: T) => void
  inline?: boolean
}) {
  return (
    <label className={'field ' + (inline ? 'inlineSelect' : '')}>
      {!inline && tr(title)}
      <select aria-label={tr(title)} value={value} onChange={(e) => change(e.target.value as T)}>
        {options.map((s) => (
          <option key={s} value={s}>
            {tr(s)}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Toggle({
  value,
  title,
  change,
}: {
  value: boolean
  title: string
  change: (v: boolean) => void
}) {
  return (
    <div className="row">
      <span>{tr(title)}</span>
      <Switch.Root aria-label={tr(title)} className="toggle" checked={value} onCheckedChange={change}>
        <Switch.Thumb />
      </Switch.Root>
    </div>
  )
}
export function Options<T extends string>({
  title,
  options,
  values,
  change,
}: {
  title: string
  options: readonly T[]
  values: T[]
  change: (s: T[]) => void
}) {
  return (
    <fieldset>
      <legend>{tr(title)}</legend>
      <div className="chips">
        {options.map((s) => (
          <button
            key={s}
            aria-pressed={values.includes(s)}
            onClick={() => change(values.includes(s) ? values.filter((v) => v !== s) : values.concat(s))}
          >
            {values.includes(s) && <Check />}
            {tr(s)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
export function TabBar<T extends string>({
  value,
  options,
  change,
}: {
  value: T
  options: readonly T[]
  change: (s: T) => void
}) {
  return (
    <Tabs.Root value={value} onValueChange={(s) => change(s as T)}>
      <Tabs.List className="tabs">
        {options.map((t) => (
          <Tabs.Trigger key={t} value={t}>
            {tr(t)}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  )
}
export function Pop({
  trigger,
  label,
  choices,
}: {
  trigger: ReactNode
  label: string
  choices: [string, () => void, LucideIcon?][]
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger aria-label={tr(label)} className="pop" title={tr(label)}>
        {trigger}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu" sideOffset={8} align="end">
          {choices.map(([name, fn, I]) => (
            <Dropdown.Item key={tr(name)} onSelect={fn}>
              {I && <I />}
              {tr(name)}
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  )
}
export function Window({
  title,
  children,
  wide = false,
  close = () => modal(),
}: {
  title: string
  children: ReactNode
  wide?: boolean
  close?: () => void
}) {
  return (
    <Dialog.Root open onOpenChange={(v) => !v && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content className={'window stack ' + (wide ? 'wide' : '')} aria-describedby={undefined}>
          <div className="row">
            <Dialog.Title>{tr(title)}</Dialog.Title>
            <Dialog.Close className="icon" aria-label={tr('Close')}>
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Busy() {
  return (
    <div role="status" className="busy">
      <LoaderCircle className="spin" /> Loading workspace…
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
