import { describe, it, expect, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { loadWidget, withConfig, flush, DEFAULT_CONFIG, widgetSource } from './helpers.js'

describe('DOMContentLoaded safety & SPA destroy lifecycle', () => {
  it('waits for DOMContentLoaded without throwing when document.body is null (<head> async embed)', async () => {
    const dom = new JSDOM('<!doctype html><html><head></head></html>', {
      url: 'https://example.com/head-embed',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
    })
    const { window } = dom
    const { document } = window

    // Simulate an async script running in <head> before <body> exists and while readyState === 'loading'
    if (document.body) document.body.remove()
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'loading',
    })

    window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => DEFAULT_CONFIG })

    const script = document.createElement('script')
    script.setAttribute('data-project-id', 'head-workspace')
    script.textContent = widgetSource
    document.head.appendChild(script)

    await flush()

    // Should NOT have thrown and should NOT have mounted yet
    expect(document.getElementById('fzu-widget-host')).toBeNull()

    // Now the parser creates <body> and fires DOMContentLoaded
    const body = document.createElement('body')
    document.documentElement.appendChild(body)
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'interactive',
    })
    document.dispatchEvent(new window.Event('DOMContentLoaded'))
    await flush()

    const host = document.getElementById('fzu-widget-host')
    expect(host).not.toBeNull()
    expect(host.shadowRoot.getElementById('fzu-widget')).not.toBeNull()
  })

  it('destroys host element, detaches global listeners, and clears window.Feedbackzu', async () => {
    const { window, document, host, shadow } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })

    const removeSpy = vi.spyOn(document, 'removeEventListener')
    expect(host.isConnected).toBe(true)
    expect(typeof window.Feedbackzu.destroy).toBe('function')

    // Open panel so trapTabKey is also attached, then destroy
    shadow.getElementById('fzu-trigger').click()
    await flush()

    window.Feedbackzu.destroy()

    expect(document.getElementById('fzu-widget-host')).toBeNull()
    expect(window.Feedbackzu).toBeUndefined()

    const removedEvents = removeSpy.mock.calls.map((c) => c[0])
    expect(removedEvents).toContain('keydown')
    expect(removedEvents).toContain('mousedown')

    // Dispatching global events after destroy should not throw
    expect(() => {
      document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      document.body.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
    }).not.toThrow()
  })
})
