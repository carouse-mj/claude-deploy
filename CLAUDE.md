# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**claude-deploy** is a CLI tool that converts Claude JSX artifacts (single-file React components) into deployable Vite + React projects targeting Cloudflare Pages. It's a single-file Node.js tool (~437 lines) with no build step, no tests, and no TypeScript.

## Running the Tool

```bash
# Install globally from source
npm install -g .

# Or run without installing
npx .

# Analyze an artifact (dry run — no files written)
claude-deploy analyze my-dashboard.jsx

# Scaffold a project
claude-deploy scaffold my-dashboard.jsx

# Scaffold + install + build in one step
claude-deploy scaffold my-dashboard.jsx --name my-app --title "My Dashboard" --build
```

There are no build, lint, or test scripts — the tool runs directly as ES modules (`"type": "module"`). Requires Node.js >= 20.

## Architecture

All logic lives in a single file: `bin/claude-deploy.mjs`. There is no src/ directory or modular structure for the tool itself.

### Processing Pipeline

1. **`detectImports(source)`** — Regex-based scanning for `import`/`require()` statements. Normalizes scoped packages. Returns a `Set` of bare import specifiers.
2. **`resolvePackages(importSet)`** — Maps detected imports against `KNOWN_DEPS` (a pinned version map of ~15 libraries common in Claude artifacts). Unknown imports get `"latest"` with a warning. React is always included.
3. **`detectComponentName(source)`** — Finds the default export (function, class, or variable) or falls back to the first PascalCase function. Returns `{ name, hasDefaultExport }`.
4. **`detectGoogleFonts(source)`** — Scans `fontFamily` declarations, filters out system fonts, returns font names for CDN links.
5. **Template generators** (`generateIndexHtml`, `generateMainJsx`, `generateViteConfig`, `generatePackageJson`) — Produce the scaffolded project files.

### CLI Commands (Commander.js)

- **`scaffold <jsx-file>`** — Full pipeline: analyze → generate files → optionally `npm install` + `vite build`
- **`analyze <jsx-file>`** — Dry-run analysis: shows deps, component name, fonts, and compatibility warnings (Tailwind, localStorage, fetch, React Router)

### Key Design Decisions

- `KNOWN_DEPS` at the top of the file is the central registry mapping Claude artifact libraries to npm packages with pinned versions. When adding support for new libraries, add entries here.
- Components without a default export get one appended (`export default ComponentName;`).
- shadcn/ui imports are detected but flagged as warnings — they require manual setup.
- Generated projects use Vite 5 + `@vitejs/plugin-react` and output to `dist/` for Cloudflare Pages deployment.

## Dependencies

Only three runtime deps (no dev dependencies):
- `commander` — CLI argument parsing
- `chalk` — Terminal output styling
- `fs-extra` — File system utilities (ensureDir, etc.)
