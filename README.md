# @feedbackzu/widget

The canonical source of the embeddable Feedbackzu feedback widget.

This is the **single source of truth** for `widget.js`. Other apps in the
monorepo (`apps/website`, `apps/app`, `apps/portal`) and third-party customer
sites all load this file via the public CDN URL — they should never edit a
local copy.

## Status

`widget.js` is at **v0.5.2** in this repo (Shadow DOM isolation, styles via a
constructable stylesheet so a strict `style-src` needs no `'unsafe-inline'`,
no inline `style` attributes, `DOMContentLoaded` safety for `<head>`
`async` embeds, `Feedbackzu.destroy()`, query-string stripping by default, and
server-driven workspace branding / changelog / email requirements). Remember to
tag and push `v0.5.2` to `intellizu/feedbackzu-widget` (see
[Releases](#releases)) so jsDelivr resolves the `@v0.5.2` CDN URL below.

## Embedding

```html
<script src="https://cdn.jsdelivr.net/gh/intellizu/feedbackzu-widget@v0.5.2/widget.js"
        integrity="sha384-JX455go8iIvLzpIZRC5o1S75lO28ZB1i5KU0HvOagyZWXupb4X8KsBAxI/fdQHaK"
        crossorigin="anonymous"
        data-project-id="YOUR_PROJECT_ID"
        data-position="br"
        data-theme="light"
        data-accent="#6C3AED"
        async></script>
```

| Attribute            | Default                   | Description                                                          |
| --------------------- | ------------------------- | --------------------------------------------------------------------- |
| `data-project-id`     | _(required)_              | The project ID from your Feedbackzu dashboard.                        |
| `data-position`       | `br`                      | Corner placement: `br`, `bl`, `tr`, `tl`.                              |
| `data-theme`          | `light`                   | Color scheme: `light`, `dark`, `auto` (follows OS).                    |
| `data-accent`         | `#6C3AED`                 | A strict 3- or 6-digit hex color (`#fff`, `#ffffff`) or a basic CSS color keyword. Anything else is rejected and falls back to the default — see [Accent color validation](#accent-color-validation). |
| `data-base-url`       | `https://feedbackzu.com`  | Override for the marketing site (footer link, brand image). Must be empty, a relative `/` path, or `http:`/`https:`. |
| `data-portal-slug`    | _(from workspace config)_ | Optional override for your portal's slug, used to fetch the in-widget changelog (see [In-widget changelog](#in-widget-changelog)). |
| `data-csp-nonce`      | _(none)_                  | A per-request CSP nonce applied to the widget's fallback `<style>` tag (browsers without constructable stylesheets) — see [Content Security Policy](#content-security-policy). |
| `data-include-query`  | `false`                   | By default, query strings and hash fragments are stripped from `payload.url`. Set to `"true"` to include the full `window.location.href`. |

The feedback API endpoint is `https://api.feedbackzu.com/widget/submit`. The
widget exposes a small `window.Feedbackzu` namespace with `open()`,
`close()`, `reset()`, `destroy()`, and the resolved `config`.

## Accent color validation

`data-accent` and the server-supplied `accent_color` (from the workspace's
widget config) are both validated before being spliced into the widget's
injected `<style>` block — only a strict 3- or 6-digit hex color
(`/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/`) or a small allow-list of basic CSS
color keywords is accepted. Anything else silently falls back to the built-in
default (`#6C3AED`) instead of being trusted verbatim, closing a CSS-injection
path if a workspace's stored `accent_color` is ever malformed or compromised.

## In-widget changelog

Changelogs are per project: each project (a platform or product) has its own
entries, and an entry can also be published to all projects. The widget shows
its own project's changelog only. It shows a small "unread" badge on its
trigger button when that project has published entries the visitor hasn't seen
yet (tracked via a per-project `fzu_last_seen_changelog_<slug>_<project-id>`
`localStorage` timestamp, no account needed), and reveals a bell icon in the
panel header only when entries are available, linking out to the portal's
full changelog filtered to the same project (`<portal>/changelog?project=<id>`).
It reads from the public `GET /portal/{slug}/changelog?project_id=<data-project-id>`
endpoint, which returns that project's entries plus all-projects entries, using
either `data-portal-slug` or the `portal_slug` returned by
`GET /widget/{id}/config` (skipping the request entirely if neither is present).
If the request fails for any reason (portal disabled, network error), the
widget fails open — no changelog surface, no error, no impact on the core
feedback flow.

## Accessibility

The panel is `role="dialog" aria-modal="true"` and manages focus while
open: opening the panel moves focus to its first focusable control, `Tab` /
`Shift+Tab` are trapped inside it, `Escape` closes it, and closing it
(by any method) returns focus to the trigger button.

## Content Security Policy

If your site uses a CSP, allow the widget to load its script and post
feedback:

```
script-src   'self' https://cdn.jsdelivr.net;
connect-src  'self' https://api.feedbackzu.com;
img-src      'self' https://feedbackzu.com data:;
```

No `style-src` change is needed. The widget loads its CSS as a constructable
stylesheet adopted by its Shadow Root, which CSP `style-src` does not govern,
so it works under a strict `style-src 'self'` with no `'unsafe-inline'` and no
nonce. Browsers without constructable stylesheets (Safari before 16.4) fall
back to a `<style>` tag inside the Shadow Root. To cover those under a strict
policy, set `data-csp-nonce` to your page's per-request nonce and allow it in
`style-src` (`style-src 'self' 'nonce-<value>'`); otherwise they need
`style-src 'unsafe-inline'`.

## Local development

Open `demo.html` directly in a browser — no build step needed. It loads
`widget.js` from the same directory and renders sample configurations side
by side.

The marketing site keeps a copy of `widget.js` at
`apps/website/static/widget.js` so that Hugo serves it at `/widget.js`
during dev. Sync after edits:

```sh
cd apps/website && make sync-widget
```

## Releases

The widget is published via jsDelivr from tagged versions of this repo:

```
https://cdn.jsdelivr.net/gh/intellizu/feedbackzu-widget@v<MAJOR.MINOR.PATCH>/widget.js
```

To cut a new release (the next one pending is **v0.5.2**, see
[Status](#status)):

```sh
git tag v0.5.2
git push origin v0.5.2
```

jsDelivr resolves the tag within ~minutes and serves it from a global edge
cache. Customers' embed snippets pin to a specific version, so older tags
keep working indefinitely. After tagging, update the version pin in
`apps/website/hugo.toml` (`widget_version` / `widget_cdn_url`) and this
README's [Status](#status) and [Embedding](#embedding) sections together, so
nothing in the repo points at an unpublished version.

A future migration to `cdn.feedbackzu.com` (CNAME-fronted) is planned —
that won't change the source-of-truth (this repo + tags), only the public
URL customers paste.

## npm package

An `npm publish`-ready `package.json` lives alongside `widget.js` in this
directory, versioned to match the source header. **No package has been
published to npm yet** — this is publish-readiness, not an announcement of
availability. A dedicated React/Vue wrapper component is not included; the
published package would just be the same framework-agnostic `widget.js`,
importable as a side-effect module (`import '@feedbackzu/widget'`) for
bundler-based setups that would rather not add a raw `<script>` tag.

## License

MIT — see [LICENSE](./LICENSE).
