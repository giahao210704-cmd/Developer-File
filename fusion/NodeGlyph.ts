import { Bot, GitBranch, Globe, ShieldCheck, Zap, type LucideIcon } from 'lucide-react'
import type { Step } from './schema'
export const glyph: Record<Step['type'], LucideIcon> = {
  Trigger: Zap,
  Agent: Bot,
  LLM: Bot,
  Condition: GitBranch,
  Approval: ShieldCheck,
  'API action': Globe,
}
