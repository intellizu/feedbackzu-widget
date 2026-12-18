import { describe, it, expect } from 'vitest'
import {
  loadWidget,
  withConfig,
  DEFAULT_CONFIG,
  flush,
  jsonResponse,
  installConstructableStylesheets,
} from './helpers.js'

function styleText(shadow) {
  const el = shadow.getElementById('fzu-widget-styles')
  if (el) return el.textContent
  return (shadow.adoptedStyleSheets || []).map((sheet) => sheet.cssText).join('')
}

describe('Shadow DOM isolation & strict CSP', () => {
  it('mounts #fzu-widget and its <style> inside an open Shadow Root', async () => {
    const { document, host, shadow } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(host).not.toBeNull()
    expect(shadow).not.toBeNull()
    expect(shadow.mode).toBe('open')
    expect(shadow.getElementById('fzu-widget')).not.toBeNull()
    expect(shadow.getElementById('fzu-widget-styles')).not.toBeNull()
    // Neither widget markup nor widget styles leak into light DOM / document.head
    expect(document.getElementById('fzu-widget')).toBeNull()
    expect(document.getElementById('fzu-widget-styles')).toBeNull()
  })

  it('applies a valid data-csp-nonce to the <style> tag inside the Shadow Root', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-csp-nonce': 'abc123' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(shadow.getElementById('fzu-widget-styles').getAttribute('nonce')).toBe('abc123')
  })

  it('adopts a constructable stylesheet instead of a <style> element when supported', async () => {
    const { document, shadow } = await loadWidget({
      attrs: { 'data-csp-nonce': 'abc123' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
      setup: (window) => installConstructableStylesheets(window),
    })
    // Nothing for CSP style-src to govern: no <style> element anywhere.
    expect(shadow.querySelectorAll('style').length).toBe(0)
    expect(document.querySelectorAll('style').length).toBe(0)
    expect(shadow.adoptedStyleSheets.length).toBe(1)
    expect(styleText(shadow)).toContain('--fzu-accent:#6366f1')
    expect(shadow.getElementById('fzu-widget')).not.toBeNull()
  })

  it('falls back to a nonce-carrying <style> element when replaceSync throws', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-csp-nonce': 'abc123' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
      setup: (window) => installConstructableStylesheets(window, { failReplace: true }),
    })
    expect(shadow.adoptedStyleSheets.length).toBe(0)
    const el = shadow.getElementById('fzu-widget-styles')
    expect(el).not.toBeNull()
    expect(el.getAttribute('nonce')).toBe('abc123')
    expect(el.textContent).toContain('--fzu-accent:#6366f1')
  })

  it('emits zero inline style="..." attributes across all states for strict CSP', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-portal-slug': 'acme' },
      fetchImpl: withConfig(
        { ...DEFAULT_CONFIG, portal_slug: 'acme', portal_url: 'https://portal.feedbackzu.com/acme' },
        (url) => {
          if (String(url).includes('/changelog')) {
            return jsonResponse([{ title: 'Shipped v2', summary: 'Faster', published_at: '2026-06-01T00:00:00Z' }])
          }
          return { ok: false, status: 500, json: async () => ({}) }
        },
      ),
    })

    // Initial state
    expect(shadow.querySelectorAll('[style]').length).toBe(0)

    // Open panel -> click 4-star rating (renders starRecap)
    shadow.getElementById('fzu-trigger').click()
    shadow.querySelector('.fzu-rating-btn[data-rating="4"]').click()
    expect(shadow.querySelectorAll('[style]').length).toBe(0)

    // Submit -> error state
    shadow.getElementById('fzu-submit').click()
    await flush()
    expect(shadow.getElementById('fzu-state-error').hidden).toBe(false)
    expect(shadow.querySelectorAll('[style]').length).toBe(0)

    // Back -> note state -> leave note without score
    shadow.getElementById('fzu-error-back').click()
    expect(shadow.querySelectorAll('[style]').length).toBe(0)

    // Reset -> rating -> changelog
    shadow.getElementById('fzu-rate-instead').click()
    shadow.getElementById('fzu-changelog-open').click()
    expect(shadow.querySelectorAll('[style]').length).toBe(0)
  })

  it('sets type="button" on every <button> and aria-hidden="true" on decorative SVGs', async () => {
    const { shadow } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    const buttons = Array.from(shadow.querySelectorAll('button'))
    expect(buttons.length).toBeGreaterThan(0)
    for (const btn of buttons) {
      expect(btn.getAttribute('type')).toBe('button')
    }
    const svgs = Array.from(shadow.querySelectorAll('svg'))
    expect(svgs.length).toBeGreaterThan(0)
    for (const svg of svgs) {
      expect(svg.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('uses column-reverse for bottom positions and column for top positions', async () => {
    const br = await loadWidget({ attrs: { 'data-position': 'br' }, fetchImpl: withConfig(DEFAULT_CONFIG) })
    expect(styleText(br.shadow)).toContain('flex-direction:column-reverse;')

    const tl = await loadWidget({ attrs: { 'data-position': 'tl' }, fetchImpl: withConfig(DEFAULT_CONFIG) })
    expect(styleText(tl.shadow)).toContain('flex-direction:column;')
  })

  it('styles the close trigger icon as a high-contrast accent pill and sets mobile 480px + max-height', async () => {
    const { shadow } = await loadWidget({ fetchImpl: withConfig(DEFAULT_CONFIG) })
    const css = styleText(shadow)
    expect(css).toContain('.fzu-trigger__icon--close{display:none;width:52px;height:52px;border-radius:50%;background:var(--fzu-accent);color:#fff;')
    expect(css).toContain('@media(max-width:480px)')
    expect(css).toContain('max-height:calc(100dvh - 110px)')
    expect(css).toContain('overflow-y:auto')
    expect(css).toContain('@media(prefers-reduced-motion:reduce)')
  })
})

describe('baseUrl & HTML escaping security', () => {
  it('rejects javascript: data-base-url and falls back to https://feedbackzu.com', async () => {
    const { shadow, window } = await loadWidget({
      attrs: { 'data-base-url': 'javascript:alert(1)' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(window.Feedbackzu.config.baseUrl).toBe('https://feedbackzu.com')
    const links = Array.from(shadow.querySelectorAll('a'))
    for (const a of links) {
      expect(a.getAttribute('href')).not.toContain('javascript:')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })

  it('rejects protocol-relative //evil.com and data: base URLs', async () => {
    const protoRel = await loadWidget({
      attrs: { 'data-base-url': '//evil.com' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(protoRel.window.Feedbackzu.config.baseUrl).toBe('https://feedbackzu.com')

    const dataUri = await loadWidget({
      attrs: { 'data-base-url': 'data:text/html,<script>alert(1)</script>' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(dataUri.window.Feedbackzu.config.baseUrl).toBe('https://feedbackzu.com')
  })

  it('allows empty string and safe relative / paths for data-base-url', async () => {
    const empty = await loadWidget({
      attrs: { 'data-base-url': '' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(empty.window.Feedbackzu.config.baseUrl).toBe('')
    expect(empty.shadow.querySelector('.fzu-panel__footer-logo').getAttribute('href')).toBe('/')

    const rel = await loadWidget({
      attrs: { 'data-base-url': '/assets/' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(rel.window.Feedbackzu.config.baseUrl).toBe('/assets')
  })

  it('escapes HTML in button_label and workspace_name', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: withConfig({
        ...DEFAULT_CONFIG,
        button_label: '"><img src=x onerror=alert(1)>',
        workspace_name: '<script>alert(1)</script>Acme & Co',
      }),
    })
    expect(shadow.querySelector('script')).toBeNull()
    expect(shadow.getElementById('fzu-trigger').getAttribute('aria-label')).toBe('"><img src=x onerror=alert(1)>')
    expect(shadow.querySelector('.fzu-panel__brand-name').textContent).toBe('<script>alert(1)</script>Acme & Co')
  })
})

describe('accent color validation', () => {
  it('applies a safe 6-digit and 3-digit hex data-accent attribute', async () => {
    const six = await loadWidget({
      attrs: { 'data-accent': '#14b8a6' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(styleText(six.shadow)).toContain('--fzu-accent:#14b8a6;')

    const three = await loadWidget({
      attrs: { 'data-accent': '#0af' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(styleText(three.shadow)).toContain('--fzu-accent:#0af;')
  })

  it('rejects 4-, 5-, 7-, and 8-digit hex values and falls back to default', async () => {
    for (const bad of ['#1234', '#12345', '#1234567', '#12345678']) {
      const { shadow } = await loadWidget({
        attrs: { 'data-accent': bad },
        fetchImpl: withConfig(DEFAULT_CONFIG),
      })
      expect(styleText(shadow)).toContain('--fzu-accent:#6C3AED;')
    }
  })

  it('applies a safe CSS keyword and uses color-mix() instead of hardcoded purple', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-accent': 'teal' },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    const css = styleText(shadow)
    expect(css).toContain('--fzu-accent:teal;')
    expect(css).toContain('--fzu-accent-dark:color-mix(in srgb,teal 82%,#000);')
    expect(css).toContain('--fzu-accent-soft:color-mix(in srgb,teal 12%,transparent);')
    expect(css).not.toContain('rgba(108,58,237,')
  })

  it('rejects a CSS-injection attempt via data-accent and falls back to the default', async () => {
    const malicious = 'red; } body { display:none !important; } .x {color:red'
    const { shadow } = await loadWidget({
      attrs: { 'data-accent': malicious },
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    const css = styleText(shadow)
    expect(css).not.toContain('display:none !important')
    expect(css).toContain('--fzu-accent:#6C3AED;')
  })

  it('rejects a malicious server-supplied accent_color the same way', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: withConfig({ ...DEFAULT_CONFIG, accent_color: '</style><script>alert(1)</script>' }),
    })
    const css = styleText(shadow)
    expect(css).not.toContain('<script>')
    expect(css).toContain('--fzu-accent:#6C3AED;')
  })

  it('applies a safe server-supplied accent_color when no data-accent override is set', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: withConfig({ ...DEFAULT_CONFIG, accent_color: '#ec4899' }),
    })
    expect(styleText(shadow)).toContain('--fzu-accent:#ec4899;')
  })

  it('lets an explicit data-accent attribute win over a (safe) server accent_color', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-accent': '#000000' },
      fetchImpl: withConfig({ ...DEFAULT_CONFIG, accent_color: '#ec4899' }),
    })
    expect(styleText(shadow)).toContain('--fzu-accent:#000000;')
  })
})

describe('config resolution, fail-open behavior & changelog scoping', () => {
  it('falls open with defaults when the config fetch rejects', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: () => Promise.reject(new Error('network down')),
    })
    expect(shadow.getElementById('fzu-widget')).not.toBeNull()
    expect(styleText(shadow)).toContain('--fzu-accent:#6C3AED;')
  })

  it('falls open with defaults when the config fetch resolves non-ok', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: () => ({ ok: false, status: 500, json: async () => ({}) }),
    })
    expect(shadow.getElementById('fzu-widget')).not.toBeNull()
  })

  it('renders nothing when the server explicitly disables the widget', async () => {
    const { host } = await loadWidget({
      fetchImpl: withConfig({ ...DEFAULT_CONFIG, enabled: false }),
    })
    expect(host).toBeNull()
  })

  it('uses the server button_label when no override is given', async () => {
    const { shadow } = await loadWidget({
      fetchImpl: withConfig({ ...DEFAULT_CONFIG, button_label: 'Got feedback?' }),
    })
    const trigger = shadow.getElementById('fzu-trigger')
    expect(trigger.getAttribute('aria-label')).toBe('Got feedback?')
  })

  it('skips changelog fetch and hides bell icon when no portal_slug is provided', async () => {
    const { shadow, calls } = await loadWidget({
      fetchImpl: withConfig(DEFAULT_CONFIG),
    })
    expect(calls.some((c) => String(c.url).includes('/changelog'))).toBe(false)
    expect(shadow.getElementById('fzu-changelog-open').hidden).toBe(true)
  })

  it('fetches changelog from server portal_slug, reveals bell, links to portal_url/changelog, and scopes localStorage key', async () => {
    const { shadow, window, calls } = await loadWidget({
      fetchImpl: withConfig(
        {
          ...DEFAULT_CONFIG,
          portal_slug: 'acme',
          portal_url: 'https://feedback.acme.com',
          workspace_name: 'Acme',
        },
        (url) => {
          if (String(url).includes('/portal/acme/changelog')) {
            return jsonResponse([
              { title: 'Dark mode', summary: 'Now live', published_at: '2026-06-01T00:00:00Z' },
            ])
          }
          return { ok: false, status: 404, json: async () => ({}) }
        },
      ),
    })

    expect(calls.some((c) => String(c.url).includes('/portal/acme/changelog'))).toBe(true)
    expect(shadow.getElementById('fzu-changelog-open').hidden).toBe(false)
    expect(shadow.getElementById('fzu-trigger-badge').hidden).toBe(false)
    expect(shadow.querySelector('.fzu-panel__brand-name').textContent).toBe('Acme')

    const fullLink = shadow.getElementById('fzu-changelog-full-link')
    expect(fullLink).not.toBeNull()
    expect(fullLink.getAttribute('href')).toBe('https://feedback.acme.com/changelog?project=demo-workspace')
    expect(fullLink.getAttribute('rel')).toBe('noopener noreferrer')

    // Opening changelog marks it seen under scoped key
    shadow.getElementById('fzu-trigger').click()
    shadow.getElementById('fzu-changelog-open').click()
    expect(window.localStorage.getItem('fzu_last_seen_changelog_acme_demo-workspace')).toBeTruthy()
    expect(window.localStorage.getItem('fzu_last_seen_changelog_acme')).toBeNull()
    expect(window.localStorage.getItem('fzu_last_seen_changelog')).toBeNull()
    expect(shadow.getElementById('fzu-trigger-badge').hidden).toBe(true)
  })
})

describe('per-project changelog', () => {
  const portalConfig = {
    ...DEFAULT_CONFIG,
    portal_slug: 'acme',
    portal_url: 'https://feedback.acme.com',
  }
  const entries = [{ title: 'Dark mode', summary: 'Now live', published_at: '2026-06-01T00:00:00Z' }]
  const changelogHandler = (url) =>
    String(url).includes('/portal/acme/changelog')
      ? jsonResponse(entries)
      : { ok: false, status: 404, json: async () => ({}) }

  it("fetches only the embed's project changelog via ?project_id=", async () => {
    const { calls } = await loadWidget({
      attrs: { 'data-project-id': 'proj/mobile app' },
      fetchImpl: withConfig(portalConfig, changelogHandler),
    })
    const changelogCalls = calls.filter((c) => String(c.url).includes('/changelog'))
    expect(changelogCalls).toHaveLength(1)
    expect(String(changelogCalls[0].url)).toBe(
      'https://api.feedbackzu.com/portal/acme/changelog?project_id=proj%2Fmobile%20app',
    )
  })

  it('links the full changelog to the same project in the portal', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-project-id': 'proj-web' },
      fetchImpl: withConfig(portalConfig, changelogHandler),
    })
    expect(shadow.getElementById('fzu-changelog-full-link').getAttribute('href')).toBe(
      'https://feedback.acme.com/changelog?project=proj-web',
    )
  })

  it("keeps the unread badge per project, so one project's embed does not clear another's", async () => {
    const first = await loadWidget({
      attrs: { 'data-project-id': 'proj-web' },
      fetchImpl: withConfig(portalConfig, changelogHandler),
    })
    first.shadow.getElementById('fzu-trigger').click()
    first.shadow.getElementById('fzu-changelog-open').click()
    expect(first.window.localStorage.getItem('fzu_last_seen_changelog_acme_proj-web')).toBeTruthy()
    expect(first.window.localStorage.getItem('fzu_last_seen_changelog_acme_proj-ios')).toBeNull()

    // A second project's embed on the same origin still shows its badge even
    // though the first project's changelog was marked seen.
    const second = await loadWidget({
      attrs: { 'data-project-id': 'proj-ios' },
      fetchImpl: withConfig(portalConfig, changelogHandler),
      setup: (window) => {
        window.localStorage.setItem('fzu_last_seen_changelog_acme_proj-web', String(Date.now()))
      },
    })
    expect(second.shadow.getElementById('fzu-trigger-badge').hidden).toBe(false)
  })

  it('hides the badge when this project was already seen after the latest entry', async () => {
    const { shadow } = await loadWidget({
      attrs: { 'data-project-id': 'proj-web' },
      fetchImpl: withConfig(portalConfig, changelogHandler),
      setup: (window) => {
        window.localStorage.setItem('fzu_last_seen_changelog_acme_proj-web', String(Date.parse('2026-07-01T00:00:00Z')))
      },
    })
    expect(shadow.getElementById('fzu-changelog-open').hidden).toBe(false)
    expect(shadow.getElementById('fzu-trigger-badge').hidden).toBe(true)
  })
})
