import { render } from 'preact'
import { App } from './app.tsx'
import { start } from './store.ts'
import './style.css'

render(<App />, document.getElementById('app')!)
void start()
// Only available over HTTPS. Without it the app still works while it stays open.
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js')
