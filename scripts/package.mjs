#!/usr/bin/env node
/**
 * Assemble the `@wildorder/nightshift` npm package in `.release/nightshift`.
 *
 * Usage: npm run build && node scripts/package.mjs
 *
 * The package repeats the repository's own layout, so nothing in the code has to
 * learn a second one: the CLI finds the skills, the MCP server, the local
 * instance and the Studio from its repository root (`apps/cli/src/environment.ts`),
 * and the MCP server finds its sibling binaries from `import.meta.url`. Both work
 * unchanged because the package root stands in for the repository root:
 *
 *   package.json                 name `@wildorder/nightshift`, bin `nightshift`
 *   apps/{cli,mcp,api}/dist/     the built apps (no tests, no declarations)
 *   apps/studio/dist/            the built Studio
 *   skills/                      what `nightshift init` installs
 *   node_modules/@nightshift/*   the internal packages the apps import, bundled
 *
 * The internal packages stay private: they ship inside this one package as
 * `bundleDependencies` and are never published on their own. Their third-party
 * dependencies become this package's dependencies, installed by npm as usual.
 *
 * The version is the CLI's own `VERSION`, so `nightshift --version` and the
 * registry cannot disagree.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = join(ROOT, ".release", "nightshift");

/** The apps the package runs: the CLI, and the processes it starts by path. */
const APPS = ["apps/cli", "apps/mcp", "apps/api"];
const STUDIO_DIST = "apps/studio/dist";

const fail = (message) => {
  console.error(`package: ${message}`);
  process.exit(1);
};

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const rootManifest = readJson(join(ROOT, "package.json"));

/** Every workspace package by name, so a dependency can be followed to its directory. */
const workspaces = new Map();
for (const pattern of rootManifest.workspaces) {
  const parent = join(ROOT, pattern.replace(/\/\*$/, ""));
  const dirs = pattern.endsWith("/*")
    ? readdirSync(parent).map((name) => join(parent, name))
    : [parent];
  for (const dir of dirs) {
    const manifestPath = join(dir, "package.json");
    if (existsSync(manifestPath)) workspaces.set(readJson(manifestPath).name, dir);
  }
}
const isInternal = (name) => workspaces.has(name);

/** The internal packages the apps reach, followed transitively. */
const internal = new Set();
const visit = (dir) => {
  const manifest = readJson(join(dir, "package.json"));
  for (const name of Object.keys(manifest.dependencies ?? {})) {
    if (!isInternal(name) || internal.has(name)) continue;
    internal.add(name);
    visit(workspaces.get(name));
  }
};
for (const app of APPS) visit(join(ROOT, app));

/** Built output only: no tests, no declarations, no build info. */
const shipped = (source) => {
  const path = source.split(sep).join("/");
  if (/\.test\.js(\.map)?$/.test(path)) return false;
  if (/\.d\.ts(\.map)?$/.test(path)) return false;
  if (path.endsWith(".tsbuildinfo")) return false;
  return true;
};

const copyDist = (fromDir, toDir) => {
  const dist = join(fromDir, "dist");
  if (!existsSync(dist)) fail(`${relative(ROOT, dist)} is missing; run \`npm run build\` first`);
  cpSync(dist, join(toDir, "dist"), { recursive: true, filter: shipped });
};

/** A manifest without the workspace's `source` condition, which only the tests read. */
const publishedExports = (exports) => {
  if (exports === undefined) return undefined;
  return Object.fromEntries(
    Object.entries(exports).map(([key, value]) => {
      if (typeof value !== "object" || value === null) return [key, value];
      const { source: _source, types: _types, ...rest } = value;
      return [key, rest];
    }),
  );
};

// The CLI's version is the package's version.
const cliModule = join(ROOT, "apps", "cli", "dist", "cli.js");
if (!existsSync(cliModule)) fail("apps/cli/dist/cli.js is missing; run `npm run build` first");
const { VERSION } = await import(pathToFileURL(cliModule).href);
if (typeof VERSION !== "string" || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(VERSION)) {
  fail(`apps/cli VERSION is not a release version: ${VERSION}`);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// Third-party dependencies of everything shipped, which must agree on one version each.
const dependencies = new Map();
const addDependencies = (dir) => {
  const manifest = readJson(join(dir, "package.json"));
  for (const [name, range] of Object.entries(manifest.dependencies ?? {})) {
    if (isInternal(name)) continue;
    const existing = dependencies.get(name);
    if (existing !== undefined && existing.range !== range) {
      fail(
        `${name} is ${existing.range} in ${existing.from} but ${range} in ${manifest.name}; align them`,
      );
    }
    dependencies.set(name, { range, from: manifest.name });
  }
};

for (const app of APPS) {
  const dir = join(ROOT, app);
  copyDist(dir, join(OUT, app));
  addDependencies(dir);
}

const studio = join(ROOT, STUDIO_DIST);
if (!existsSync(join(studio, "index.html"))) {
  fail(`${STUDIO_DIST}/index.html is missing; run \`npm run build\` first`);
}
cpSync(studio, join(OUT, STUDIO_DIST), { recursive: true });

cpSync(join(ROOT, "skills"), join(OUT, "skills"), { recursive: true });

const bundled = [...internal].sort();
for (const name of bundled) {
  const dir = workspaces.get(name);
  const manifest = readJson(join(dir, "package.json"));
  const target = join(OUT, "node_modules", ...name.split("/"));
  copyDist(dir, target);
  addDependencies(dir);
  const published = {
    name: manifest.name,
    version: VERSION,
    private: true,
    type: manifest.type,
    ...(manifest.exports === undefined ? {} : { exports: publishedExports(manifest.exports) }),
    ...(manifest.main === undefined ? {} : { main: manifest.main }),
    license: manifest.license ?? rootManifest.license,
  };
  writeFileSync(join(target, "package.json"), `${JSON.stringify(published, null, 2)}\n`);
}

for (const file of ["README.md", "LICENSE", "NOTICE"]) {
  cpSync(join(ROOT, file), join(OUT, file));
}

const cliManifest = readJson(join(ROOT, "apps", "cli", "package.json"));
const manifest = {
  name: "@wildorder/nightshift",
  version: VERSION,
  description: rootManifest.description,
  license: rootManifest.license,
  type: "module",
  bin: { nightshift: `apps/cli/${cliManifest.bin.nightshift.replace(/^\.\//, "")}` },
  // The floor only: the workspace pins one major for its own development, but a
  // customer on a newer Node should not be warned off.
  engines: { node: `>=${/\d+/.exec(rootManifest.engines.node)[0]}` },
  dependencies: {
    ...Object.fromEntries(
      [...dependencies.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([n, d]) => [n, d.range]),
    ),
    ...Object.fromEntries(bundled.map((name) => [name, VERSION])),
  },
  bundleDependencies: bundled,
  // A scoped package is private unless it says otherwise.
  publishConfig: { access: "public" },
  repository: rootManifest.repository,
  bugs: rootManifest.bugs,
  homepage: rootManifest.homepage,
  keywords: ["agents", "claude-code", "codex", "mcp", "control-plane", "verification"],
};
writeFileSync(join(OUT, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`package: nightshift@${VERSION} in ${relative(ROOT, OUT)}`);
console.log(`package: bundles ${bundled.join(", ")}`);
console.log(`package: depends on ${[...dependencies.keys()].sort().join(", ")}`);
console.log(
  `package: next, \`npm run package:smoke\`, then \`npm publish ${relative(ROOT, OUT).split(sep).join("/")}\``,
);
