import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/jetbrains-mono'
import App from './App'
import { QuickPaste } from './components/QuickPaste'
import { initTheme } from './theme'
import './styles.css'

initTheme()
document.documentElement.classList.add(navigator.userAgent.includes('Mac') ? 'platform-mac' : 'platform-other')
const isQuick = window.location.hash === '#quick'

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode>{isQuick ? <QuickPaste /> : <App />}</StrictMode>)