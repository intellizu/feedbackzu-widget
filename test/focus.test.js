import { describe, it, expect } from 'vitest'
import { loadWidget, withConfig, flush, DEFAULT_CONFIG, jsonResponse } from './helpers.js'

describe('panel focus management (Shadow DOM)', () => {
  it('moves focus inside the panel when it opens', async () => {
    const { shadow } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    shadow.getElementById('fzu-trigger').click()
    await flush()

    const panel = shadow.getElementById('fzu-panel')
    expect(panel.contains(shadow.activeElement)).toBe(true)
  })

  it('moves focus into the active state on every state transition while open', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: withConfig(
        { ...DEFAULT_CONFIG, portal_slug: 'acme' },
        (url) => {
          if (String(url).includes('/changelog')) {
            return jsonResponse([{ title: 'New', summary: 'Note', published_at: '2026-06-01T00:00:00Z' }])
          }
          return { ok: false, status: 500, json: async () => ({}) }
        },
      ),
    })

    shadow.getElementById('fzu-trigger').click()
    await flush()
    expect(shadow.getElementById('fzu-state-rating').contains(shadow.activeElement)).toBe(true)

    // rating -> changelog
    shadow.getElementById('fzu-changelog-open').click()
    expect(shadow.getElementById('fzu-state-changelog').contains(shadow.activeElement)).toBe(true)

    // changelog -> rating
    shadow.getElementById('fzu-changelog-back').click()
    expect(shadow.getElementById('fzu-state-rating').contains(shadow.activeElement)).toBe(true)

    // rating -> note
    shadow.getElementById('fzu-leave-note').click()
    expect(shadow.getElementById('fzu-state-note').contains(shadow.activeElement)).toBe(true)

    // note -> error
    shadow.getElementById('fzu-message').value = 'Test focus'
    shadow.getElementById('fzu-submit').click()
    await flush()
    expect(shadow.getElementById('fzu-state-error').contains(shadow.activeElement)).toBe(true)

    // error -> note ("Back to edit")
    shadow.getElementById('fzu-error-back').click()
    expect(shadow.getElementById('fzu-state-note').contains(shadow.activeElement)).toBe(true)
  })

  it('traps Tab and Shift+Tab inside the panel and recovers if focus leaves the panel', async () => {
    const { shadow, document, window } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    shadow.getElementById('fzu-trigger').click()
    await flush()

    const stateRating = shadow.getElementById('fzu-state-rating')
    const leaveNote = shadow.getElementById('fzu-leave-note')
    const poweredLink = stateRating.querySelector('.fzu-panel__footer a')
    const closeBtn = stateRating.querySelector('.fzu-panel__close')

    // Focus last focusable element -> Tab wraps to first
    poweredLink.focus()
    expect(shadow.activeElement).toBe(poweredLink)
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(shadow.activeElement).toBe(closeBtn)

    // Focus first focusable element -> Shift+Tab wraps to last
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    expect(shadow.activeElement).toBe(poweredLink)

    // If activeElement is outside panel (e.g. on trigger), Tab pulls focus back in
    shadow.getElementById('fzu-trigger').focus()
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(stateRating.contains(shadow.activeElement)).toBe(true)
    expect(leaveNote).not.toBeNull()
  })

  it('returns focus to the trigger button when the panel closes', async () => {
    const { shadow } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    const trigger = shadow.getElementById('fzu-trigger')
    trigger.click()
    await flush()

    shadow.querySelector('.fzu-panel__close').click()
    await flush()

    expect(shadow.activeElement).toBe(trigger)
    expect(shadow.getElementById('fzu-widget').classList.contains('is-open')).toBe(false)
  })

  it('closes the panel on Escape and on outside click via composedPath', async () => {
    const { shadow, document, window } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    shadow.getElementById('fzu-trigger').click()
    await flush()
    expect(shadow.getElementById('fzu-widget').classList.contains('is-open')).toBe(true)

    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(shadow.getElementById('fzu-widget').classList.contains('is-open')).toBe(false)

    // Re-open, click outside on document.body -> closes
    shadow.getElementById('fzu-trigger').click()
    await flush()
    document.body.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, composed: true }))
    expect(shadow.getElementById('fzu-widget').classList.contains('is-open')).toBe(false)
  })

  it('sets aria-expanded on the trigger to match panel state', async () => {
    const { shadow } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    const trigger = shadow.getElementById('fzu-trigger')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    trigger.click()
    await flush()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
  })
})
