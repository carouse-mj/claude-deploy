#!/usr/bin/env node

import { Command } from "commander";
import chalk from "chalk";
import fs from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Dependency detection ─────────────────────────────────────────────────────
// Maps import sources found in Claude artifacts to npm packages + versions.
// Claude's artifact runtime provides specific versions — we pin to those.
const KNOWN_DEPS = {
  // React (always included)
  react: { pkg: "react", version: "^18.2.0" },
  "react-dom": { pkg: "react-dom", version: "^18.2.0" },
  "react/jsx-runtime": { pkg: null }, // covered by react

  // Charting & data viz
  recharts: { pkg: "recharts", version: "^2.12.0" },
  d3: { pkg: "d3", version: "^7.8.5" },
  "plotly.js": { pkg: "plotly.js-dist-min", version: "^2.27.0" },
  plotly: { pkg: "plotly.js-dist-min", version: "^2.27.0" },
  "chart.js": { pkg: "chart.js", version: "^4.4.0" },

  // UI libraries
  "lucide-react": { pkg: "lucide-react", version: "^0.263.1" },
  "@/components/ui/alert": { pkg: null, shimNote: "shadcn" },
  "@/components/ui": { pkg: null, shimNote: "shadcn" },

  // Data processing
  papaparse: { pkg: "papaparse", version: "^5.4.1" },
  xlsx: { pkg: "xlsx", version: "^0.18.5" },
  mathjs: { pkg: "mathjs", version: "^12.2.0" },
  lodash: { pkg: "lodash", version: "^4.17.21" },

  // 3D / creative
  three: { pkg: "three", version: "^0.128.0" },

  // Audio
  tone: { pkg: "tone", version: "^14.7.77" },

  // Document parsing
  mammoth: { pkg: "mammoth", version: "^1.6.0" },

  // ML
  tensorflow: { pkg: "@tensorflow/tfjs", version: "^4.15.0" },
  "@tensorflow/tfjs": { pkg: "@tensorflow/tfjs", version: "^4.15.0" },
};

