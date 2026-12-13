import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { QuickPaste } from './components/QuickPaste'
import './styles.css'

document.documentElement.classList.add(navigator.userAgent.includes('Mac') ? 'platform-mac' : 'platform-other')
const isQuick = window.location.hash === '#quick'

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode>{isQuick ? <QuickPaste /> : <App />}</StrictMode>)
