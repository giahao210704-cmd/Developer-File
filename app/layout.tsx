import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/source-serif-4/standard.css'
import '@xyflow/react/dist/style.css'
import '../fusion/theme.css'
import '../fusion/workspace.css'
import '../fusion/modules.css'
import '../fusion/framework.css'
import '../fusion/operations.css'
import '../fusion/delivery.css'
import '../fusion/runtime.css'
import '../fusion/motion.css'
import '../fusion/Builder.css'
import '../fusion/business.css'
import '../fusion/decisions.css'
import '../fusion/experts.css'
export const metadata = {
  applicationName: 'Oracle Fusion Agentic Application',
  manifest: '/fusion.webmanifest',
  appleWebApp: { capable: true, title: 'Fusion Agent' },
  icons: {
    icon: [
      { url: '/oracle.svg', type: 'image/svg+xml' },
      { url: '/fusion-32.png', sizes: '32x32' },
    ],
    apple: '/fusion-180.png',
  },
  title: 'Oracle Fusion Applications · AI Agent Studio · Agentic Application Builder',
  description: 'Design, simulate and preview agentic applications with retail data from Vietnam.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
