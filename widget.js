/*!
 * Feedbackzu widget v0.1.0
 * MIT License — https://github.com/intellizu/feedbackzu-widget
 *
 * Embed: <script src="https://cdn.jsdelivr.net/gh/intellizu/feedbackzu-widget@v0.1.0/widget.js"
 *                data-project-id="YOUR_ID"
 *                data-position="br"        (br | bl | tr | tl)
 *                data-theme="light"        (light | dark | auto)
 *                data-accent="#6C3AED"     (any CSS color)
 *        ></script>
 *
 * Canonical source: intellizu/feedbackzu-widget (apps/widget/widget.js in the
 * feedbackzu monorepo). Consumers load this via the CDN URL above.
 */
(function () {
  'use strict';

  var API_ENDPOINT = 'https://api.feedbackzu.com/api/widget/submit';

  /* ── Resolve the embedding <script> tag and read config ─────── */
  var scriptTag = document.currentScript || (function () {
    var s = document.getElementsByTagName('script');
    return s[s.length - 1];
  })();

  function attr(name, fallback) {
    var v = scriptTag ? scriptTag.getAttribute(name) : null;
    // Treat empty string as an explicit override (e.g. data-base-url="" → relative URLs).
    return v === null ? fallback : v;
  }
  function oneOf(value, allowed, fallback) {
    return allowed.indexOf(value) !== -1 ? value : fallback;
  }

  var config = {
    projectId: attr('data-project-id', null),
    accent:    attr('data-accent',    '#6C3AED'),
    position:  oneOf((attr('data-position', 'br') + '').toLowerCase(), ['br','bl','tr','tl'], 'br'),
    theme:     oneOf((attr('data-theme',    'light') + '').toLowerCase(), ['light','dark','auto'], 'light'),
    baseUrl:   attr('data-base-url',  'https://feedbackzu.com')
  };

  /* Prevent double-init */
  if (document.getElementById('fzu-widget')) return;

  /* ── Color helpers ──────────────────────────────────────────── */
  function parseHex(hex) {
    var m = /^#?([a-f0-9]{6}|[a-f0-9]{3})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    var s = m[1];
    if (s.length === 3) s = s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
    var n = parseInt(s, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function toHex(r, g, b) {
    var x = function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); };
    return '#' + x(r) + x(g) + x(b);
  }
  function darken(hex, pct) {
    var c = parseHex(hex); if (!c) return hex;
    var f = 1 - pct;
    return toHex(c.r * f, c.g * f, c.b * f);
  }
  function rgba(hex, alpha) {
    var c = parseHex(hex); if (!c) return 'rgba(108,58,237,' + alpha + ')';
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }

  var accent      = config.accent;
  var accentDark  = darken(accent, 0.18);
  var accentSoft  = rgba(accent, 0.12);
  var accentGlow  = rgba(accent, 0.4);

  /* ── Position offsets and animation origin per corner ───────── */
  var POSITIONS = {
    br: { v: 'bottom:24px',    h: 'right:24px',    origin: 'bottom right', items: 'flex-end',   yShift: '8px'  },
    bl: { v: 'bottom:24px',    h: 'left:24px',     origin: 'bottom left',  items: 'flex-start', yShift: '8px'  },
    tr: { v: 'top:24px',       h: 'right:24px',    origin: 'top right',    items: 'flex-end',   yShift: '-8px' },
    tl: { v: 'top:24px',       h: 'left:24px',     origin: 'top left',     items: 'flex-start', yShift: '-8px' }
  };
  var pos = POSITIONS[config.position];

  /* ── Theme variables ────────────────────────────────────────── */
  // Each block is the inner of a CSS `:root` selector — we apply it on #fzu-widget.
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
      '--fzu-note-link:#9ca3af',
      '--fzu-success-sub:#64748b'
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
      '--fzu-success-sub:#cbd5e1'
    ].join(';')
  };

  /* ── CSS ────────────────────────────────────────────────────── */
  var css = [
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
      'display:flex;flex-direction:column;align-items:' + pos.items + ';gap:12px;',
      'width:fit-content;height:fit-content;',
    '}',
    '#fzu-widget[data-theme="dark"]{' + THEMES.dark + '}',
    '@media(prefers-color-scheme:dark){#fzu-widget[data-theme="auto"]{' + THEMES.dark + '}}',

    /* Panel */
    '#fzu-panel{display:none;width:340px;background:var(--fzu-bg);border-radius:16px;box-shadow:var(--fzu-shadow);overflow:hidden;transform-origin:' + pos.origin + ';transform:scale(.92) translateY(' + pos.yShift + ');opacity:0;pointer-events:none;transition:transform 200ms cubic-bezier(.34,1.56,.64,1),opacity 180ms ease}',
    '#fzu-widget.is-open #fzu-panel{display:block;transform:scale(1) translateY(0);opacity:1;pointer-events:all}',

    /* Trigger button */
    '#fzu-trigger{display:flex;align-items:center;justify-content:center;padding:0;background:none;border:none;cursor:pointer;transition:transform 180ms ease,filter 180ms ease;line-height:0}',
    '#fzu-trigger:hover{transform:scale(1.08);filter:drop-shadow(0 4px 10px var(--fzu-accent-glow))}',
    '#fzu-trigger:active{transform:scale(.96)}',
    '.fzu-trigger__icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}',
    '.fzu-trigger__icon img{display:block!important;width:72px!important;height:72px!important;max-width:none!important}',
    '.fzu-trigger__icon svg{display:inline!important;width:20px!important;height:20px!important;max-width:none!important;stroke:#fff}',
    '.fzu-trigger__icon--close{display:none}',
    '#fzu-widget.is-open .fzu-trigger__icon--open{display:none}',
    '#fzu-widget.is-open .fzu-trigger__icon--close{display:inline-flex}',

    /* States */
    '.fzu-state{display:flex;flex-direction:column}',
    '.fzu-state[hidden]{display:none!important}',

    /* Panel header (uses accent) */
    '.fzu-panel__header{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;background:linear-gradient(135deg,var(--fzu-accent) 0%,var(--fzu-accent-dark) 100%);border-radius:16px 16px 0 0}',
    '.fzu-panel__brand{display:flex;align-items:center;gap:10px}',
    '.fzu-panel__brand-name{font-size:18px;font-weight:700;color:#fff;letter-spacing:-.02em}',
    '.fzu-panel__close{background:var(--fzu-close-bg);border:none;cursor:pointer;padding:6px;color:#fff;border-radius:8px;display:flex;align-items:center;line-height:1;transition:background 120ms ease}',
    '.fzu-panel__close:hover{background:var(--fzu-close-bg-hover)}',
    '.fzu-panel__close svg{display:inline!important;width:16px!important;height:16px!important;max-width:none!important}',

    /* Panel body */
    '.fzu-panel__body{padding:12px 16px 0;display:flex;flex-direction:column;gap:8px}',
    '.fzu-panel__body>*{margin:0}',
    '.fzu-panel__title{font-size:16px;font-weight:700;color:var(--fzu-text);margin:0 0 4px;letter-spacing:-.02em;line-height:1.3}',

    /* Type pills */
    '.fzu-type-row{display:flex;gap:6px}',
    '.fzu-type-btn{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border:1.5px solid var(--fzu-border);border-radius:999px;background:var(--fzu-bg);font-size:12.5px;font-weight:600;color:var(--fzu-text-muted);cursor:pointer;font-family:inherit;line-height:1;transition:border-color 120ms ease,color 120ms ease,background 120ms ease}',
    '.fzu-type-btn:hover{border-color:var(--fzu-accent);color:var(--fzu-accent);background:var(--fzu-accent-soft)}',
    '.fzu-type-btn--active{border-color:var(--fzu-accent);color:var(--fzu-accent);background:var(--fzu-accent-soft)}',

    /* Inputs */
    '.fzu-textarea{width:100%;box-sizing:border-box;border:1.5px solid var(--fzu-border);border-radius:10px;padding:10px 12px;font-size:13.5px;font-family:inherit;color:var(--fzu-text);resize:none;outline:none;transition:border-color 150ms ease,box-shadow 150ms ease;line-height:1.55;background:var(--fzu-surface);display:block}',
    '.fzu-textarea::placeholder{color:var(--fzu-text-muted)}',
    '.fzu-textarea:focus{border-color:var(--fzu-accent);background:var(--fzu-surface-focus);box-shadow:0 0 0 3px var(--fzu-accent-soft)}',
    '.fzu-input{width:100%;box-sizing:border-box;border:1.5px solid var(--fzu-border);border-radius:10px;padding:9px 12px;font-size:13.5px;font-family:inherit;color:var(--fzu-text);outline:none;transition:border-color 150ms ease,box-shadow 150ms ease;background:var(--fzu-surface);display:block}',
    '.fzu-input::placeholder{color:var(--fzu-text-muted)}',
    '.fzu-input:focus{border-color:var(--fzu-accent);background:var(--fzu-surface-focus);box-shadow:0 0 0 3px var(--fzu-accent-soft)}',

    /* Submit */
    '.fzu-submit{width:100%;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px;background:linear-gradient(135deg,var(--fzu-accent),var(--fzu-accent-dark));color:#fff;border:none;border-radius:10px;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;line-height:1;transition:opacity 150ms ease,transform 150ms ease,box-shadow 150ms ease;box-shadow:0 2px 10px var(--fzu-accent-glow)}',
    '.fzu-submit:hover{opacity:.92;transform:translateY(-1px);box-shadow:0 4px 14px var(--fzu-accent-glow)}',
    '.fzu-submit:active{transform:translateY(0)}',
    '.fzu-submit:disabled{opacity:.55;cursor:not-allowed;transform:none}',

    /* Footer */
    '.fzu-panel__footer{padding:8px 16px 12px;font-size:11px;color:var(--fzu-text-muted);text-align:center;display:flex;align-items:center;justify-content:center;gap:5px}',
    '.fzu-panel__footer a{color:var(--fzu-accent);text-decoration:none;font-weight:600}',
    '.fzu-panel__footer a:hover{text-decoration:underline}',
    '.fzu-panel__footer-logo{display:inline-flex;align-items:center;gap:4px;color:var(--fzu-accent);font-weight:600}',
    '.fzu-panel__footer-icon{height:14px;width:auto;display:inline-block}',

    /* Success state */
    '.fzu-state--success{padding:32px 20px 0;align-items:center;text-align:center;min-height:260px}',
    '.fzu-success__icon{width:56px;height:56px;display:flex;align-items:center;justify-content:center;margin-bottom:16px}',
    '.fzu-success__icon img{width:40px;height:40px}',
    '.fzu-success__title{font-size:17px;font-weight:700;color:var(--fzu-text);margin:0 0 8px;letter-spacing:-.02em;line-height:1.3}',
    '.fzu-success__sub{font-size:13.5px;color:var(--fzu-success-sub);margin:0 0 20px;line-height:1.55}',
    '.fzu-success__btn{padding:9px 22px;border:1.5px solid var(--fzu-border);border-radius:999px;background:var(--fzu-bg);font-size:13px;font-weight:600;color:var(--fzu-text-muted);cursor:pointer;font-family:inherit;transition:border-color 120ms ease,color 120ms ease}',
    '.fzu-success__btn:hover{border-color:var(--fzu-accent);color:var(--fzu-accent)}',

    /* Rating row */
    '.fzu-rating-row{display:flex;justify-content:space-between;margin:4px 0}',
    '.fzu-rating-btn{width:44px;height:44px;border:none;background:none;padding:0;font-family:inherit;color:var(--fzu-star-empty);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:color 80ms ease,transform 80ms ease}',
    '.fzu-rating-btn:hover,.fzu-rating-btn--hover{color:#f59e0b;transform:scale(1.15)}',
    '.fzu-rating-btn--active{color:#f59e0b}',
    '.fzu-rating-btn svg{display:block!important;width:28px!important;height:28px!important;max-width:none!important}',

    /* Note link */
    '.fzu-rating-note-link{text-align:center;margin-bottom:4px}',
    '.fzu-note-link{background:none;border:none;font-size:12px;color:var(--fzu-note-link);cursor:pointer;font-family:inherit;padding:0;transition:color 120ms ease}',
    '.fzu-note-link:hover{color:var(--fzu-accent)}',

    /* Note header */
    '.fzu-note-header{display:flex;flex-direction:column;align-items:flex-start;gap:6px}',
    '.fzu-note-header .fzu-panel__title{margin:0}',
    '.fzu-note-score{display:flex;align-items:center;gap:2px;flex-shrink:0}',
    '.fzu-note-score svg{display:block!important;max-width:none!important}',
    '.fzu-note-actions{display:flex;gap:8px;align-items:center;margin-bottom:4px}',
    '.fzu-note-actions .fzu-submit{flex:1}',

    /* Skip */
    '.fzu-skip{padding:11px 14px;border:1.5px solid var(--fzu-border);border-radius:10px;background:var(--fzu-bg);font-size:13px;font-weight:600;font-family:inherit;color:var(--fzu-skip-text);cursor:pointer;white-space:nowrap;transition:border-color 120ms ease,color 120ms ease}',
    '.fzu-skip:hover{border-color:var(--fzu-skip-border-hover);color:var(--fzu-skip-text-hover)}',

    /* Mobile */
    '@media(max-width:400px){#fzu-widget{' + pos.v.replace('24px','16px') + ';' + pos.h.replace('24px','16px') + '}#fzu-panel{width:calc(100vw - 32px)}}'
  ].join('');

  var styleEl = document.createElement('style');
  styleEl.id = 'fzu-widget-styles';
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  /* ── HTML ───────────────────────────────────────────────────── */
  var starSvg  = '<svg viewBox="0 0 24 24" fill="currentColor" width="28" height="28"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
  var closeSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var brandIcon = '<img src="' + config.baseUrl + '/images/favicon.svg" alt="" class="fzu-panel__footer-icon" />';
  var poweredBy = 'Powered by <a href="' + config.baseUrl + '" target="_blank" rel="noopener" class="fzu-panel__footer-logo">' + brandIcon + '<span>Feedbackzu</span></a>';

  var html = [
    '<div id="fzu-widget" data-theme="' + config.theme + '" data-position="' + config.position + '" aria-label="Feedbackzu widget">',

    '<button id="fzu-trigger" aria-label="Share feedback" aria-expanded="false" aria-controls="fzu-panel">',
    '  <span class="fzu-trigger__icon fzu-trigger__icon--open">',
    '    <img src="' + config.baseUrl + '/images/favicon.svg" alt="" width="72" height="72" />',
    '  </span>',
    '  <span class="fzu-trigger__icon fzu-trigger__icon--close">',
    '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    '  </span>',
    '</button>',

    '<div id="fzu-panel" role="dialog" aria-modal="true" aria-label="Share your feedback">',

    '<div class="fzu-state fzu-state--rating" id="fzu-state-rating">',
    '  <div class="fzu-panel__header">',
    '    <div class="fzu-panel__brand"><span class="fzu-panel__brand-name">Feedbackzu</span></div>',
    '    <button class="fzu-panel__close" aria-label="Close">' + closeSvg + '</button>',
    '  </div>',
    '  <div class="fzu-panel__body">',
    '    <p class="fzu-panel__title">How are we doing?</p>',
    '    <div class="fzu-rating-row" role="group" aria-label="Rating 1 to 5">',
    '      <button class="fzu-rating-btn" data-rating="1" aria-label="1 star">' + starSvg + '</button>',
    '      <button class="fzu-rating-btn" data-rating="2" aria-label="2 stars">' + starSvg + '</button>',
    '      <button class="fzu-rating-btn" data-rating="3" aria-label="3 stars">' + starSvg + '</button>',
    '      <button class="fzu-rating-btn" data-rating="4" aria-label="4 stars">' + starSvg + '</button>',
    '      <button class="fzu-rating-btn" data-rating="5" aria-label="5 stars">' + starSvg + '</button>',
    '    </div>',
    '    <div class="fzu-rating-note-link"><button class="fzu-note-link" id="fzu-leave-note">Leave a note instead →</button></div>',
    '  </div>',
    '  <div class="fzu-panel__footer">' + poweredBy + '</div>',
    '</div>',

    '<div class="fzu-state fzu-state--note" id="fzu-state-note" hidden>',
    '  <div class="fzu-panel__header">',
    '    <div class="fzu-panel__brand"><span class="fzu-panel__brand-name">Feedbackzu</span></div>',
    '    <button class="fzu-panel__close" aria-label="Close">' + closeSvg + '</button>',
    '  </div>',
    '  <div class="fzu-panel__body">',
    '    <div class="fzu-note-header">',
    '      <div class="fzu-note-score" id="fzu-note-score" aria-label="Your rating"></div>',
    '      <p class="fzu-panel__title" id="fzu-note-prompt">Want to add anything?</p>',
    '    </div>',
    '    <div class="fzu-type-row" id="fzu-type-row" role="group" aria-label="Feedback type">',
    '      <button class="fzu-type-btn" data-type="idea" aria-pressed="false">Idea</button>',
    '      <button class="fzu-type-btn" data-type="issue" aria-pressed="false">Issue</button>',
    '      <button class="fzu-type-btn" data-type="other" aria-pressed="false">Other</button>',
    '    </div>',
    '    <textarea id="fzu-message" class="fzu-textarea" placeholder="Optional — tell us more…" rows="3" aria-label="Additional feedback" maxlength="500"></textarea>',
    '    <input type="email" id="fzu-email" class="fzu-input" placeholder="Your email (optional)" aria-label="Email address" />',
    '    <div class="fzu-note-actions">',
    '      <button class="fzu-submit" id="fzu-submit">Send feedback</button>',
    '      <button class="fzu-skip" id="fzu-skip">Skip</button>',
    '    </div>',
    '    <div class="fzu-rating-note-link" id="fzu-rate-instead-wrap"><button class="fzu-note-link" id="fzu-rate-instead">← Rate instead</button></div>',
    '  </div>',
    '  <div class="fzu-panel__footer">' + poweredBy + '</div>',
    '</div>',

    '<div class="fzu-state fzu-state--success" id="fzu-state-success" hidden>',
    '  <div class="fzu-success__icon"><img src="' + config.baseUrl + '/images/favicon.svg" alt="" width="40" height="40" /></div>',
    '  <h3 class="fzu-success__title">Thanks!</h3>',
    '  <p class="fzu-success__sub">Your feedback helps us improve.</p>',
    '  <button class="fzu-success__btn" id="fzu-success-back">Rate again</button>',
    '  <div class="fzu-panel__footer" style="margin-top:auto;padding-top:16px;">' + poweredBy + '</div>',
    '</div>',

    '</div>',
    '</div>'
  ].join('');

  var container = document.createElement('div');
  container.innerHTML = html;
  document.body.appendChild(container.firstChild);

  /* ── Wiring ─────────────────────────────────────────────────── */
  var widget          = document.getElementById('fzu-widget');
  var trigger         = document.getElementById('fzu-trigger');
  var stateRating     = document.getElementById('fzu-state-rating');
  var stateNote       = document.getElementById('fzu-state-note');
  var stateSuccess    = document.getElementById('fzu-state-success');
  var noteScore       = document.getElementById('fzu-note-score');
  var notePrompt      = document.getElementById('fzu-note-prompt');
  var submitBtn       = document.getElementById('fzu-submit');
  var skipBtn         = document.getElementById('fzu-skip');
  var backBtn         = document.getElementById('fzu-success-back');
  var leaveNoteBtn    = document.getElementById('fzu-leave-note');
  var rateInsteadBtn  = document.getElementById('fzu-rate-instead');
  var rateInsteadWrap = document.getElementById('fzu-rate-instead-wrap');
  var typeRow         = document.getElementById('fzu-type-row');
  var ratingBtns      = widget.querySelectorAll('.fzu-rating-btn');
  var selectedRating  = 0;
  var selectedType    = null;

  var prompts = ['', 'What went wrong?', 'What could be better?', 'Any thoughts to share?', 'What did you like?', 'What do you love?'];

  function starRecap(rating) {
    var s = '';
    for (var i = 1; i <= 5; i++) {
      s += '<svg viewBox="0 0 24 24" fill="' + (i <= rating ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.5" width="18" height="18" style="color:' + (i <= rating ? '#f59e0b' : 'var(--fzu-star-empty)') + '"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
    }
    return s;
  }

  function showState(name) {
    stateRating.hidden  = name !== 'rating';
    stateNote.hidden    = name !== 'note';
    stateSuccess.hidden = name !== 'success';
  }

  function openNoteState(withScore) {
    if (noteScore)       { noteScore.innerHTML = withScore ? starRecap(selectedRating) : ''; noteScore.style.display = withScore ? '' : 'none'; }
    if (notePrompt)      notePrompt.textContent = withScore ? (prompts[selectedRating] || 'Want to add anything?') : 'What\'s on your mind?';
    if (typeRow)         typeRow.style.display = withScore ? 'none' : '';
    if (rateInsteadWrap) rateInsteadWrap.style.display = withScore ? 'none' : '';
    if (skipBtn)         skipBtn.style.display = withScore ? '' : 'none';
    showState('note');
  }

  function reset() {
    selectedRating = 0;
    selectedType = null;
    ratingBtns.forEach(function (b) { b.classList.remove('fzu-rating-btn--active', 'fzu-rating-btn--hover'); });
    widget.querySelectorAll('.fzu-type-btn').forEach(function (b) { b.classList.remove('fzu-type-btn--active'); b.setAttribute('aria-pressed', 'false'); });
    var ta = document.getElementById('fzu-message');
    var em = document.getElementById('fzu-email');
    if (ta) ta.value = '';
    if (em) em.value = '';
    if (noteScore)       { noteScore.innerHTML = ''; noteScore.style.display = ''; }
    if (typeRow)         typeRow.style.display = '';
    if (rateInsteadWrap) rateInsteadWrap.style.display = '';
    if (skipBtn)         skipBtn.style.display = '';
    if (submitBtn)       { submitBtn.disabled = false; submitBtn.textContent = 'Send feedback'; }
    showState('rating');
  }

  function togglePanel() {
    var isOpen = widget.classList.toggle('is-open');
    trigger.setAttribute('aria-expanded', String(isOpen));
  }
  function closePanel() {
    widget.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
  }

  function submitFeedback() {
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }
    var message = ((document.getElementById('fzu-message') || {}).value || '').trim();
    var email   = ((document.getElementById('fzu-email')   || {}).value || '').trim();
    // The widget collects rating + type + free-text; the API stores a feedback
    // item (title + description). Use the message as the title (first line,
    // trimmed) and capture rating/type/page in the description so nothing is lost.
    var typeLabel = selectedType ? selectedType.charAt(0).toUpperCase() + selectedType.slice(1) : 'Feedback';
    var title = (message.split('\n')[0] || '').slice(0, 100);
    if (!title) { title = typeLabel + (selectedRating ? ' — ' + selectedRating + '/5' : ''); }
    var meta = [];
    if (selectedRating) meta.push('Rating: ' + selectedRating + '/5');
    if (selectedType)   meta.push('Type: ' + selectedType);
    meta.push('Page: ' + window.location.href);
    var payload = {
      workspace_id: config.projectId,
      title:        title,
      description:  (message ? message + '\n\n' : '') + meta.join('\n'),
      author_email: email || undefined
    };
    var done = function () { showState('success'); };
    if (!config.projectId) { setTimeout(done, 400); return; }
    try {
      fetch(API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true
      }).then(done, done);
    } catch (e) { setTimeout(done, 400); }
  }

  trigger.addEventListener('click', togglePanel);
  widget.querySelectorAll('.fzu-panel__close').forEach(function (btn) { btn.addEventListener('click', closePanel); });
  if (leaveNoteBtn)   leaveNoteBtn.addEventListener('click', function () { openNoteState(false); });
  if (rateInsteadBtn) rateInsteadBtn.addEventListener('click', reset);
  if (submitBtn)      submitBtn.addEventListener('click', submitFeedback);
  if (skipBtn)        skipBtn.addEventListener('click', submitFeedback);
  if (backBtn)        backBtn.addEventListener('click', reset);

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
      widget.querySelectorAll('.fzu-type-btn').forEach(function (b) { b.classList.remove('fzu-type-btn--active'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('fzu-type-btn--active');
      btn.setAttribute('aria-pressed', 'true');
      selectedType = btn.dataset.type;
    });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && widget.classList.contains('is-open')) closePanel();
  });
  document.addEventListener('mousedown', function (e) {
    if (widget.classList.contains('is-open') && !widget.contains(e.target)) closePanel();
  });

  /* Public-ish API on window for quick debugging */
  window.Feedbackzu = window.Feedbackzu || {
    open:  function () { widget.classList.add('is-open'); trigger.setAttribute('aria-expanded','true'); },
    close: closePanel,
    reset: reset,
    config: config
  };

})();
