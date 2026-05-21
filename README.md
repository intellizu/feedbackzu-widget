# @feedbackzu/widget

The canonical source of the embeddable Feedbackzu feedback widget.

This is the **single source of truth** for `widget.js`. Other apps in the
monorepo (`apps/website`, `apps/app`, `apps/portal`) and third-party customer
sites all load this file via the public CDN URL — they should never edit a
local copy.

## Embedding

```html
<script src="https://cdn.jsdelivr.net/gh/intellizu/feedbackzu-widget@v0.1.0/widget.js"
        data-project-id="YOUR_PROJECT_ID"
        data-position="br"
        data-theme="light"
        data-accent="#6C3AED"></script>
```

| Attribute         | Default                  | Description                                                  |
| ----------------- | ------------------------ | ------------------------------------------------------------ |
| `data-project-id` | _(required)_             | The project ID from your Feedbackzu dashboard.               |
| `data-position`   | `br`                     | Corner placement: `br`, `bl`, `tr`, `tl`.                    |
| `data-theme`      | `light`                  | Color scheme: `light`, `dark`, `auto` (follows OS).          |
| `data-accent`     | `#6C3AED`                | Any 3- or 6-digit hex color. Drives buttons + header.        |
| `data-base-url`   | `https://feedbackzu.com` | Override for the marketing site (footer link, brand image).  |

The feedback API endpoint is fixed to `https://api.feedbackzu.com/v1/feedback`.
The widget exposes a small `window.Feedbackzu` namespace with
`open()`, `close()`, `reset()`, and the resolved `config`.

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

To cut a new release:

```sh
git tag v0.3.0
git push origin v0.3.0
```

jsDelivr resolves the tag within ~minutes and serves it from a global edge
cache. Customers' embed snippets pin to a specific version, so older tags
keep working indefinitely.

A future migration to `cdn.feedbackzu.com` (CNAME-fronted) is planned —
that won't change the source-of-truth (this repo + tags), only the public
URL customers paste.

## License

MIT — see [LICENSE](./LICENSE).
