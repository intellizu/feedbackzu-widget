/*!
 * Feedbackzu widget v0.5.2
 * MIT License — https://github.com/intellizu/feedbackzu-widget
 *
 * Embed: <script src="https://cdn.jsdelivr.net/gh/intellizu/feedbackzu-widget@v0.5.2/widget.js"
 *                data-project-id="YOUR_ID"
 *                data-position="br"        (br | bl | tr | tl)
 *                data-theme="light"        (light | dark | auto)
 *                data-accent="#6C3AED"     (hex or basic CSS color keyword)
 *                async
 *        ></script>
 *
 * Config is fetched at startup from the server:
 *   GET https://api.feedbackzu.com/widget/{data-project-id}/config
 * which returns { enabled, button_label, button_position, theme, accent_color,
 * portal_slug?, portal_url?, workspace_name?, require_email?,
 * allow_anonymous_feedback? }.
 * Any data-* attribute on the <script> tag OVERRIDES the corresponding server
 * value, and the server value overrides the built-in defaults. If the workspace
 * has the widget disabled (enabled:false) nothing is rendered. If the config
 * fetch fails, the widget falls open and renders with defaults + data-* overrides.
 *
 * Canonical source: intellizu/feedbackzu-widget (apps/widget/widget.js in the
 * feedbackzu monorepo). Consumers load this via the CDN URL above.
 */
