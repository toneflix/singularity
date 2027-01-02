import '@fontsource/nunito/latin-700.css'
import '@fontsource/nunito/latin-900.css'
import '@fontsource/unbounded/latin-800.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'
import './pages/create/create.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
