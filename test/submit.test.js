import { describe, it, expect } from 'vitest'
import { loadWidget, withConfig, flush, DEFAULT_CONFIG, openNoteState } from './helpers.js'

function typeMessage(shadow, window, text) {
  const textarea = shadow.getElementById('fzu-message')
  textarea.value = text
  textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
}

function typeEmail(shadow, window, text) {
  const input = shadow.getElementById('fzu-email')
  input.value = text
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
}

describe('submit validation, privacy, & error recovery', () => {
  it('shows the success state with status live region when the submit request succeeds', async () => {
    const { shadow, window } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG, () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })),
    })
    openNoteState(shadow)
    typeMessage(shadow, window, 'Love the new dashboard')
    expect(shadow.getElementById('fzu-char-count').textContent).toBe('22/500')

    shadow.getElementById('fzu-submit').click()
    await flush()

    const successEl = shadow.getElementById('fzu-state-success')
    expect(successEl.hidden).toBe(false)
    expect(successEl.getAttribute('role')).toBe('status')
    expect(successEl.getAttribute('aria-live')).toBe('polite')
    expect(shadow.getElementById('fzu-state-error').hidden).toBe(true)
  })

  it('strips query strings and hash fragments from payload.url by default', async () => {
    const { shadow, window, calls } = await loadWidget({
      url: 'https://app.customer.test/settings/oauth?code=secret123&token=abc#frag',
      fetchImpl: withConfig(DEFAULT_CONFIG, () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })),
    })
    openNoteState(shadow)
    typeMessage(shadow, window, 'Privacy test')
    shadow.getElementById('fzu-submit').click()
    await flush()

    const submitCall = calls.find((c) => String(c.url).includes('/widget/submit'))
    const body = JSON.parse(submitCall.init.body)
    expect(body.url).toBe('https://app.customer.test/settings/oauth')
  })

  it('includes query strings when data-include-query="true" is explicitly set', async () => {
    const fullUrl = 'https://app.customer.test/page?tab=billing#top'
    const { shadow, window, calls } = await loadWidget({
      url: fullUrl,
      attrs: { 'data-include-query': 'true' },
      fetchImpl: withConfig(DEFAULT_CONFIG, () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })),
    })
    openNoteState(shadow)
    typeMessage(shadow, window, 'Opt-in query test')
    shadow.getElementById('fzu-submit').click()
    await flush()

    const submitCall = calls.find((c) => String(c.url).includes('/widget/submit'))
    const body = JSON.parse(submitCall.init.body)
    expect(body.url).toBe(fullUrl)
  })

  it('validates non-empty message client-side when rating is 0', async () => {
    const { shadow, calls } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG, () => ({ ok: true, status: 200, json: async () => ({}) })),
    })
    openNoteState(shadow)
    shadow.getElementById('fzu-submit').click()
    await flush()

    const err = shadow.getElementById('fzu-validation-error')
    expect(err.hidden).toBe(false)
    expect(err.getAttribute('role')).toBe('alert')
    expect(err.textContent).toContain('enter a message')
    expect(calls.some((c) => String(c.url).includes('/widget/submit'))).toBe(false)
  })

  it('enforces emailRequired when require_email or allow_anonymous_feedback=false is set', async () => {
    const { shadow, window, calls } = await loadWidget({
      fetchImpl: withConfig(
        { ...DEFAULT_CONFIG, require_email: true },
        () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
      ),
    })
    const emailInput = shadow.getElementById('fzu-email')
    expect(emailInput.getAttribute('placeholder')).toBe('Your email (required)')
    expect(emailInput.required).toBe(true)

    openNoteState(shadow)
    typeMessage(shadow, window, 'Please add SSO')
    shadow.getElementById('fzu-submit').click()
    await flush()

    expect(shadow.getElementById('fzu-validation-error').hidden).toBe(false)
    expect(calls.some((c) => String(c.url).includes('/widget/submit'))).toBe(false)

    // Invalid email syntax rejected client-side
    typeEmail(shadow, window, 'not-an-email')
    shadow.getElementById('fzu-submit').click()
    await flush()
    expect(shadow.getElementById('fzu-validation-error').hidden).toBe(false)
    expect(shadow.getElementById('fzu-validation-error').textContent).toContain('valid email')
    expect(calls.some((c) => String(c.url).includes('/widget/submit'))).toBe(false)

    // Valid email succeeds
    typeEmail(shadow, window, 'user@example.com')
    shadow.getElementById('fzu-submit').click()
    await flush()
    expect(shadow.getElementById('fzu-state-success').hidden).toBe(false)
  })

  it('also treats allow_anonymous_feedback=false as emailRequired', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: withConfig({ ...DEFAULT_CONFIG, allow_anonymous_feedback: false }),
    })
    expect(shadow.getElementById('fzu-email').getAttribute('placeholder')).toBe('Your email (required)')
  })

  it('distinguishes 429, 400, 403, and network errors and supports Back to edit', async () => {
    const scenarios = [
      { resp: () => ({ ok: false, status: 429, json: async () => ({}) }), expectedTitle: 'Too many requests' },
      { resp: () => ({ ok: false, status: 400, json: async () => ({ error: 'Email required' }) }), expectedTitle: 'Please check your input', expectedMsg: 'Email required' },
      { resp: () => ({ ok: false, status: 403, json: async () => ({}) }), expectedTitle: 'Feedback disabled' },
      { resp: () => Promise.reject(new Error('offline')), expectedTitle: 'Connection problem' },
    ]

    for (const sc of scenarios) {
      const { shadow, window } = await loadWidget({
        fetchImpl: withConfig(DEFAULT_CONFIG, sc.resp),
      })
      openNoteState(shadow)
      typeMessage(shadow, window, 'Draft text preserved')
      shadow.getElementById('fzu-submit').click()
      await flush()

      const errState = shadow.getElementById('fzu-state-error')
      expect(errState.hidden).toBe(false)
      expect(errState.getAttribute('role')).toBe('alert')
      expect(shadow.getElementById('fzu-error-title').textContent).toBe(sc.expectedTitle)
      if (sc.expectedMsg) {
        expect(shadow.getElementById('fzu-error-msg').textContent).toBe(sc.expectedMsg)
      }

      // Click "Back to edit" -> returns to note state with draft intact
      shadow.getElementById('fzu-error-back').click()
      expect(shadow.getElementById('fzu-state-note').hidden).toBe(false)
      expect(shadow.getElementById('fzu-message').value).toBe('Draft text preserved')
    }
  })

  it('re-enables the submit button with its original label after a failure', async () => {
    const { shadow, window } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG, () => ({ ok: false, status: 500, json: async () => ({}) })),
    })
    openNoteState(shadow)
    typeMessage(shadow, window, 'Retry me')
    const submitBtn = shadow.getElementById('fzu-submit')
    submitBtn.click()
    expect(submitBtn.disabled).toBe(true)
    expect(submitBtn.textContent).toBe('Sending…')
    await flush()

    expect(submitBtn.disabled).toBe(false)
    expect(submitBtn.textContent).toBe('Send feedback')
  })

  it('retries the submission when the retry button is clicked after a failure', async () => {
    let submitAttempts = 0
    const { shadow, window, calls } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG, (url) => {
        if (!String(url).includes('/widget/submit')) return { ok: false, status: 404, json: async () => ({}) }
        submitAttempts += 1
        return submitAttempts === 1
          ? { ok: false, status: 500, json: async () => ({}) }
          : { ok: true, status: 200, json: async () => ({ ok: true }) }
      }),
    })
    openNoteState(shadow)
    typeMessage(shadow, window, 'Retry this one')
    shadow.getElementById('fzu-submit').click()
    await flush()
    expect(shadow.getElementById('fzu-state-error').hidden).toBe(false)

    shadow.getElementById('fzu-error-retry').click()
    await flush()

    expect(submitAttempts).toBe(2)
    expect(shadow.getElementById('fzu-state-success').hidden).toBe(false)
    expect(calls.filter((c) => String(c.url).includes('/widget/submit')).length).toBe(2)
  })

  it('sends the submit request with an AbortSignal', async () => {
    const { shadow, window, calls } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG, () => ({ ok: true, status: 200, json: async () => ({}) })),
    })
    openNoteState(shadow)
    typeMessage(shadow, window, 'Checking the abort signal')
    shadow.getElementById('fzu-submit').click()
    await flush()

    const submitCall = calls.find((c) => String(c.url).includes('/widget/submit'))
    expect(submitCall).toBeDefined()
    const signal = submitCall.init.signal
    expect(signal).toBeTruthy()
    expect(typeof signal.aborted).toBe('boolean')
    expect(typeof signal.addEventListener).toBe('function')
  })
})