(function () {
  'use strict';

  var API_ENDPOINT = 'https://api.feedbackzu.com/widget/submit';
  var API_BASE = API_ENDPOINT.replace(/\/widget\/submit$/, '');
  var DEFAULT_BASE_URL = 'https://feedbackzu.com';
  var DEFAULT_PORTAL_ORIGIN = 'https://portal.feedbackzu.com';

  /* ── Resolve the embedding <script> tag and read config ─────── */
  var scriptTag = document.currentScript ||
    (typeof document.querySelector === 'function' ? document.querySelector('script[data-project-id]') : null) ||
    (function () {
      var s = document.getElementsByTagName('script');
      return s[s.length - 1];
    })();

  function attr(name, fallback) {
    var v = scriptTag ? scriptTag.getAttribute(name) : null;
    // Treat empty string as an explicit override (e.g. data-base-url="" -> relative URLs).
    return v === null ? fallback : v;
  }
  function oneOf(value, allowed, fallback) {
    return allowed.indexOf(value) !== -1 ? value : fallback;
  }
  function rawAttr(name) {
    return scriptTag ? scriptTag.getAttribute(name) : null;
  }

  /* ── Escaping & validation helpers ──────────────────────────── */
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeBaseUrl(value, fallback) {
    if (typeof value !== 'string') return fallback;
    var v = value.trim();
    if (v === '') return '';
    if (v.charAt(0) === '/') {
      // Reject protocol-relative URLs (//evil.com) and backslashes.
      if (v.charAt(1) === '/' || v.indexOf('\\') !== -1) return fallback;
      return v.replace(/\/+$/, '');
    }
    try {
      var parsed = new URL(v);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return v.replace(/\/+$/, '');
      }
    } catch (e) { /* invalid URL */ }
    return fallback;
  }

  function safeHttpUrl(value) {
    if (typeof value !== 'string') return null;
    var v = value.trim();
    if (!v) return null;
    try {
      var parsed = new URL(v);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href.replace(/\/+$/, '');
      }
    } catch (e) { /* invalid URL */ }
    return null;
  }

  /* Explicit data-* attributes on the <script> tag (highest precedence). */
  var raw = {
    projectId:    attr('data-project-id', null),
    accent:       rawAttr('data-accent'),
    position:     rawAttr('data-position'),
    theme:        rawAttr('data-theme'),
    baseUrl:      safeBaseUrl(attr('data-base-url', DEFAULT_BASE_URL), DEFAULT_BASE_URL),
    slug:         rawAttr('data-portal-slug'),
    cspNonce:     rawAttr('data-csp-nonce'),
    includeQuery: rawAttr('data-include-query') === 'true'
  };

  /* Built-in defaults (lowest precedence). */
  var DEFAULTS = {
    accent: '#6C3AED',
    position: 'br',
    theme: 'light',
    buttonLabel: 'Share feedback',
    workspaceName: 'Feedbackzu'
  };
  var POSITION_CODES = { 'bottom-right': 'br', 'bottom-left': 'bl', 'top-right': 'tr', 'top-left': 'tl' };

  var SAFE_COLOR_KEYWORDS = [
    'black', 'silver', 'gray', 'grey', 'white', 'maroon', 'red', 'purple',
    'fuchsia', 'green', 'lime', 'olive', 'yellow', 'navy', 'blue', 'teal',
    'aqua', 'orange', 'transparent', 'currentcolor'
  ];
  function isSafeColor(value) {
    if (typeof value !== 'string') return false;
    var v = value.trim();
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) return true;
    return SAFE_COLOR_KEYWORDS.indexOf(v.toLowerCase()) !== -1;
  }
  function safeColor(value, fallback) {
    return isSafeColor(value) ? value.trim() : fallback;
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
  }

  /* Merge precedence: data-* attrs > server config > defaults. */
  function resolveConfig(server) {
    server = server || {};
    var slugFromAttr = raw.slug ? String(raw.slug).trim() : '';
    var slugFromServer = server.portal_slug ? String(server.portal_slug).trim() : '';
    var portalSlug = slugFromAttr || slugFromServer || null;

    var portalUrl = safeHttpUrl(server.portal_url) ||
      (portalSlug ? DEFAULT_PORTAL_ORIGIN + '/' + encodeURIComponent(portalSlug) : null);

    var workspaceName = (server.workspace_name && String(server.workspace_name).trim()) || DEFAULTS.workspaceName;
    var requireEmail = Boolean(server.require_email);
    var allowAnonymous = server.allow_anonymous_feedback !== false;
    var emailRequired = Boolean(requireEmail || allowAnonymous === false);

    return {
      projectId:      raw.projectId,
      baseUrl:        raw.baseUrl,
      cspNonce:       raw.cspNonce || null,
      includeQuery:   raw.includeQuery,
      portalSlug:     portalSlug,
      portalUrl:      portalUrl,
      workspaceName:  workspaceName,
      requireEmail:   requireEmail,
      allowAnonymous: allowAnonymous,
      emailRequired:  emailRequired,
      accent:         raw.accent != null ? safeColor(raw.accent, DEFAULTS.accent) : safeColor(server.accent_color, DEFAULTS.accent),
      theme:          raw.theme != null
                        ? oneOf((raw.theme + '').toLowerCase(), ['light', 'dark', 'auto'], DEFAULTS.theme)
                        : oneOf((server.theme || '') + '', ['light', 'dark', 'auto'], DEFAULTS.theme),
      position:       raw.position != null
                        ? oneOf((raw.position + '').toLowerCase(), ['br', 'bl', 'tr', 'tl'], DEFAULTS.position)
                        : (POSITION_CODES[server.button_position] || DEFAULTS.position),
      buttonLabel:    (server.button_label && String(server.button_label)) || DEFAULTS.buttonLabel
    };
  }

  var config;
  var destroyed = false;
  var pendingReadyHandler = null;

  function mountWhenReady() {
    if (destroyed) return;
    if (document.readyState === 'loading' || !document.body) {
      if (pendingReadyHandler) return;
      pendingReadyHandler = function () {
        document.removeEventListener('DOMContentLoaded', pendingReadyHandler);
        pendingReadyHandler = null;
        if (!destroyed && document.body) build();
      };
      document.addEventListener('DOMContentLoaded', pendingReadyHandler);
      return;
    }
    build();
  }

  /* ── Startup: fetch server config, then build ───────────────── */
  function boot() {
    if (!raw.projectId || typeof fetch !== 'function') {
      config = resolveConfig(null);
      mountWhenReady();
      return;
    }

    var settled = false;
    var failOpen = function () {
      if (settled || destroyed) return;
      settled = true;
      config = resolveConfig(null);
      mountWhenReady();
    };

    try {
      fetch(API_BASE + '/widget/' + encodeURIComponent(raw.projectId) + '/config', { method: 'GET' })
        .then(function (res) {
          if (!res.ok) throw new Error('config fetch failed: ' + res.status);
          return res.json();
        })
        .then(function (server) {
          if (settled || destroyed) return;
          settled = true;
          if (server && server.enabled === false) return;
          config = resolveConfig(server);
          mountWhenReady();
        }, failOpen);
    } catch (e) { failOpen(); }
  }

  /* ── Color helpers ──────────────────────────────────────────── */
  function parseHex(hex) {
    var m = /^#([a-f0-9]{6}|[a-f0-9]{3})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    var s = m[1];
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var n = parseInt(s, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function toHex(r, g, b) {
    var x = function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); };
    return '#' + x(r) + x(g) + x(b);
  }
  function darken(color, pct) {
    var c = parseHex(color);
    if (!c) return 'color-mix(in srgb,' + color + ' ' + Math.round((1 - pct) * 100) + '%,#000)';
    var f = 1 - pct;
    return toHex(c.r * f, c.g * f, c.b * f);
  }
  function rgba(color, alpha) {
    var c = parseHex(color);
    if (!c) return 'color-mix(in srgb,' + color + ' ' + Math.round(alpha * 100) + '%,transparent)';
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }

  /* ── Build + wire the widget (runs once, after config resolves) ─ */
  function build() {
    if (destroyed || !document.body) return;
    /* Prevent double-init */
    if (document.getElementById('fzu-widget-host')) return;

    var accent     = config.accent;
    var accentDark = darken(accent, 0.18);
    var accentSoft = rgba(accent, 0.12);
    var accentGlow = rgba(accent, 0.4);

    /* ── Position offsets, flex direction, and animation origin ── */
    var POSITIONS = {
      br: { v: 'bottom:24px', h: 'right:24px', origin: 'bottom right', items: 'flex-end',   dir: 'column-reverse', yShift: '8px'  },
      bl: { v: 'bottom:24px', h: 'left:24px',  origin: 'bottom left',  items: 'flex-start', dir: 'column-reverse', yShift: '8px'  },
      tr: { v: 'top:24px',    h: 'right:24px', origin: 'top right',    items: 'flex-end',   dir: 'column',         yShift: '-8px' },
      tl: { v: 'top:24px',    h: 'left:24px',  origin: 'top left',     items: 'flex-start', dir: 'column',         yShift: '-8px' }
    };
    var pos = POSITIONS[config.position];

    /* ── Theme variables ────────────────────────────────────────── */
    var THEMES = {
      light: [
        '--fzu-bg:#fff',
        '--fzu-text:#0f172a',
        '--fzu-text-muted:#64748b',
        '--fzu-border:#e2e8f0',
        '--fzu-surface:#fafafa',
        '--fzu-surface-focus:#fff',
        '--fzu-close-bg:rgba(255,255,255,.15)',
        '--fzu-close-bg-hover:rgba(255,255,255,.28)',
        '--fzu-shadow:0 8px 40px rgba(0,0,0,.16),0 2px 10px rgba(0,0,0,.08),0 0 0 1px rgba(0,0,0,.06)',
        '--fzu-star-empty:#d1d5db',
        '--fzu-skip-text:#6b7280',
        '--fzu-skip-text-hover:#374151',
        '--fzu-skip-border-hover:#9ca3af',
        '--fzu-note-link:#64748b',
        '--fzu-success-sub:#64748b',
        '--fzu-error-text:#dc2626'
      ].join(';'),
      dark: [
        '--fzu-bg:#1e293b',
        '--fzu-text:#f1f5f9',
        '--fzu-text-muted:#94a3b8',
        '--fzu-border:#334155',
        '--fzu-surface:#0f172a',
        '--fzu-surface-focus:#0b1220',
        '--fzu-close-bg:rgba(255,255,255,.12)',
        '--fzu-close-bg-hover:rgba(255,255,255,.22)',
        '--fzu-shadow:0 8px 40px rgba(0,0,0,.55),0 2px 10px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.06)',
        '--fzu-star-empty:#475569',
        '--fzu-skip-text:#cbd5e1',
        '--fzu-skip-text-hover:#f1f5f9',
        '--fzu-skip-border-hover:#64748b',
        '--fzu-note-link:#94a3b8',
        '--fzu-success-sub:#cbd5e1',
        '--fzu-error-text:#f87171'
      ].join(';')
    };

    /* ── CSS (scoped inside Shadow DOM) ─────────────────────────── */
    var css = [
      ':host{all:initial;display:block}',
      '*,*::before,*::after{box-sizing:border-box}',
      '[hidden]{display:none!important}',

      /* Root container + per-instance custom properties */
      '#fzu-widget{',
        '--fzu-accent:' + accent + ';',
        '--fzu-accent-dark:' + accentDark + ';',
        '--fzu-accent-soft:' + accentSoft + ';',
        '--fzu-accent-glow:' + accentGlow + ';',
        THEMES.light + ';',
        'position:fixed;', pos.v, ';', pos.h, ';',
        'z-index:2147483600;',
        'font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;',
        'font-size:14px;line-height:1.5;color:var(--fzu-text);text-align:left;',
        'display:flex;flex-direction:' + pos.dir + ';align-items:' + pos.items + ';gap:12px;',
        'width:fit-content;height:fit-content;',
      '}',
      '#fzu-widget[data-theme="dark"]{' + THEMES.dark + '}',
      '@media(prefers-color-scheme:dark){#fzu-widget[data-theme="auto"]{' + THEMES.dark + '}}',

      /* Focus-visible outlines for keyboard accessibility */
      '#fzu-widget button:focus-visible,#fzu-widget a:focus-visible,#fzu-widget input:focus-visible,#fzu-widget textarea:focus-visible{outline:2px solid var(--fzu-accent);outline-offset:2px}',
      '.fzu-panel__header button:focus-visible{outline-color:#fff}',

      /* Panel */
      '#fzu-panel{display:none;width:340px;max-height:calc(100vh - 110px);max-height:calc(100dvh - 110px);overflow-y:auto;background:var(--fzu-bg);border-radius:16px;box-shadow:var(--fzu-shadow);transform-origin:' + pos.origin + ';transform:scale(.92) translateY(' + pos.yShift + ');opacity:0;pointer-events:none;transition:transform 200ms cubic-bezier(.34,1.56,.64,1),opacity 180ms ease}',
      '#fzu-widget.is-open #fzu-panel{display:block;transform:scale(1) translateY(0);opacity:1;pointer-events:all}',

      /* Trigger button */
      '#fzu-trigger{display:flex;align-items:center;justify-content:center;padding:0;background:none;border:none;border-radius:50%;cursor:pointer;transition:transform 180ms ease,filter 180ms ease;line-height:0}',
      '#fzu-trigger:hover{transform:scale(1.08);filter:drop-shadow(0 4px 10px var(--fzu-accent-glow))}',
      '#fzu-trigger:active{transform:scale(.96)}',
      '.fzu-trigger__icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}',
      '.fzu-trigger__icon img{display:block;width:72px;height:72px;max-width:none}',
      '.fzu-trigger__icon--close{display:none;width:52px;height:52px;border-radius:50%;background:var(--fzu-accent);color:#fff;box-shadow:0 4px 14px var(--fzu-accent-glow)}',
      '.fzu-trigger__icon--close svg{display:inline;width:22px;height:22px;max-width:none;stroke:#fff}',
      '#fzu-widget.is-open .fzu-trigger__icon--open{display:none}',
      '#fzu-widget.is-open .fzu-trigger__icon--close{display:inline-flex}',

      /* States */
      '.fzu-state{display:flex;flex-direction:column}',

      /* Panel header */
      '.fzu-panel__header{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;background:linear-gradient(135deg,var(--fzu-accent) 0%,var(--fzu-accent-dark) 100%);border-radius:16px 16px 0 0}',
      '.fzu-panel__brand{display:flex;align-items:center;gap:10px;min-width:0}',
      '.fzu-panel__brand-name{font-size:18px;font-weight:700;color:#fff;letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.fzu-panel__close{background:var(--fzu-close-bg);border:none;cursor:pointer;padding:6px;color:#fff;border-radius:8px;display:flex;align-items:center;line-height:1;transition:background 120ms ease;flex-shrink:0}',
      '.fzu-panel__close:hover{background:var(--fzu-close-bg-hover)}',
      '.fzu-panel__close svg{display:inline;width:16px;height:16px;max-width:none}',

      /* Panel body */
      '.fzu-panel__body{padding:12px 16px 0;display:flex;flex-direction:column;gap:8px}',
      '.fzu-panel__body>*{margin:0}',
      '.fzu-panel__title{font-size:16px;font-weight:700;color:var(--fzu-text);margin:0 0 4px;letter-spacing:-.02em;line-height:1.3}',

      /* Type pills */
      '.fzu-type-row{display:flex;gap:6px}',
      '.fzu-type-btn{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border:1.5px solid var(--fzu-border);border-radius:999px;background:var(--fzu-bg);font-size:12.5px;font-weight:600;color:var(--fzu-text-muted);cursor:pointer;font-family:inherit;line-height:1;transition:border-color 120ms ease,color 120ms ease,background 120ms ease}',
      '.fzu-type-btn:hover{border-color:var(--fzu-accent);color:var(--fzu-accent);background:var(--fzu-accent-soft)}',
      '.fzu-type-btn--active{border-color:var(--fzu-accent);color:var(--fzu-accent);background:var(--fzu-accent-soft)}',

      /* Inputs & counter */
      '.fzu-textarea-wrap{display:flex;flex-direction:column;gap:4px}',
      '.fzu-textarea{width:100%;border:1.5px solid var(--fzu-border);border-radius:10px;padding:10px 12px;font-size:13.5px;font-family:inherit;color:var(--fzu-text);resize:none;transition:border-color 150ms ease,box-shadow 150ms ease;line-height:1.55;background:var(--fzu-surface);display:block}',
      '.fzu-textarea::placeholder{color:var(--fzu-text-muted)}',
      '.fzu-textarea:focus{border-color:var(--fzu-accent);background:var(--fzu-surface-focus);box-shadow:0 0 0 3px var(--fzu-accent-soft)}',
      '.fzu-char-count{text-align:right;font-size:11px;color:var(--fzu-text-muted);line-height:1}',
      '.fzu-input{width:100%;border:1.5px solid var(--fzu-border);border-radius:10px;padding:9px 12px;font-size:13.5px;font-family:inherit;color:var(--fzu-text);transition:border-color 150ms ease,box-shadow 150ms ease;background:var(--fzu-surface);display:block}',
      '.fzu-input::placeholder{color:var(--fzu-text-muted)}',
      '.fzu-input:focus{border-color:var(--fzu-accent);background:var(--fzu-surface-focus);box-shadow:0 0 0 3px var(--fzu-accent-soft)}',
      '.fzu-validation-error{font-size:12px;font-weight:500;color:var(--fzu-error-text);line-height:1.4;margin:0}',

      /* Submit */
      '.fzu-submit{width:100%;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px;background:linear-gradient(135deg,var(--fzu-accent),var(--fzu-accent-dark));color:#fff;border:none;border-radius:10px;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;line-height:1;transition:opacity 150ms ease,transform 150ms ease,box-shadow 150ms ease;box-shadow:0 2px 10px var(--fzu-accent-glow)}',
      '.fzu-submit:hover{opacity:.92;transform:translateY(-1px);box-shadow:0 4px 14px var(--fzu-accent-glow)}',
      '.fzu-submit:active{transform:translateY(0)}',
      '.fzu-submit:disabled{opacity:.55;cursor:not-allowed;transform:none}',

      /* Footer */
      '.fzu-panel__footer{padding:8px 16px 12px;font-size:11px;color:var(--fzu-text-muted);text-align:center;display:flex;align-items:center;justify-content:center;gap:5px}',
      '.fzu-panel__footer--spaced{margin-top:auto;padding-top:16px}',
      '.fzu-panel__footer--compact{padding-top:4px}',
      '.fzu-panel__footer a{color:var(--fzu-accent);text-decoration:none;font-weight:600}',
      '.fzu-panel__footer a:hover{text-decoration:underline}',
      '.fzu-panel__footer-logo{display:inline-flex;align-items:center;gap:4px;color:var(--fzu-accent);font-weight:600}',
      '.fzu-panel__footer-icon{height:14px;width:auto;display:inline-block}',

      /* Success & error states */
      '.fzu-state--success{padding:32px 20px 0;align-items:center;text-align:center;min-height:260px}',
      '.fzu-success__icon{width:56px;height:56px;display:flex;align-items:center;justify-content:center;margin-bottom:16px}',
      '.fzu-success__icon img{width:40px;height:40px}',
      '.fzu-success__title{font-size:17px;font-weight:700;color:var(--fzu-text);margin:0 0 8px;letter-spacing:-.02em;line-height:1.3}',
      '.fzu-success__sub{font-size:13.5px;color:var(--fzu-success-sub);margin:0 0 20px;line-height:1.55}',
      '.fzu-success__btn{padding:9px 18px;border:1.5px solid var(--fzu-border);border-radius:999px;background:var(--fzu-bg);font-size:13px;font-weight:600;color:var(--fzu-text-muted);cursor:pointer;font-family:inherit;transition:border-color 120ms ease,color 120ms ease,background 120ms ease}',
      '.fzu-success__btn:hover{border-color:var(--fzu-accent);color:var(--fzu-accent)}',
      '.fzu-success__btn--primary{background:var(--fzu-accent);border-color:var(--fzu-accent);color:#fff}',
      '.fzu-success__btn--primary:hover{opacity:.92;color:#fff}',
      '.fzu-error-actions{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap}',

      /* Rating row */
      '.fzu-rating-row{display:flex;justify-content:space-between;margin:4px 0}',
      '.fzu-rating-btn{width:44px;height:44px;border:none;background:none;padding:0;font-family:inherit;color:var(--fzu-star-empty);cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:8px;transition:color 80ms ease,transform 80ms ease}',
      '.fzu-rating-btn:hover,.fzu-rating-btn--hover{color:#f59e0b;transform:scale(1.15)}',
      '.fzu-rating-btn--active{color:#f59e0b}',
      '.fzu-rating-btn svg{display:block;width:28px;height:28px;max-width:none}',

      /* Note link */
      '.fzu-rating-note-link{text-align:center;margin-bottom:4px}',
      '.fzu-note-link{background:none;border:none;font-size:12px;color:var(--fzu-note-link);cursor:pointer;font-family:inherit;padding:2px 4px;border-radius:4px;transition:color 120ms ease}',
      '.fzu-note-link:hover{color:var(--fzu-accent)}',

      /* Note header */
      '.fzu-note-header{display:flex;flex-direction:column;align-items:flex-start;gap:6px}',
      '.fzu-note-header .fzu-panel__title{margin:0}',
      '.fzu-note-score{display:flex;align-items:center;gap:2px;flex-shrink:0}',
      '.fzu-note-score svg{display:block;max-width:none}',
      '.fzu-star-recap--filled{color:#f59e0b}',
      '.fzu-star-recap--empty{color:var(--fzu-star-empty)}',
      '.fzu-note-actions{display:flex;gap:8px;align-items:center;margin-bottom:4px}',
      '.fzu-note-actions .fzu-submit{flex:1}',

      /* Skip */
      '.fzu-skip{padding:11px 14px;border:1.5px solid var(--fzu-border);border-radius:10px;background:var(--fzu-bg);font-size:13px;font-weight:600;font-family:inherit;color:var(--fzu-skip-text);cursor:pointer;white-space:nowrap;transition:border-color 120ms ease,color 120ms ease}',
      '.fzu-skip:hover{border-color:var(--fzu-skip-border-hover);color:var(--fzu-skip-text-hover)}',

      /* Unread-changelog badge dot */
      '.fzu-badge-dot{position:absolute;top:-2px;right:-2px;width:11px;height:11px;border-radius:50%;background:#ef4444;border:2px solid #fff;box-sizing:content-box}',
      '.fzu-trigger__icon--open{position:relative}',

      /* Panel header changelog button + back button */
      '.fzu-panel__header-actions{display:flex;align-items:center;gap:6px;flex-shrink:0}',
      '.fzu-panel__changelog-btn,.fzu-panel__back{position:relative;background:var(--fzu-close-bg);border:none;cursor:pointer;padding:6px;color:#fff;border-radius:8px;display:flex;align-items:center;line-height:1;transition:background 120ms ease}',
      '.fzu-panel__changelog-btn:hover,.fzu-panel__back:hover{background:var(--fzu-close-bg-hover)}',
      '.fzu-panel__changelog-btn svg,.fzu-panel__back svg{display:inline;width:16px;height:16px;max-width:none}',
      '.fzu-panel__back{margin-right:2px}',
      '.fzu-panel__changelog-btn .fzu-badge-dot{border-color:var(--fzu-accent)}',

      /* Changelog list */
      '.fzu-changelog-body{padding-bottom:12px;max-height:320px;overflow-y:auto}',
      '.fzu-changelog-empty{font-size:13px;color:var(--fzu-text-muted);text-align:center;padding:28px 0}',
      '.fzu-changelog-item{padding:10px 0;border-bottom:1px solid var(--fzu-border)}',
      '.fzu-changelog-item:last-child{border-bottom:none}',
      '.fzu-changelog-item-title{font-size:13.5px;font-weight:700;color:var(--fzu-text);margin-bottom:3px;line-height:1.35}',
      '.fzu-changelog-item-summary{font-size:12.5px;color:var(--fzu-text-muted);line-height:1.5;margin-bottom:4px}',
      '.fzu-changelog-item-date{font-size:11px;color:var(--fzu-text-muted);font-weight:600}',

      /* Mobile */
      '@media(max-width:480px){#fzu-widget{' + pos.v.replace('24px', '16px') + ';' + pos.h.replace('24px', '16px') + '}#fzu-panel{width:calc(100vw - 32px)}}',

      /* Reduced motion */
      '@media(prefers-reduced-motion:reduce){#fzu-panel,#fzu-trigger,.fzu-panel__close,.fzu-type-btn,.fzu-textarea,.fzu-input,.fzu-submit,.fzu-success__btn,.fzu-rating-btn,.fzu-note-link,.fzu-skip,.fzu-panel__changelog-btn,.fzu-panel__back{transition:none!important}#fzu-panel{transform:none!important}#fzu-trigger:hover,#fzu-trigger:active,.fzu-submit:hover,.fzu-rating-btn:hover,.fzu-rating-btn--hover{transform:none!important}}'
    ].join('');

    /* Styles go in through a constructable stylesheet adopted by the Shadow
     * Root. CSP style-src governs <style> elements and style attributes, not
     * CSSOM, so this works under a strict style-src 'self' (no
     * 'unsafe-inline', no nonce) where a <style> element would be blocked.
     * Browsers without constructable stylesheets (Safari before 16.4) get a
     * <style> element instead, which carries data-csp-nonce when one is set. */
    function applyStyles(root, cssText, nonce) {
      try {
        if (typeof CSSStyleSheet === 'function' &&
            typeof CSSStyleSheet.prototype.replaceSync === 'function' &&
            'adoptedStyleSheets' in root) {
          var sheet = new CSSStyleSheet();
          sheet.replaceSync(cssText);
          root.adoptedStyleSheets = [sheet];
          return 'adopted';
        }
      } catch (e) {
        /* Fall through to the <style> element. */
      }
      var styleEl = document.createElement('style');
      styleEl.id = 'fzu-widget-styles';
      if (nonce) {
        styleEl.nonce = nonce;
        styleEl.setAttribute('nonce', nonce);
      }
      styleEl.textContent = cssText;
      root.appendChild(styleEl);
      return 'element';
    }

    var host = document.createElement('div');
    host.id = 'fzu-widget-host';
    var shadow = host.attachShadow({ mode: 'open' });

    applyStyles(shadow, css, config.cspNonce);

    /* ── HTML ───────────────────────────────────────────────────── */
    var starSvg  = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" width="28" height="28"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
    var closeSvg = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    var bellSvg  = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
    var backSvg  = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="15 18 9 12 15 6"/></svg>';

    var safeBase     = escapeHtml(config.baseUrl);
    var safeHomeHref = escapeHtml(config.baseUrl || '/');
    var safeBrand    = escapeHtml(config.workspaceName);
    var safeBtnLabel = escapeHtml(config.buttonLabel);
    var safeTheme    = escapeHtml(config.theme);
    var safePos      = escapeHtml(config.position);
    var emailPh      = config.emailRequired ? 'Your email (required)' : 'Your email (optional)';
    var emailReqAttr = config.emailRequired ? ' required aria-required="true"' : ' aria-required="false"';
    // The portal filters by project with ?project=, so the full-changelog link
    // opens on this embed's project, matching the in-widget list.
    var changelogHref = config.portalUrl
      ? escapeHtml(config.portalUrl + '/changelog' +
          (config.projectId ? '?project=' + encodeURIComponent(config.projectId) : ''))
      : '';

    var brandIcon = '<img src="' + safeBase + '/images/favicon.svg" alt="" class="fzu-panel__footer-icon" />';
    var poweredBy = 'Powered by <a href="' + safeHomeHref + '" target="_blank" rel="noopener noreferrer" class="fzu-panel__footer-logo">' + brandIcon + '<span>Feedbackzu</span></a>';
    var changelogFooter = changelogHref
      ? '<div class="fzu-panel__footer fzu-panel__footer--compact"><a id="fzu-changelog-full-link" href="' + changelogHref + '" target="_blank" rel="noopener noreferrer">See the full changelog →</a></div>'
      : '';

    var html = [
      '<div id="fzu-widget" role="region" data-theme="' + safeTheme + '" data-position="' + safePos + '" aria-label="Feedbackzu widget">',

      '<button type="button" id="fzu-trigger" aria-label="' + safeBtnLabel + '" aria-expanded="false" aria-controls="fzu-panel">',
      '  <span class="fzu-trigger__icon fzu-trigger__icon--open">',
      '    <img src="' + safeBase + '/images/favicon.svg" alt="" width="72" height="72" />',
      '    <span class="fzu-badge-dot" id="fzu-trigger-badge" hidden></span>',
      '  </span>',
      '  <span class="fzu-trigger__icon fzu-trigger__icon--close">',
      '    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
      '  </span>',
      '</button>',

      '<div id="fzu-panel" role="dialog" aria-modal="true" aria-label="Share your feedback" tabindex="-1">',

      '<div class="fzu-state fzu-state--rating" id="fzu-state-rating">',
      '  <div class="fzu-panel__header">',
      '    <div class="fzu-panel__brand"><span class="fzu-panel__brand-name">' + safeBrand + '</span></div>',
      '    <div class="fzu-panel__header-actions">',
      '      <button type="button" class="fzu-panel__changelog-btn" id="fzu-changelog-open" aria-label="What\'s new" hidden>' + bellSvg + '<span class="fzu-badge-dot" id="fzu-changelog-badge" hidden></span></button>',
      '      <button type="button" class="fzu-panel__close" aria-label="Close">' + closeSvg + '</button>',
      '    </div>',
      '  </div>',
      '  <div class="fzu-panel__body">',
      '    <p class="fzu-panel__title">How are we doing?</p>',
      '    <div class="fzu-rating-row" role="group" aria-label="Rating 1 to 5">',
      '      <button type="button" class="fzu-rating-btn" data-rating="1" aria-label="1 star">' + starSvg + '</button>',
      '      <button type="button" class="fzu-rating-btn" data-rating="2" aria-label="2 stars">' + starSvg + '</button>',
      '      <button type="button" class="fzu-rating-btn" data-rating="3" aria-label="3 stars">' + starSvg + '</button>',
      '      <button type="button" class="fzu-rating-btn" data-rating="4" aria-label="4 stars">' + starSvg + '</button>',
      '      <button type="button" class="fzu-rating-btn" data-rating="5" aria-label="5 stars">' + starSvg + '</button>',
      '    </div>',
      '    <div class="fzu-rating-note-link"><button type="button" class="fzu-note-link" id="fzu-leave-note">Leave a note instead →</button></div>',
      '  </div>',
      '  <div class="fzu-panel__footer">' + poweredBy + '</div>',
      '</div>',

      '<div class="fzu-state fzu-state--note" id="fzu-state-note" hidden>',
      '  <div class="fzu-panel__header">',
      '    <div class="fzu-panel__brand"><span class="fzu-panel__brand-name">' + safeBrand + '</span></div>',
      '    <button type="button" class="fzu-panel__close" aria-label="Close">' + closeSvg + '</button>',
      '  </div>',
      '  <div class="fzu-panel__body">',
      '    <div class="fzu-note-header">',
      '      <div class="fzu-note-score" id="fzu-note-score" aria-label="Your rating"></div>',
      '      <p class="fzu-panel__title" id="fzu-note-prompt">Want to add anything?</p>',
      '    </div>',
      '    <div class="fzu-type-row" id="fzu-type-row" role="group" aria-label="Feedback type">',
      '      <button type="button" class="fzu-type-btn" data-type="idea" aria-pressed="false">Idea</button>',
      '      <button type="button" class="fzu-type-btn" data-type="issue" aria-pressed="false">Issue</button>',
      '      <button type="button" class="fzu-type-btn" data-type="other" aria-pressed="false">Other</button>',
      '    </div>',
      '    <div class="fzu-textarea-wrap">',
      '      <textarea id="fzu-message" class="fzu-textarea" placeholder="Optional — tell us more…" rows="3" aria-label="Additional feedback" maxlength="500"></textarea>',
      '      <div class="fzu-char-count" id="fzu-char-count" aria-live="off">0/500</div>',
      '    </div>',
      '    <input type="email" id="fzu-email" class="fzu-input" placeholder="' + escapeHtml(emailPh) + '" aria-label="Email address"' + emailReqAttr + ' />',
      '    <p class="fzu-validation-error" id="fzu-validation-error" role="alert" aria-live="assertive" hidden></p>',
      '    <div class="fzu-note-actions">',
      '      <button type="button" class="fzu-submit" id="fzu-submit">Send feedback</button>',
      '      <button type="button" class="fzu-skip" id="fzu-skip">Skip</button>',
      '    </div>',
      '    <div class="fzu-rating-note-link" id="fzu-rate-instead-wrap"><button type="button" class="fzu-note-link" id="fzu-rate-instead">← Rate instead</button></div>',
      '  </div>',
      '  <div class="fzu-panel__footer">' + poweredBy + '</div>',
      '</div>',

      '<div class="fzu-state fzu-state--success" id="fzu-state-success" role="status" aria-live="polite" hidden>',
      '  <div class="fzu-success__icon"><img src="' + safeBase + '/images/favicon.svg" alt="" width="40" height="40" /></div>',
      '  <h3 class="fzu-success__title">Thanks!</h3>',
      '  <p class="fzu-success__sub">Your feedback helps us improve.</p>',
      '  <button type="button" class="fzu-success__btn" id="fzu-success-back">Rate again</button>',
      '  <div class="fzu-panel__footer fzu-panel__footer--spaced">' + poweredBy + '</div>',
      '</div>',

      '<div class="fzu-state fzu-state--success" id="fzu-state-error" role="alert" aria-live="assertive" hidden>',
      '  <h3 class="fzu-success__title" id="fzu-error-title">Something went wrong</h3>',
      '  <p class="fzu-success__sub" id="fzu-error-msg">Your feedback wasn\'t sent. Please try again.</p>',
      '  <div class="fzu-error-actions">',
      '    <button type="button" class="fzu-success__btn" id="fzu-error-back">Back to edit</button>',
      '    <button type="button" class="fzu-success__btn fzu-success__btn--primary" id="fzu-error-retry">Try again</button>',
      '  </div>',
      '  <div class="fzu-panel__footer fzu-panel__footer--spaced">' + poweredBy + '</div>',
      '</div>',

      '<div class="fzu-state fzu-state--changelog" id="fzu-state-changelog" hidden>',
      '  <div class="fzu-panel__header">',
      '    <div class="fzu-panel__brand">',
      '      <button type="button" class="fzu-panel__back" id="fzu-changelog-back" aria-label="Back">' + backSvg + '</button>',
      '      <span class="fzu-panel__brand-name">What\'s new</span>',
      '    </div>',
      '    <button type="button" class="fzu-panel__close" aria-label="Close">' + closeSvg + '</button>',
      '  </div>',
      '  <div class="fzu-panel__body fzu-changelog-body" id="fzu-changelog-list">',
      '    <p class="fzu-changelog-empty" id="fzu-changelog-empty">No updates yet.</p>',
      '  </div>',
      changelogFooter,
      '</div>',

      '</div>',
      '</div>'
    ].join('');

    var wrapper = document.createElement('div');
    wrapper.innerHTML = html;
    shadow.appendChild(wrapper.firstChild);
    document.body.appendChild(host);

    /* ── Wiring (all lookups scoped to shadow root) ─────────────── */
    var widget            = shadow.getElementById('fzu-widget');
    var panel             = shadow.getElementById('fzu-panel');
    var trigger           = shadow.getElementById('fzu-trigger');
    var stateRating       = shadow.getElementById('fzu-state-rating');
    var stateNote         = shadow.getElementById('fzu-state-note');
    var stateSuccess      = shadow.getElementById('fzu-state-success');
    var stateError        = shadow.getElementById('fzu-state-error');
    var stateChangelog    = shadow.getElementById('fzu-state-changelog');
    var triggerBadge      = shadow.getElementById('fzu-trigger-badge');
    var changelogBadge    = shadow.getElementById('fzu-changelog-badge');
    var changelogOpenBtn  = shadow.getElementById('fzu-changelog-open');
    var changelogBackBtn  = shadow.getElementById('fzu-changelog-back');
    var changelogListEl   = shadow.getElementById('fzu-changelog-list');
    var changelogEmptyEl  = shadow.getElementById('fzu-changelog-empty');
    var noteScore         = shadow.getElementById('fzu-note-score');
    var notePrompt        = shadow.getElementById('fzu-note-prompt');
    var messageEl         = shadow.getElementById('fzu-message');
    var charCountEl       = shadow.getElementById('fzu-char-count');
    var emailEl           = shadow.getElementById('fzu-email');
    var validationErrEl   = shadow.getElementById('fzu-validation-error');
    var submitBtn         = shadow.getElementById('fzu-submit');
    var skipBtn           = shadow.getElementById('fzu-skip');
    var backBtn           = shadow.getElementById('fzu-success-back');
    var errorTitleEl      = shadow.getElementById('fzu-error-title');
    var errorMsgEl        = shadow.getElementById('fzu-error-msg');
    var errorBackBtn      = shadow.getElementById('fzu-error-back');
    var errorRetryBtn     = shadow.getElementById('fzu-error-retry');
    var leaveNoteBtn      = shadow.getElementById('fzu-leave-note');
    var rateInsteadBtn    = shadow.getElementById('fzu-rate-instead');
    var rateInsteadWrap   = shadow.getElementById('fzu-rate-instead-wrap');
    var typeRow           = shadow.getElementById('fzu-type-row');
    var ratingBtns        = widget.querySelectorAll('.fzu-rating-btn');
    var selectedRating    = 0;
    var selectedType      = null;

    var prompts = ['', 'What went wrong?', 'What could be better?', 'Any thoughts to share?', 'What did you like?', 'What do you love?'];

    function starRecap(rating) {
      var s = '';
      for (var i = 1; i <= 5; i++) {
        var filled = i <= rating;
        s += '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' + (filled ? 'currentColor' : 'none') +
          '" stroke="currentColor" stroke-width="1.5" width="18" height="18" class="' +
          (filled ? 'fzu-star-recap--filled' : 'fzu-star-recap--empty') +
          '"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
      }
      return s;
    }

    function clearValidationError() {
      if (!validationErrEl) return;
      validationErrEl.textContent = '';
      validationErrEl.hidden = true;
    }

    function showValidationError(msg, focusEl) {
      if (validationErrEl) {
        validationErrEl.textContent = msg;
        validationErrEl.hidden = false;
      }
      if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
    }

    function updateCharCount() {
      if (!charCountEl || !messageEl) return;
      charCountEl.textContent = String(messageEl.value.length) + '/500';
    }

    /* ── Focus management (Shadow DOM aware) ────────────────────── */
    var FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

    function isElementVisible(el) {
      if (!el || el.hidden) return false;
      if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
      return el.offsetParent !== null;
    }

    function getFocusable() {
      return Array.prototype.slice.call(panel.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter(isElementVisible);
    }

    function moveFocusIntoPanel() {
      if (!widget.classList.contains('is-open')) return;
      var items = getFocusable();
      var target = items[0] || panel;
      if (typeof target.focus === 'function') target.focus();
    }

    function trapTabKey(e) {
      if (e.key !== 'Tab') return;
      var items = getFocusable();
      if (!items.length) { e.preventDefault(); return; }
      var first = items[0];
      var last = items[items.length - 1];
      var active = shadow.activeElement;
      if (!active || !panel.contains(active) || items.indexOf(active) === -1) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    function showState(name) {
      stateRating.hidden  = name !== 'rating';
      stateNote.hidden    = name !== 'note';
      stateSuccess.hidden = name !== 'success';
      if (stateError)     stateError.hidden = name !== 'error';
      if (stateChangelog) stateChangelog.hidden = name !== 'changelog';
      if (widget.classList.contains('is-open')) {
        moveFocusIntoPanel();
      }
    }

    function openNoteState(withScore) {
      clearValidationError();
      if (noteScore) {
        noteScore.innerHTML = withScore ? starRecap(selectedRating) : '';
        noteScore.hidden = !withScore;
      }
      if (notePrompt)      notePrompt.textContent = withScore ? (prompts[selectedRating] || 'Want to add anything?') : 'What\'s on your mind?';
      if (messageEl)       messageEl.placeholder = withScore ? 'Optional — tell us more…' : 'Tell us what\'s on your mind…';
      if (typeRow)         typeRow.hidden = Boolean(withScore);
      if (rateInsteadWrap) rateInsteadWrap.hidden = Boolean(withScore);
      if (skipBtn)         skipBtn.hidden = !withScore;
      showState('note');
    }

    function reset() {
      selectedRating = 0;
      selectedType = null;
      ratingBtns.forEach(function (b) { b.classList.remove('fzu-rating-btn--active', 'fzu-rating-btn--hover'); });
      widget.querySelectorAll('.fzu-type-btn').forEach(function (b) {
        b.classList.remove('fzu-type-btn--active');
        b.setAttribute('aria-pressed', 'false');
      });
      if (messageEl)       messageEl.value = '';
      if (emailEl)         emailEl.value = '';
      updateCharCount();
      clearValidationError();
      if (noteScore)       { noteScore.innerHTML = ''; noteScore.hidden = false; }
      if (typeRow)         typeRow.hidden = false;
      if (rateInsteadWrap) rateInsteadWrap.hidden = false;
      if (skipBtn)         skipBtn.hidden = false;
      if (submitBtn)       { submitBtn.disabled = false; submitBtn.textContent = 'Send feedback'; }
      showState('rating');
    }

    function openPanel() {
      if (widget.classList.contains('is-open')) return;
      widget.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      document.addEventListener('keydown', trapTabKey, true);
      setTimeout(moveFocusIntoPanel, 0);
    }

    function closePanel() {
      if (!widget.classList.contains('is-open')) return;
      widget.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
      document.removeEventListener('keydown', trapTabKey, true);
      trigger.focus();
    }

    function togglePanel() {
      if (widget.classList.contains('is-open')) closePanel(); else openPanel();
    }

    function getSubmissionUrl() {
      if (config.includeQuery) return window.location.href;
      if (window.location && window.location.origin && window.location.origin !== 'null') {
        return window.location.origin + (window.location.pathname || '/');
      }
      return String((window.location && window.location.href) || '').split(/[?#]/)[0];
    }

    function setErrorDetails(status, serverMsg) {
      var title = 'Something went wrong';
      var msg = 'Your feedback wasn\'t sent. Please try again.';
      if (status === 429) {
        title = 'Too many requests';
        msg = 'You\'ve sent feedback recently. Please wait a moment and try again.';
      } else if (status === 400 || status === 422) {
        title = 'Please check your input';
        msg = serverMsg || 'Some details couldn\'t be accepted. Go back to edit and try again.';
      } else if (status === 403) {
        title = 'Feedback disabled';
        msg = 'This workspace isn\'t accepting feedback right now.';
      } else if (status === 0) {
        title = 'Connection problem';
        msg = 'We couldn\'t reach Feedbackzu. Check your connection and try again.';
      }
      if (errorTitleEl) errorTitleEl.textContent = title;
      if (errorMsgEl)   errorMsgEl.textContent = msg;
    }

    function submitFeedback() {
      clearValidationError();
      var message = ((messageEl && messageEl.value) || '').trim();
      var email   = ((emailEl && emailEl.value) || '').trim();

      if (selectedRating === 0 && !message) {
        showValidationError('Please enter a message before sending.', messageEl);
        return;
      }
      if (config.emailRequired && !email) {
        showValidationError('Please enter your email address.', emailEl);
        return;
      }
      if (email && !isValidEmail(email)) {
        showValidationError('Please enter a valid email address.', emailEl);
        return;
      }

      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }

      var payload = {
        workspace_id: config.projectId,
        rating:       selectedRating || undefined,
        type:         selectedType || undefined,
        message:      message || undefined,
        author_email: email || undefined,
        url:          getSubmissionUrl()
      };

      var done = function () { showState('success'); };
      var fail = function (status, serverMsg) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Send feedback'; }
        setErrorDetails(status, serverMsg);
        showState('error');
      };

      if (!config.projectId) { setTimeout(done, 400); return; }

      var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timeoutId = controller ? setTimeout(function () { controller.abort(); }, 10000) : null;

      try {
        fetch(API_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true,
          signal: controller ? controller.signal : undefined
        }).then(function (res) {
          if (timeoutId) clearTimeout(timeoutId);
          if (res && res.ok) { done(); return; }
          var status = (res && typeof res.status === 'number') ? res.status : 500;
          if (res && typeof res.json === 'function' && (status === 400 || status === 422)) {
            res.json().then(function (body) {
              var serverMsg = body && typeof (body.error || body.message) === 'string'
                ? (body.error || body.message)
                : '';
              fail(status, serverMsg);
            }, function () {
              fail(status, '');
            });
          } else {
            fail(status, '');
          }
        }, function () {
          if (timeoutId) clearTimeout(timeoutId);
          fail(0, '');
        });
      } catch (e) {
        if (timeoutId) clearTimeout(timeoutId);
        fail(0, '');
      }
    }

    if (messageEl) {
      messageEl.addEventListener('input', function () {
        updateCharCount();
        clearValidationError();
      });
    }
    if (emailEl) {
      emailEl.addEventListener('input', clearValidationError);
    }

    trigger.addEventListener('click', togglePanel);
    widget.querySelectorAll('.fzu-panel__close').forEach(function (btn) { btn.addEventListener('click', closePanel); });
    if (leaveNoteBtn)     leaveNoteBtn.addEventListener('click', function () { openNoteState(false); });
    if (rateInsteadBtn)   rateInsteadBtn.addEventListener('click', reset);
    if (submitBtn)        submitBtn.addEventListener('click', submitFeedback);
    if (skipBtn)          skipBtn.addEventListener('click', submitFeedback);
    if (backBtn)          backBtn.addEventListener('click', reset);
    if (errorBackBtn)     errorBackBtn.addEventListener('click', function () { showState('note'); });
    if (errorRetryBtn)    errorRetryBtn.addEventListener('click', submitFeedback);
    if (changelogOpenBtn) changelogOpenBtn.addEventListener('click', function () { showState('changelog'); markChangelogSeen(); });
    if (changelogBackBtn) changelogBackBtn.addEventListener('click', function () { showState('rating'); });

    ratingBtns.forEach(function (btn) {
      btn.addEventListener('mouseenter', function () {
        var r = parseInt(btn.dataset.rating, 10);
        ratingBtns.forEach(function (b) { b.classList.toggle('fzu-rating-btn--hover', parseInt(b.dataset.rating, 10) <= r); });
      });
      btn.addEventListener('mouseleave', function () {
        ratingBtns.forEach(function (b) { b.classList.remove('fzu-rating-btn--hover'); });
      });
      btn.addEventListener('click', function () {
        selectedRating = parseInt(btn.dataset.rating, 10);
        ratingBtns.forEach(function (b) { b.classList.toggle('fzu-rating-btn--active', parseInt(b.dataset.rating, 10) <= selectedRating); });
        openNoteState(true);
      });
    });

    widget.querySelectorAll('.fzu-type-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        widget.querySelectorAll('.fzu-type-btn').forEach(function (b) {
          b.classList.remove('fzu-type-btn--active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('fzu-type-btn--active');
        btn.setAttribute('aria-pressed', 'true');
        selectedType = btn.dataset.type;
      });
    });

    function onEscapeKey(e) {
      if (e.key === 'Escape' && widget.classList.contains('is-open')) closePanel();
    }
    function onOutsideMouseDown(e) {
      if (!widget.classList.contains('is-open')) return;
      var path = typeof e.composedPath === 'function' ? e.composedPath() : null;
      var inside = path ? path.indexOf(host) !== -1 : host.contains(e.target);
      if (!inside) closePanel();
    }
    document.addEventListener('keydown', onEscapeKey);
    document.addEventListener('mousedown', onOutsideMouseDown);

    /* ── In-widget changelog (best-effort, minimal) ─────────────── */
    // Each project has its own changelog, so the unread marker is kept per
    // project: two embeds of one workspace do not clear each other's badge.
    var lastSeenScope = config.portalSlug || config.projectId || 'default';
    var LAST_SEEN_KEY = 'fzu_last_seen_changelog_' + lastSeenScope +
      (config.projectId && config.projectId !== lastSeenScope ? '_' + config.projectId : '');

    function getLastSeenChangelog() {
      try { return parseInt(window.localStorage.getItem(LAST_SEEN_KEY), 10) || 0; }
      catch (e) { return 0; }
    }
    function setLastSeenChangelog(ts) {
      try { window.localStorage.setItem(LAST_SEEN_KEY, String(ts)); }
      catch (e) { /* storage disabled or private mode */ }
    }
    function showChangelogBadge() {
      if (triggerBadge)   triggerBadge.hidden = false;
      if (changelogBadge) changelogBadge.hidden = false;
    }
    function markChangelogSeen() {
      setLastSeenChangelog(Date.now());
      if (triggerBadge)   triggerBadge.hidden = true;
      if (changelogBadge) changelogBadge.hidden = true;
    }
    function formatChangelogDate(iso) {
      var t = iso ? Date.parse(iso) : NaN;
      if (isNaN(t)) return '';
      try { return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
      catch (e) { return ''; }
    }
    function renderChangelogList(entries) {
      if (!changelogListEl || !entries.length) return;
      if (changelogEmptyEl && changelogEmptyEl.parentNode) changelogEmptyEl.parentNode.removeChild(changelogEmptyEl);
      var frag = document.createDocumentFragment();
      entries.forEach(function (entry) {
        var item = document.createElement('div');
        item.className = 'fzu-changelog-item';

        var title = document.createElement('div');
        title.className = 'fzu-changelog-item-title';
        title.textContent = entry && entry.title ? entry.title : 'Update';
        item.appendChild(title);

        if (entry && entry.summary) {
          var summary = document.createElement('div');
          summary.className = 'fzu-changelog-item-summary';
          summary.textContent = entry.summary;
          item.appendChild(summary);
        }

        var date = document.createElement('div');
        date.className = 'fzu-changelog-item-date';
        date.textContent = formatChangelogDate(entry && entry.published_at);
        item.appendChild(date);

        frag.appendChild(item);
      });
      changelogListEl.appendChild(frag);
    }

    function loadChangelog() {
      // Only fetch when an explicit or server-supplied portal slug is known.
      if (!config.portalSlug || typeof fetch !== 'function') return;
      // Scoped to this embed's project: the server returns that project's
      // entries plus entries published to all projects.
      var changelogUrl = API_BASE + '/portal/' + encodeURIComponent(config.portalSlug) + '/changelog' +
        (config.projectId ? '?project_id=' + encodeURIComponent(config.projectId) : '');
      fetch(changelogUrl, { method: 'GET' })
        .then(function (res) {
          if (!res.ok) throw new Error('changelog fetch failed: ' + res.status);
          return res.json();
        })
        .then(function (entries) {
          if (destroyed || !Array.isArray(entries) || !entries.length) return;
          if (changelogOpenBtn) changelogOpenBtn.hidden = false;
          renderChangelogList(entries.slice(0, 5));
          var lastSeen = getLastSeenChangelog();
          var latest = entries.reduce(function (max, e) {
            var t = e && e.published_at ? Date.parse(e.published_at) : NaN;
            return isNaN(t) ? max : Math.max(max, t);
          }, 0);
          if (latest > lastSeen) showChangelogBadge();
        })
        .catch(function () { /* portal disabled or unreachable — stay silent */ });
    }
    loadChangelog();

    function destroy() {
      destroyed = true;
      if (pendingReadyHandler) {
        document.removeEventListener('DOMContentLoaded', pendingReadyHandler);
        pendingReadyHandler = null;
      }
      document.removeEventListener('keydown', trapTabKey, true);
      document.removeEventListener('keydown', onEscapeKey);
      document.removeEventListener('mousedown', onOutsideMouseDown);
      if (host && host.parentNode) host.parentNode.removeChild(host);
      if (window.Feedbackzu === api) {
        try { delete window.Feedbackzu; } catch (e) { window.Feedbackzu = undefined; }
      }
    }

    var api = {
      open:    openPanel,
      close:   closePanel,
      reset:   reset,
      destroy: destroy,
      config:  config
    };
    window.Feedbackzu = api;
  } /* end build() */

  boot();
})();
