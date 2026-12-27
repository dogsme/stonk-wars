import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="wrap" style={{ paddingTop: 64 }}>
      <h1 style={{ fontSize: 48 }}>This page failed to load</h1>
      <p className="muted">Your paper balances and wallet are not affected. Reload the page, or go back to markets.</p>
      <p><button className="btn btnAccent" onClick={() => location.reload()}>Reload</button>{' '}
      <a className="btn btnGhost" href="#/app" onClick={() => this.setState({ failed: false })}>Open markets</a></p>
    </main>
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>,
)
