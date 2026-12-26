import { Boxes, Users, ScanSearch, Headset, TrendingUp, Compass, CalendarCheck } from 'lucide-react'
export const suggestions = [
  [
    'Inventory balance analyst',
    'Check inventory and forecasting for replenishment risks across stores.',
    Boxes,
  ],
  [
    'Talent review workspace',
    'Review workforce readiness, performance and recruitment for retail stores.',
    Users,
  ],
  ['Spend anomaly radar', 'Review budget and cost intelligence for unexpected expenses.', ScanSearch],
  ['Customer service optimizer', 'Track customer service cases and retention risks.', Headset],
  [
    'Sales opportunity analyzer',
    'Compare the sales pipeline and revenue forecast by region.',
    TrendingUp,
  ],
  [
    'Intelligent requisition navigator',
    'Summarize procurement activity and inventory requirements.',
    Compass,
  ],
  [
    'Close readiness workspace',
    'Review financial performance, invoices and cash flow for month end.',
    CalendarCheck,
  ],
] as const
