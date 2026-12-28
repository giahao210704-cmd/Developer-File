import Studio from '../../fusion/Studio'
export function generateStaticParams() {
  return [
    'erp',
    'scm',
    'talent',
    'cx',
    'applications',
    'actions',
    'monitor',
    'credentials',
    'policy',
    'approvals',
    'generate',
    'teams',
    'resources',
    'marketplace',
    'agents',
    'workflows',
    'designer',
    'models',
    'systems',
    'apps',
    'documents',
    'connectors',
    'management',
    'policies',
    'workspace',
    'preview',
  ].map((screen) => ({
    screen,
  }))
}
export default function Screen() {
  return <Studio />
}
