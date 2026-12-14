#!/usr/bin/env node
/**
 * Prove the `@wildorder/nightshift` npm package works the way a customer gets it.
 *
 * Usage: npm run package:smoke   (builds and assembles the package first)
 *
 * Packs `.release/nightshift` with `npm pack`, installs the tarball globally into
 * a throwaway prefix, and drives the installed `nightshift` from outside any
 * repository checkout, with its config, state and home directories all in a
 * temporary directory so nothing on this machine is touched:
 *
 * 1. `nightshift --version` prints the package's version;
 * 2. `nightshift local --no-open` starts the control plane and serves the Studio;
 * 3. `nightshift init --yes --clients cursor` in a fresh git repository creates
 *    the project, writes its config, installs the skills and registers the MCP
 *    server (Cursor because it is registered by writing a file, not by running
 *    another vendor's CLI);
 * 4. the MCP server it registered starts from the installed package and answers
 *    an MCP `initialize`.
 */
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PACKAGE_DIR = join(ROOT, ".release", "nightshift");
const WINDOWS = process.platform === "win32";

const fail = (message) => {
  throw new Error(message);
};
const step = (message) => console.log(`package:smoke: ${message}`);

/** `npm` through a shell on Windows, where it is a `.cmd` shim. */
const npm = (args, cwd) =>
  execFileSync(WINDOWS ? "npm.cmd" : "npm", args, {
    cwd,
    encoding: "utf8",
    shell: WINDOWS,
    stdio: ["ignore", "pipe", "pipe"],
  });

const work = mkdtempSync(join(tmpdir(), "nightshift-package-"));
const children = [];

/** Pack the package and install the tarball into a throwaway global prefix. */
const install = () => {
  if (!existsSync(join(PACKAGE_DIR, "package.json"))) {
    fail("no package in .release/nightshift; run `node scripts/package.mjs` first");
  }
  const { version } = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8"));

  npm(["pack", "--pack-destination", work], PACKAGE_DIR);
  const tarball = readdirSync(work).find((name) => name.endsWith(".tgz"));
  if (tarball === undefined) fail("npm pack wrote no tarball");
  step(`packed ${tarball}`);

  const prefix = join(work, "prefix");
  npm(["install", "--global", "--prefix", prefix, join(work, tarball)], work);
  const bin = WINDOWS ? join(prefix, "nightshift.cmd") : join(prefix, "bin", "nightshift");
  if (!existsSync(bin)) fail(`the install put no nightshift at ${bin}`);
  step(`installed into ${prefix}`);
  return { version, prefix, bin };
};

const main = async () => {
  const { version, prefix, bin } = install();
  const home = join(work, "home");
  mkdirSync(home);
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    NIGHTSHIFT_CONFIG_DIR: join(work, "config"),
    NIGHTSHIFT_STATE_DIR: join(work, "state"),
  };
  for (const key of [
    "NIGHTSHIFT_API_ENDPOINT",
    "NIGHTSHIFT_API_TOKEN",
    "NIGHTSHIFT_API_TOKEN_FILE",
  ]) {
    delete env[key];
  }
  const run = (args, cwd) =>
    execFileSync(bin, args, { cwd, env, encoding: "utf8", shell: WINDOWS, stdio: "pipe" });

  // 1. The version.
  const printed = run(["--version"], work).trim();
  if (printed !== version) fail(`nightshift --version printed ${printed}, expected ${version}`);
  step(`--version is ${printed}`);

  await startLocal(bin, env);
  await initRepository(run, home);
  await checkMcp(home, prefix, env);
  step(`@wildorder/nightshift@${version} works from its tarball`);
};

/** 2. The local control plane, and the Studio it serves. */
const startLocal = async (bin, env) => {
  const local = spawn(bin, ["local", "--no-open", "--port", "0"], {
    cwd: work,
    env,
    shell: WINDOWS,
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(local);
  let output = "";
  const studioUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`local did not start:\n${output}`)), 60_000);
    const read = (chunk) => {
      output += chunk;
      const match = /^Studio\s+(\S+)/m.exec(output);
      if (match !== null) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    };
    local.stdout.setEncoding("utf8").on("data", read);
    local.stderr.setEncoding("utf8").on("data", read);
    local.on("exit", (code) => reject(new Error(`local exited ${code}:\n${output}`)));
  });
  const page = await fetch(studioUrl);
  const html = await page.text();
  if (!page.ok || !html.includes("<div id=")) {
    fail(`the Studio at ${studioUrl} answered ${page.status}`);
  }
  step(`local is up; the Studio answers at ${studioUrl}`);
};

/** 3. init in a fresh repository. */
const initRepository = (run, home) => {
  const repo = join(work, "repo");
  mkdirSync(repo);
  execFileSync("git", ["init", "--quiet"], { cwd: repo });
  // A project with a test script, so init has a verification step to detect.
  writeFileSync(
    join(repo, "package.json"),
    `${JSON.stringify({ name: "package-smoke", private: true, scripts: { test: "node -e 0" } })}\n`,
  );
  run(["init", "--yes", "--clients", "cursor", "--name", "package-smoke"], repo);
  if (!existsSync(join(repo, "nightshift.config.json")))
    fail("init wrote no nightshift.config.json");
  const skills = join(home, ".cursor", "skills");
  for (const skill of ["nightshift", "plan-program", "run-program"]) {
    if (!existsSync(join(skills, skill, "SKILL.md")))
      fail(`init did not install the ${skill} skill`);
  }
  const mcp = JSON.parse(readFileSync(join(home, ".cursor", "mcp.json"), "utf8"));
  const server = mcp.mcpServers?.nightshift;
  if (server === undefined) fail("init registered no nightshift MCP server");
  step("init wrote the config, installed the skills and registered the MCP server");
};

/** 4. The MCP server init registered starts from the installed package and answers. */
const checkMcp = async (home, prefix, env) => {
  const server = JSON.parse(readFileSync(join(home, ".cursor", "mcp.json"), "utf8")).mcpServers
    .nightshift;
  const serverPath = server.args?.find((arg) => arg.endsWith(".js"));
  if (serverPath === undefined || !serverPath.startsWith(prefix)) {
    fail(`the MCP server is not the installed one: ${JSON.stringify(server)}`);
  }
  const reply = await initialize(server.command, server.args, { ...env, ...(server.env ?? {}) });
  if (reply.result?.serverInfo === undefined)
    fail(`MCP initialize answered ${JSON.stringify(reply)}`);
  step(`the MCP server answers initialize as ${reply.result.serverInfo.name}`);
};

/** One MCP `initialize` over stdio. */
const initialize = (command, args, env) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    children.push(child);
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(
      () => reject(new Error(`the MCP server did not answer:\n${stderr}`)),
      30_000,
    );
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr += chunk;
    });
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
      const line = stdout.split("\n").find((l) => l.trim().startsWith("{"));
      if (line === undefined) return;
      clearTimeout(timer);
      resolve(JSON.parse(line));
    });
    child.on("exit", (code) => reject(new Error(`the MCP server exited ${code}:\n${stderr}`)));
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "package-smoke", version: "0" },
        },
      })}\n`,
    );
  });

const stopAll = () => {
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (WINDOWS && child.pid !== undefined) {
      try {
        execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      } catch {
        // already gone
      }
    } else {
      child.kill("SIGTERM");
    }
  }
};

try {
  await main();
  stopAll();
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
} catch (error) {
  stopAll();
  console.error(`package:smoke: FAILED: ${error instanceof Error ? error.message : error}`);
  console.error(`package:smoke: left ${work} for inspection`);
  process.exit(1);
}
process.exit(0);
