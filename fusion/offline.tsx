import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import '@xyflow/react/dist/style.css'
import './theme.css'
import './workspace.css'
import './modules.css'
import './framework.css'
import Studio from './Studio'
createRoot(document.getElementById('app')!).render(<Studio />)