function detectImports(source) {
  const imports = new Set();
  // Match: import ... from "pkg" / import ... from 'pkg' / import("pkg") / require("pkg")
  const patterns = [
    /import\s+.*?\s+from\s+["']([^"'./][^"']*)["']/g,
    /import\s*\(\s*["']([^"'./][^"']*)["']\s*\)/g,
    /require\s*\(\s*["']([^"'./][^"']*)["']\s*\)/g,
  ];
  for (const pat of patterns) {
    let m;
    while ((m = pat.exec(source)) !== null) {
      // Normalize: @scope/pkg or bare pkg (strip deep paths)
      const raw = m[1];
      const normalized = raw.startsWith("@")
        ? raw.split("/").slice(0, 2).join("/")
        : raw.split("/")[0];
      imports.add(normalized);
    }
  }
  return imports;
}

function resolvePackages(importSet) {
  const deps = {
    react: "^18.2.0",
    "react-dom": "^18.2.0",
  };
  const warnings = [];

  for (const imp of importSet) {
    if (imp === "react" || imp === "react-dom") continue;

    // Check exact match first, then prefix match for scoped/deep imports
    const match =
      KNOWN_DEPS[imp] ||
      Object.entries(KNOWN_DEPS).find(
        ([k]) => imp.startsWith(k + "/") || imp === k
      )?.[1];

    if (match) {
      if (match.pkg) deps[match.pkg] = match.version;
      if (match.shimNote === "shadcn") {
        warnings.push(
          `  ⚠ shadcn/ui import detected (${imp}). You'll need to set up shadcn components manually.`
        );
      }
    } else {
      // Unknown package — add it without version pin, user can fix
      deps[imp] = "latest";
      warnings.push(
        `  ⚠ Unknown dependency "${imp}" — added as "latest". Pin the version manually.`
      );
    }
  }
  return { deps, warnings };
}

// ── Component export detection ───────────────────────────────────────────────
function detectComponentName(source) {
  // export default function Name
  let m = source.match(/export\s+default\s+function\s+(\w+)/);
  if (m) return { name: m[1], hasDefaultExport: true };

  // export default class Name
  m = source.match(/export\s+default\s+class\s+(\w+)/);
  if (m) return { name: m[1], hasDefaultExport: true };

  // const Name = ... ; export default Name
  m = source.match(/export\s+default\s+(\w+)/);
  if (m) return { name: m[1], hasDefaultExport: true };

  // No default export — look for a likely component (PascalCase function returning JSX)
  m = source.match(/(?:function|const)\s+([A-Z]\w+)\s*(?:=\s*\(|[\(\{])/);
  if (m) return { name: m[1], hasDefaultExport: false };

  return { name: "App", hasDefaultExport: false };
}

// ── Font detection ───────────────────────────────────────────────────────────
function detectGoogleFonts(source) {
  const fonts = new Set();
  const systemFonts = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "arial", "helvetica", "times new roman", "georgia", "verdana", "courier new", "tahoma", "trebuchet ms"]);
  // Match fontFamily:"'DM Sans'" and fontFamily:"'Playfair Display',serif" etc.
  // The outer quotes are " and the font names may be wrapped in inner ' quotes
  const fontFamilyPattern = /fontFamily\s*[:=]\s*"([^"]+)"/g;
  let m;
  while ((m = fontFamilyPattern.exec(source)) !== null) {
    const families = m[1].split(",").map((f) => f.trim().replace(/^['"]|['"]$/g, ""));
    for (const f of families) {
      if (!systemFonts.has(f.toLowerCase())) {
        fonts.add(f);
      }
    }
  }
  return [...fonts];
}

// ── Template generation ──────────────────────────────────────────────────────
function generateIndexHtml(title, fonts) {
  const fontImport =
    fonts.length > 0
      ? `<link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?${fonts
        .map((f) => `family=${f.replace(/\s+/g, "+")}:wght@300;400;500;600;700`)
        .join("&")}&display=swap" rel="stylesheet" />`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${fontImport}
    <title>${title}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`;
}

function generateMainJsx(componentName, hasDefaultExport) {
  const importLine = hasDefaultExport
    ? `import Component from "./App.jsx";`
    : `import { ${componentName} as Component } from "./App.jsx";`;

  return `import React from "react";
import ReactDOM from "react-dom/client";
${importLine}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Component />
  </React.StrictMode>
);
`;
}

function generateViteConfig() {
  return `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
`;
}

function generatePackageJson(name, deps) {
  return JSON.stringify(
    {
      name: name,
      version: "1.0.0",
      private: true,
      type: "module",
      scripts: {
        dev: "vite",
        build: "vite build",
        preview: "vite preview",
      },
      dependencies: deps,
      devDependencies: {
        vite: "^5.4.0",
        "@vitejs/plugin-react": "^4.3.0",
      },
    },
    null,
    2
  );
}

// ── Main scaffold command ────────────────────────────────────────────────────
const program = new Command();

program
  .name("claude-deploy")
  .description("Scaffold Claude JSX artifacts into deployable Vite + React projects")
  .version("1.0.0");

program
  .command("scaffold")
  .description("Convert a Claude JSX artifact into a Vite project")
  .argument("<jsx-file>", "Path to the Claude JSX artifact")
  .option("-o, --output <dir>", "Output directory", null)
  .option("-n, --name <name>", "Project name (used in package.json)", null)
  .option("-t, --title <title>", "Page title for index.html", null)
  .option("--install", "Run npm install after scaffolding", false)
  .option("--build", "Run npm install + build after scaffolding", false)
  .action(async (jsxFile, opts) => {
    const jsxPath = path.resolve(jsxFile);

    if (!fs.existsSync(jsxPath)) {
      console.error(chalk.red(`✗ File not found: ${jsxPath}`));
      process.exit(1);
    }

    const source = fs.readFileSync(jsxPath, "utf-8");
    const basename = path.basename(jsxFile, path.extname(jsxFile));
    const projectName = opts.name || basename;
    const outputDir = path.resolve(opts.output || projectName);
    const pageTitle = opts.title || projectName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    console.log(chalk.bold("\n🔍 Analyzing artifact...\n"));

    // 1. Detect imports
    const importSet = detectImports(source);
    const { deps, warnings } = resolvePackages(importSet);
    console.log(chalk.cyan("  Dependencies detected:"));
    for (const [pkg, ver] of Object.entries(deps)) {
      console.log(`    ${pkg}@${ver}`);
    }

    // 2. Detect component
    const { name: componentName, hasDefaultExport } = detectComponentName(source);
    console.log(chalk.cyan(`\n  Component: ${componentName} (${hasDefaultExport ? "default export" : "named export — will wrap"})`));

    // 3. Detect fonts
    const fonts = detectGoogleFonts(source);
    if (fonts.length > 0) {
      console.log(chalk.cyan(`  Google Fonts: ${fonts.join(", ")}`));
    }

    // 4. Warnings
    if (warnings.length > 0) {
      console.log(chalk.yellow("\n  Warnings:"));
      warnings.forEach((w) => console.log(chalk.yellow(w)));
    }

    // 5. Scaffold
    console.log(chalk.bold(`\n📁 Scaffolding to ${outputDir}\n`));

    fs.ensureDirSync(path.join(outputDir, "src"));

    // Copy the JSX file as App.jsx
    let appSource = source;
    // If no default export, add one
    if (!hasDefaultExport) {
      appSource += `\nexport default ${componentName};\n`;
    }
    fs.writeFileSync(path.join(outputDir, "src", "App.jsx"), appSource);
    console.log("  ✓ src/App.jsx");

    // main.jsx
    fs.writeFileSync(
      path.join(outputDir, "src", "main.jsx"),
      generateMainJsx(componentName, hasDefaultExport)
    );
    console.log("  ✓ src/main.jsx");

    // index.html
    fs.writeFileSync(
      path.join(outputDir, "index.html"),
      generateIndexHtml(pageTitle, fonts)
    );
    console.log("  ✓ index.html");

    // vite.config.js
    fs.writeFileSync(path.join(outputDir, "vite.config.js"), generateViteConfig());
    console.log("  ✓ vite.config.js");

    // package.json
    fs.writeFileSync(
      path.join(outputDir, "package.json"),
      generatePackageJson(projectName, deps)
    );
    console.log("  ✓ package.json");

    // .gitignore
    fs.writeFileSync(
      path.join(outputDir, ".gitignore"),
      "node_modules/\ndist/\n.env\n.env.*\n"
    );
    console.log("  ✓ .gitignore");

    // 6. Optional install + build
    if (opts.install || opts.build) {
      console.log(chalk.bold("\n📦 Installing dependencies...\n"));
      try {
        execSync("npm install", { cwd: outputDir, stdio: "inherit" });
      } catch (e) {
        console.error(chalk.red("✗ npm install failed"));
        process.exit(1);
      }
    }

    if (opts.build) {
      console.log(chalk.bold("\n🔨 Building...\n"));
      try {
        execSync("npx vite build", { cwd: outputDir, stdio: "inherit" });
        console.log(chalk.green(`\n✓ Build output in ${path.join(outputDir, "dist")}`));
        console.log(chalk.gray("  Deploy with: npx wrangler pages deploy dist/"));
      } catch (e) {
        console.error(chalk.red("✗ Build failed"));
        process.exit(1);
      }
    }

    // 7. Summary
    console.log(chalk.bold.green("\n✓ Scaffold complete!\n"));
    console.log(chalk.gray("  Next steps:"));
    if (!opts.install && !opts.build) {
      console.log(chalk.gray(`    cd ${projectName}`));
      console.log(chalk.gray("    npm install"));
      console.log(chalk.gray("    npm run dev          # local dev server"));
      console.log(chalk.gray("    npm run build        # production build → dist/"));
    } else if (!opts.build) {
      console.log(chalk.gray(`    cd ${projectName}`));
      console.log(chalk.gray("    npm run dev          # local dev server"));
      console.log(chalk.gray("    npm run build        # production build → dist/"));
    }
    console.log(chalk.gray("\n  Deploy to Cloudflare Pages:"));
    console.log(chalk.gray("    npx wrangler pages project create <project-name>"));
    console.log(chalk.gray("    npx wrangler pages deploy dist/"));
    console.log("");
  });

program
  .command("analyze")
  .description("Analyze a Claude JSX artifact without scaffolding")
  .argument("<jsx-file>", "Path to the Claude JSX artifact")
  .action((jsxFile) => {
    const jsxPath = path.resolve(jsxFile);
    if (!fs.existsSync(jsxPath)) {
      console.error(chalk.red(`✗ File not found: ${jsxPath}`));
      process.exit(1);
    }

    const source = fs.readFileSync(jsxPath, "utf-8");

    console.log(chalk.bold("\n🔍 Artifact Analysis\n"));

    // Stats
    const lines = source.split("\n").length;
    const sizeKb = (Buffer.byteLength(source, "utf-8") / 1024).toFixed(1);
    console.log(chalk.cyan(`  File: ${path.basename(jsxFile)}`));
    console.log(chalk.cyan(`  Size: ${sizeKb} KB (${lines} lines)`));

    // Component
    const { name, hasDefaultExport } = detectComponentName(source);
    console.log(chalk.cyan(`  Component: ${name} (${hasDefaultExport ? "default export ✓" : "no default export — will be wrapped"})`));

    // Imports
    const importSet = detectImports(source);
    const { deps, warnings } = resolvePackages(importSet);
    console.log(chalk.cyan("\n  Dependencies:"));
    for (const [pkg, ver] of Object.entries(deps)) {
      console.log(`    ${pkg}@${ver}`);
    }

    // Fonts
    const fonts = detectGoogleFonts(source);
    if (fonts.length) console.log(chalk.cyan(`\n  Google Fonts: ${fonts.join(", ")}`));

    // Checks
    console.log(chalk.cyan("\n  Compatibility checks:"));
    const hasTailwind = /className\s*=/.test(source);
    const hasInlineStyles = /style\s*=\s*\{\{/.test(source);
    const hasLocalStorage = /localStorage|sessionStorage/.test(source);
    const hasFetch = /\bfetch\s*\(/.test(source);
    const hasRouter = /useRouter|useNavigate|BrowserRouter|Link\s/.test(source);
    console.log(`    Styling: ${hasTailwind ? "Tailwind classes" : ""}${hasInlineStyles ? (hasTailwind ? " + " : "") + "Inline styles" : ""}`);
    if (hasTailwind) console.log(chalk.yellow("    ⚠ Tailwind detected — add tailwindcss to the scaffold"));
    if (hasLocalStorage) console.log(chalk.yellow("    ⚠ localStorage/sessionStorage used — may not work in all contexts"));
    if (hasFetch) console.log(chalk.yellow("    ⚠ fetch() calls detected — ensure API endpoints are accessible"));
    if (hasRouter) console.log(chalk.yellow("    ⚠ React Router detected — add react-router-dom dependency"));
    if (!hasTailwind && !hasLocalStorage && !hasFetch && !hasRouter) {
      console.log(chalk.green("    ✓ No compatibility issues detected"));
    }

    if (warnings.length) {
      console.log(chalk.yellow("\n  Warnings:"));
      warnings.forEach((w) => console.log(chalk.yellow(w)));
    }

    console.log("");
  });

program.parse();
