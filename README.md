# claude-deploy

CLI tool that converts Claude JSX artifacts into deployable Vite + React projects.

## Install

```bash
npm install -g .    # from the claude-deploy directory
# or
npx .               # run without installing
```

## Usage

### Analyze an artifact (dry run)

```bash
claude-deploy analyze my-dashboard.jsx
```

Shows detected dependencies, component name, Google Fonts, and compatibility warnings without creating any files.

### Scaffold a project

```bash
claude-deploy scaffold my-dashboard.jsx
```

Creates a build-ready Vite project in `./my-dashboard/` with all dependencies configured.

### Scaffold + build in one step

```bash
claude-deploy scaffold my-dashboard.jsx --name my-app --title "My Dashboard" --build
```

### Options

| Flag | Description |
|------|-------------|
| `-o, --output <dir>` | Output directory (default: project name) |
| `-n, --name <name>` | Project name for package.json |
| `-t, --title <title>` | HTML page title |
| `--install` | Run `npm install` after scaffolding |
| `--build` | Run `npm install` + `vite build` |

## What it does

1. **Scans imports** — detects React, d3, recharts, lucide-react, shadcn, three.js, chart.js, papaparse, and 15+ other libraries commonly used in Claude artifacts
2. **Detects the component** — finds the default export (or largest PascalCase component) and wires it as the app root
3. **Extracts Google Fonts** — scans `fontFamily` declarations and adds CDN links to `index.html`
4. **Generates a complete Vite project** — `package.json`, `vite.config.js`, `index.html`, `src/main.jsx`, `src/App.jsx`
5. **Builds static assets** — output in `dist/` ready for `wrangler pages deploy`

## Deploy to Cloudflare Pages

```bash
# One-time setup
npx wrangler pages project create my-dashboard

# Deploy
cd my-dashboard
npx wrangler pages deploy dist/

# Add Cloudflare Access policy for auth (Zero Trust dashboard)
```

## Supported Claude artifact libraries

| Library | npm package | Version |
|---------|------------|---------|
| react | react + react-dom | ^18.2.0 |
| recharts | recharts | ^2.12.0 |
| d3 | d3 | ^7.8.5 |
| lucide-react | lucide-react | ^0.263.1 |
| three | three | ^0.128.0 |
| chart.js | chart.js | ^4.4.0 |
| plotly | plotly.js-dist-min | ^2.27.0 |
| papaparse | papaparse | ^5.4.1 |
| xlsx | xlsx | ^0.18.5 |
| mathjs | mathjs | ^12.2.0 |
| lodash | lodash | ^4.17.21 |
| tone | tone | ^14.7.77 |
| mammoth | mammoth | ^1.6.0 |
| tensorflow | @tensorflow/tfjs | ^4.15.0 |

Unknown imports are added as `"latest"` with a warning.
