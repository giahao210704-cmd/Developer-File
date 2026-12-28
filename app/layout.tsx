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
export const metadata = {
  icons: { icon: '/oracle.svg' },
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
