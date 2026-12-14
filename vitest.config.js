import { defineConfig } from 'vitest/config'

// widget.js is a plain, dependency-free script (not a module) meant to run
// directly in a browser via a <script> tag. Tests boot it inside an isolated
// jsdom realm per-case (see test/helpers.js) rather than importing it, so the
// default Node environment is fine here — no need for vitest's global jsdom
// environment.
export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
  },
})
