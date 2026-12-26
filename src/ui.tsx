import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { skills, type Kind } from './workflow'

export function IconButton({ label, ...props }: ComponentProps<'button'> & { label: string }) {
  return <button type="button" className="icon-button" title={label} aria-label={label} {...props} />
}

export function SkillIcon({ kind }: { kind: Kind }) {
  const { icon: Icon, bg, color } = skills[kind]
  return (
    <i className="skill-icon" style={{ background: bg, color }}>
      <Icon size={18} />
    </i>
  )
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
