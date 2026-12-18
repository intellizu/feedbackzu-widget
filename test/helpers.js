import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const widgetSource = readFileSync(path.join(__dirname, '..', 'widget.js'), 'utf-8')

/**
 * Boots a fresh widget instance in an isolated jsdom realm. widget.js is a
 * self-invoking script with no exports, so it's tested the way a browser
 * actually runs it: as the text content of an inline <script> tag, reading
 * its own data-* attributes off that tag (document.currentScript).
 */
export async function loadWidget({ attrs = {}, fetchImpl, url = 'https://example.com/page', setup } = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  })
  const { window } = dom

  const calls = []
  window.fetch = (reqUrl, init) => {
    calls.push({ url: reqUrl, init })
    if (!fetchImpl) return Promise.reject(new Error('loadWidget: no fetchImpl configured'))
    return Promise.resolve()
      .then(() => fetchImpl(reqUrl, init))
      .catch((err) => Promise.reject(err))
  }

  // jsdom has no layout engine, so every element's offsetParent is always
  // null. Fake offsetParent on non-hidden elements so visibility filtering
  // matches browser behavior.
  Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get() {
      return window.document.body
    },
  })

  // Lets a test change the realm (e.g. install constructable stylesheets,
  // which jsdom lacks) before widget.js runs.
  if (setup) setup(window)

  const script = window.document.createElement('script')
  for (const [key, value] of Object.entries({ 'data-project-id': 'demo-workspace', ...attrs })) {
    if (value === undefined || value === null) continue
    script.setAttribute(key, value)
  }
  script.textContent = widgetSource
  window.document.body.appendChild(script)

  await flush()

  const host = window.document.getElementById('fzu-widget-host')
  const shadow = host ? host.shadowRoot : null

  return { window, document: window.document, host, shadow, calls }
}

export { widgetSource }

export async function flush(ticks = 8) {
  for (let i = 0; i < ticks; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

export function jsonResponse(body) {
  return { ok: true, status: 200, json: async () => body }
}

export function errorResponse(status = 500, body = {}) {
  return { ok: false, status, json: async () => body }
}

export const DEFAULT_CONFIG = {
  enabled: true,
  button_label: 'Feedback',
  button_position: 'bottom-right',
  theme: 'light',
  accent_color: '#6366f1',
}

/** Routes the boot-time GET .../config call to a canned response, and any
 * other call (submit, changelog) to a test-provided handler. */
export function withConfig(serverConfig, onOtherCall) {
  return (url, init) => {
    if (String(url).includes('/config')) return jsonResponse(serverConfig)
    if (onOtherCall) return onOtherCall(url, init)
    return Promise.reject(new Error(`withConfig: unhandled fetch to ${url}`))
  }
}

/** Opens the panel, then drives it to the "leave a note" text-entry state —
 * the path a visitor takes to submit written feedback. */
export function openNoteState(shadow) {
  shadow.getElementById('fzu-trigger').click()
  shadow.getElementById('fzu-leave-note').click()
}

/** Installs a minimal constructable-stylesheet implementation (jsdom has
 * none): CSSStyleSheet with replaceSync, and adoptedStyleSheets on every
 * ShadowRoot. `failReplace` makes replaceSync throw, as a browser would on
 * a broken implementation. */
export function installConstructableStylesheets(window, { failReplace = false } = {}) {
  class FakeSheet {
    constructor() {
      this.cssText = ''
    }
    replaceSync(text) {
      if (failReplace) throw new window.DOMException('replaceSync failed', 'NotAllowedError')
      this.cssText = String(text)
    }
  }
  window.CSSStyleSheet = FakeSheet
  Object.defineProperty(window.ShadowRoot.prototype, 'adoptedStyleSheets', {
    configurable: true,
    get() {
      return this.__adopted || []
    },
    set(v) {
      this.__adopted = v
    },
  })
}
