import {
  Bookmark,
  Navigation,
  Terminal,
  RefreshCw,
  Bot,
  GitBranch,
  Globe,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { Step } from './schema'
export const glyph: Record<Step['type'], LucideIcon> = {
  Preserve: Bookmark,
  Navigate: Navigation,
  Command: Terminal,
  Refresh: RefreshCw,
  Trigger: Zap,
  Agent: Bot,
  LLM: Bot,
  Condition: GitBranch,
  Approval: ShieldCheck,
  'API action': Globe,
}
