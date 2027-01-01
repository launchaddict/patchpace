#!/usr/bin/env node
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../packages/agent/src/index.ts
var fs3 = __toESM(require("fs"));
var path3 = __toESM(require("path"));

// ../packages/github/src/index.ts
var fs2 = __toESM(require("fs"));
var path2 = __toESM(require("path"));

// ../packages/shared/src/lockfiles.ts
function parseLockfile(content, fileName) {
  const name = (fileName.split("/").pop() || "").toLowerCase();
  if (name === "package-lock.json" && content.trimStart().startsWith("{")) {
    try {
      const json = JSON.parse(content);
      const pkgs = [];
      if (json.packages) {
        const seen = /* @__PURE__ */ new Set();
        for (const [key, pkg] of Object.entries(json.packages)) {
          const at = key.lastIndexOf("node_modules/");
          if (at < 0 || !pkg?.version || pkg.link) continue;
          const n = pkg.name ?? key.slice(at + "node_modules/".length);
          const k = `${n}@${pkg.version}`;
          if (seen.has(k)) continue;
          seen.add(k);
          pkgs.push({ name: n, version: pkg.version, ecosystem: "npm" });
        }
      } else if (json.dependencies) {
        for (const [n, pkg] of Object.entries(json.dependencies))
          if (pkg.version) pkgs.push({ name: n, version: pkg.version, ecosystem: "npm" });
      }
      return pkgs;
    } catch {
      return [];
    }
  }
  if (name === "pnpm-lock.yaml" || content.startsWith("lockfileVersion:")) {
    const pkgs = [];
    const seen = /* @__PURE__ */ new Set();
    let inPackages = false;
    for (const line of content.split("\n")) {
      if (/^packages:\s*$/.test(line)) {
        inPackages = true;
        continue;
      }
      if (inPackages && /^(?:snapshots|importers|settings|packageExtensionsChecksum):\s*$/.test(line)) {
        inPackages = false;
        continue;
      }
      if (!inPackages) continue;
      const keyMatch = line.match(/^\s{2}(?:'([^']+)'|"([^"]+)"|([^:]+)):\s*$/);
      const key = keyMatch?.[1] ?? keyMatch?.[2] ?? keyMatch?.[3];
      if (!key) continue;
      const atVersion = key.match(/^(.*?)@(\d+\.\d+\.\d+(?:[-+][^()]*)?)(?:_[^()]*)?(?:\([^)]*\))?$/);
      const slashVersion = key.match(/^\/?(.*)\/(\d+\.\d+\.\d+(?:[-+][^()]*)?)(?:_.+)?$/);
      const match = atVersion ?? slashVersion;
      if (!match) continue;
      const packageName = match[1].replace(/^\/+/, "");
      const version = match[2];
      const dedupeKey = `${packageName}@${version}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        pkgs.push({ name: packageName, version, ecosystem: "npm" });
      }
    }
    return pkgs;
  }
  if ((name === "yarn.lock" || content.includes("__metadata:")) && /^__metadata:/m.test(content)) {
    const pkgs = [];
    const seen = /* @__PURE__ */ new Set();
    for (const m of content.matchAll(/^\s+resolution:\s+"?((?:@[^@\s"'/]+\/)?[^@\s"']+)@npm:([^"'\s]+)"?\s*$/gm)) {
      const key = `${m[1]}@${m[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pkgs.push({ name: m[1], version: m[2], ecosystem: "npm" });
    }
    return pkgs;
  }
  if (name === "yarn.lock" || content.startsWith("# yarn lockfile")) {
    const pkgs = [];
    let cur = "";
    for (const line of content.split("\n")) {
      const header = line.match(/^"?(@?[^@\s"]+)@[^:]+["']?:\s*$/);
      if (header && !line.startsWith(" ") && !line.startsWith("#")) cur = header[1];
      const ver = line.match(/^\s+version[:\s]+"?([0-9][^"'\s]*)"?/);
      if (ver && cur) {
        pkgs.push({ name: cur, version: ver[1], ecosystem: "npm" });
        cur = "";
      }
    }
    return pkgs;
  }
  if (name === "requirements.txt" || name.includes("requirements")) {
    const pkgs = [];
    for (const line of content.split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#") || t.startsWith("-") || t.startsWith("git+")) continue;
      const m = t.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?:===?|>=|~=)\s*v?([0-9][^\s,;#\\]*)/);
      if (m) pkgs.push({ name: m[1], version: m[2], ecosystem: "PyPI" });
    }
    return pkgs;
  }
  if (name === "cargo.lock" || name === "poetry.lock" || name === "uv.lock" || content.includes("[[package]]")) {
    const python = name === "poetry.lock" || name === "uv.lock" || name !== "cargo.lock" && /^(?:python-versions|requires-python)\s*=/m.test(content);
    const pkgs = [];
    for (const block of content.split("[[package]]").slice(1)) {
      const n = block.match(/^name\s*=\s*"([^"]+)"/m);
      const v = block.match(/^version\s*=\s*"([^"]+)"/m);
      if (python && /^source\s*=\s*\{\s*(?:virtual|editable|directory)\s*=/m.test(block)) continue;
      if (n && v) pkgs.push({ name: n[1], version: v[1], ecosystem: python ? "PyPI" : "crates.io" });
    }
    return pkgs;
  }
  if (name === "go.mod") {
    const pkgs = [];
    let inRequire = false;
    for (const raw of content.split("\n")) {
      const line = raw.replace(/\/\/.*$/, "").trim();
      if (/^require\s*\($/.test(line)) {
        inRequire = true;
        continue;
      }
      if (inRequire && line === ")") {
        inRequire = false;
        continue;
      }
      const m = inRequire ? line.match(/^(\S+)\s+v(\S+)$/) : line.match(/^require\s+(\S+)\s+v(\S+)$/);
      if (m) pkgs.push({ name: m[1], version: m[2], ecosystem: "Go" });
    }
    return pkgs;
  }
  if (name === "go.sum") {
    const pkgs = [];
    const seen = /* @__PURE__ */ new Set();
    for (const line of content.split("\n")) {
      const m = line.match(/^(\S+)\s+v([^\s/h]+)/);
      if (m) {
        const key = `${m[1]}@${m[2]}`;
        if (!seen.has(key)) {
          seen.add(key);
          pkgs.push({ name: m[1], version: m[2], ecosystem: "Go" });
        }
      }
    }
    return pkgs;
  }
  if (name === "gemfile.lock") {
    const pkgs = [];
    let inSpecs = false;
    for (const line of content.split("\n")) {
      if (line.trim() === "specs:") {
        inSpecs = true;
        continue;
      }
      if (inSpecs && !line.startsWith(" ") && line.trim()) inSpecs = false;
      if (inSpecs) {
        const m = line.match(/^\s{4}([a-zA-Z0-9_-]+)\s+\(([^)]+)\)$/);
        if (m) pkgs.push({ name: m[1], version: m[2], ecosystem: "RubyGems" });
      }
    }
    return pkgs;
  }
  if (name === "composer.lock") {
    try {
      const json = JSON.parse(content);
      const pkgs = [];
      for (const pkg of [...json.packages || [], ...json["packages-dev"] || []]) {
        if (pkg.name && pkg.version)
          pkgs.push({ name: pkg.name, version: pkg.version.replace(/^v/, ""), ecosystem: "Packagist" });
      }
      return pkgs;
    } catch {
      return [];
    }
  }
  return [];
}
function goModListsAllModules(content) {
  const m = content.match(/^go\s+(\d+)\.(\d+)/m);
  if (!m) return false;
  const major = Number(m[1]), minor = Number(m[2]);
  return major > 1 || major === 1 && minor >= 17;
}

// ../packages/shared/src/evidence.ts
var EVIDENCE_PACK_FORMAT = "patchpace-evidence-pack/v1";
function isEvidencePackFormat(format) {
  return typeof format === "string" && /^[a-z]+-evidence-pack\/v1$/.test(format);
}
var EVIDENCE_SIGNATURE_ALGORITHM = "Ed25519";
function evidenceSignaturePayload(input) {
  return [
    input.format,
    input.report_id,
    input.generated_at,
    input.algorithm,
    input.digest
  ].join("|");
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toHex(new Uint8Array(buf));
}
function toHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function fromHex(hex) {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) throw new Error("invalid hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
async function ed25519() {
  return { name: "Ed25519" };
}
async function verifyEvidenceSignature(publicKeyRawHex, payload, signatureHex) {
  const alg = await ed25519();
  let publicKey;
  try {
    publicKey = await crypto.subtle.importKey(
      "raw",
      fromHex(publicKeyRawHex),
      alg,
      false,
      ["verify"]
    );
  } catch {
    return false;
  }
  try {
    return await crypto.subtle.verify(
      alg,
      publicKey,
      fromHex(signatureHex),
      new TextEncoder().encode(payload)
    );
  } catch {
    return false;
  }
}

// ../packages/github/src/api.ts
function scannablePackages(stack) {
  return stack.all.filter((c) => c.type === "dependency").map((c) => ({ name: c.name, version: c.version, ecosystem: c.ecosystem }));
}
var SEVERITY_ORDER = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};
function atOrAbove(cves, severity) {
  const threshold = SEVERITY_ORDER[severity];
  return cves.filter((c) => (SEVERITY_ORDER[c.severity] ?? 3) <= threshold);
}
var DEFAULT_API_URL = "https://api.patchpace.com";
var MAX_PACKAGES = 1e4;
var MAX_PACKAGES_ANONYMOUS = 1e3;
var ScanError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = "ScanError";
  }
  status;
};
async function post(url, headers, body) {
  for (let attempt = 1; ; attempt++) {
    let failure;
    try {
      const response = await fetch(url, { method: "POST", headers, body });
      if (response.ok) return await response.json();
      const text = (await response.text().catch(() => "")).slice(0, 500);
      let detail = text;
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed.error === "string") detail = parsed.error;
      } catch {
        if (/^\s*</.test(text)) detail = "an HTML page instead of JSON (a proxy or firewall answered)";
      }
      failure = new ScanError(response.status, `Patch Pace API returned ${response.status}: ${detail}`);
    } catch (err) {
      const cause = err.cause?.code;
      failure = new ScanError(0, `Could not reach ${new URL(url).origin}${cause ? ` (${cause})` : ""}`);
    }
    if (attempt >= 3 || failure.status !== 0 && failure.status < 500) throw failure;
    await new Promise((resolve2) => setTimeout(resolve2, attempt * 2e3));
  }
}
async function submitScan(stack, opts) {
  const url = `${(opts.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, "")}/v1/scan`;
  const packages = scannablePackages(stack);
  const headers = { "Content-Type": "application/json", "User-Agent": "patchpace-scanner" };
  if (opts.apiKey) {
    if (packages.length > MAX_PACKAGES) throw new ScanError(413, `${packages.length} packages found; the limit is ${MAX_PACKAGES} per scan.`);
    return post(url, { ...headers, Authorization: `Bearer ${opts.apiKey}` }, JSON.stringify({
      packages,
      repo: opts.repo,
      branch: opts.branch,
      commit_sha: opts.commitSha,
      source: opts.source ?? "cli",
      ...opts.record === false ? { record: false } : {}
    }));
  }
  let merged;
  for (let i = 0; i < Math.max(packages.length, 1); i += MAX_PACKAGES_ANONYMOUS) {
    const part = await post(url, headers, JSON.stringify({ packages: packages.slice(i, i + MAX_PACKAGES_ANONYMOUS), source: opts.source ?? "cli" }));
    merged = merged ? { ...merged, cves: [...merged.cves, ...part.cves] } : part;
  }
  return { ...merged, components_scanned: packages.length, cves_found: merged.cves.length };
}

// ../packages/github/src/runtime.ts
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var MAX_DEPTH = 12;
function detectRuntime(options = {}) {
  const root = options.root || process.cwd();
  const out = /* @__PURE__ */ new Map();
  const visited = /* @__PURE__ */ new Set();
  for (const nm of findDirsNamed(root, "node_modules", 4)) {
    walkNodeModules(nm, out, visited, 0);
  }
  for (const sp of findDirsNamed(root, "site-packages", 6)) {
    collectDistInfo(sp, out);
  }
  return [...out.values()];
}
function record(out, name, version, ecosystem, source) {
  if (!name || !version) return;
  const key = `${ecosystem}:${name}@${version}`;
  if (!out.has(key)) {
    out.set(key, { name, version, type: "dependency", ecosystem, source });
  }
}
function findDirsNamed(root, target, maxDepth, depth = 0) {
  if (depth > maxDepth) return [];
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(root, entry.name);
    if (entry.name === target) {
      found.push(full);
      continue;
    }
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "__pycache__") continue;
    found.push(...findDirsNamed(full, target, maxDepth, depth + 1));
  }
  return found;
}
function realpathSafe(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}
function walkNodeModules(nmDir, out, visited, depth) {
  if (depth > MAX_DEPTH) return;
  const real = realpathSafe(nmDir);
  if (!real || visited.has(real)) return;
  visited.add(real);
  let entries;
  try {
    entries = fs.readdirSync(nmDir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry === ".bin" || entry === ".cache") continue;
    const full = path.join(nmDir, entry);
    if (entry.startsWith("@") || entry === ".pnpm") {
      let subs;
      try {
        subs = fs.readdirSync(full);
      } catch {
        continue;
      }
      for (const sub of subs) {
        visitPackage(path.join(full, sub), out, visited, depth + 1);
      }
    } else {
      visitPackage(full, out, visited, depth + 1);
    }
  }
}
function visitPackage(dir, out, visited, depth) {
  if (depth > MAX_DEPTH) return;
  const pkgJson = path.join(dir, "package.json");
  try {
    if (fs.existsSync(pkgJson)) {
      const pkg = JSON.parse(fs.readFileSync(pkgJson, "utf8"));
      if (pkg.name && pkg.version) {
        record(out, pkg.name, pkg.version, "npm", "node_modules");
      }
    }
  } catch {
  }
  const nested = path.join(dir, "node_modules");
  try {
    if (fs.existsSync(nested)) {
      walkNodeModules(nested, out, visited, depth + 1);
    }
  } catch {
  }
}
function collectDistInfo(spDir, out) {
  let entries;
  try {
    entries = fs.readdirSync(spDir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const match = entry.match(/^(.+)-(\d[^-]*)\.dist-info$/);
    if (!match) continue;
    record(out, match[1].replace(/_/g, "-"), match[2], "pypi", "site-packages");
  }
}

// ../packages/github/src/index.ts
async function detectStack(options = {}) {
  const root = options.root || process.cwd();
  const includeDevDeps = options.includeDevDeps ?? false;
  const detectCI = options.detectCI ?? true;
  const result = {
    runtime: [],
    dependencies: [],
    infrastructure: [],
    ci_cd: [],
    all: []
  };
  const lock = readLockfiles(root);
  result.dependencies.push(...lock.components);
  const covered = new Set(lock.components.map((c) => c.ecosystem));
  const node = detectNodeJS(root, includeDevDeps);
  result.runtime.push(...node.runtime);
  if (!covered.has("npm")) result.dependencies.push(...node.dependencies);
  result.runtime.push(...detectPython(root));
  const go = detectGo(root);
  result.runtime.push(...go.runtime);
  if (!covered.has("Go")) result.dependencies.push(...go.dependencies);
  const dockerComponents = detectDocker(root);
  result.infrastructure.push(...dockerComponents);
  if (detectCI) {
    const ciComponents = detectGitHubActions(root);
    result.ci_cd.push(...ciComponents);
  }
  result.all = [
    ...result.runtime,
    ...result.dependencies,
    ...result.infrastructure,
    ...result.ci_cd
  ];
  return result;
}
var LOCKFILES = /* @__PURE__ */ new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "requirements.txt",
  "cargo.lock",
  "go.mod",
  "go.sum",
  "gemfile.lock",
  "composer.lock",
  "poetry.lock",
  "uv.lock"
]);
var SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", "vendor", ".git", "dist", "build", "third_party", "testdata", "fixture", "fixtures", "example", "examples"]);
var MAX_LOCKFILES = 15;
var MAX_LOCKFILE_BYTES = 5e6;
var MAX_DEPTH2 = 8;
function findLockfiles(root) {
  const found = [];
  let level = [""];
  for (let depth = 0; depth <= MAX_DEPTH2 && level.length > 0 && found.length < MAX_LOCKFILES; depth++) {
    const next = [];
    for (const dir of level) {
      let entries;
      try {
        entries = fs2.readdirSync(path2.join(root, dir), { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
        const rel = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (!SKIP_DIRS.has(e.name.toLowerCase())) next.push(rel);
        } else if (e.isFile() && LOCKFILES.has(e.name.toLowerCase())) {
          if (fs2.statSync(path2.join(root, rel)).size <= MAX_LOCKFILE_BYTES) found.push(rel);
        }
      }
    }
    level = next;
  }
  return found.slice(0, MAX_LOCKFILES);
}
function readLockfiles(root) {
  const base = (p) => p.split("/").pop().toLowerCase();
  const dirOf = (p) => p.split("/").slice(0, -1).join("/");
  const files = findLockfiles(root).sort((a, b) => Number(base(a) === "go.sum") - Number(base(b) === "go.sum"));
  const completeGoMod = /* @__PURE__ */ new Set();
  const components = [];
  const seen = /* @__PURE__ */ new Set();
  for (const file of files) {
    if (base(file) === "go.sum" && completeGoMod.has(dirOf(file))) continue;
    let content;
    try {
      content = fs2.readFileSync(path2.join(root, file), "utf-8");
    } catch {
      continue;
    }
    if (base(file) === "go.mod") {
      if (!goModListsAllModules(content)) continue;
      completeGoMod.add(dirOf(file));
    }
    for (const p of parseLockfile(content, file)) {
      const key = `${p.ecosystem}|${p.name}|${p.version}`;
      if (seen.has(key)) continue;
      seen.add(key);
      components.push({ ...p, type: "dependency", source: file });
    }
  }
  return { components };
}
function detectNodeJS(root, includeDevDeps) {
  const result = { runtime: [], dependencies: [] };
  const packageJsonPath = path2.join(root, "package.json");
  if (!fs2.existsSync(packageJsonPath)) {
    return result;
  }
  try {
    const packageJson = JSON.parse(fs2.readFileSync(packageJsonPath, "utf-8"));
    if (packageJson.engines?.node) {
      const version = extractVersion(packageJson.engines.node);
      result.runtime.push({
        name: "nodejs",
        version,
        type: "runtime",
        ecosystem: "npm",
        source: "package.json"
      });
    }
    const deps = packageJson.dependencies || {};
    for (const [name, versionSpec] of Object.entries(deps)) {
      const version = extractVersion(versionSpec);
      result.dependencies.push({
        name,
        version,
        type: "dependency",
        ecosystem: "npm",
        source: "package.json"
      });
    }
    if (includeDevDeps && packageJson.devDependencies) {
      for (const [name, versionSpec] of Object.entries(packageJson.devDependencies)) {
        const version = extractVersion(versionSpec);
        result.dependencies.push({
          name,
          version,
          type: "dependency",
          ecosystem: "npm",
          source: "package.json"
        });
      }
    }
  } catch (error) {
    console.error("Error parsing package.json:", error);
  }
  return result;
}
function detectPython(root) {
  const runtimePath = path2.join(root, "runtime.txt");
  if (!fs2.existsSync(runtimePath)) return [];
  const match = fs2.readFileSync(runtimePath, "utf-8").match(/python-(\d+\.\d+\.?\d*)/i);
  return match ? [{ name: "python", version: match[1], type: "runtime", ecosystem: "pypi", source: "runtime.txt" }] : [];
}
function detectGo(root) {
  const result = { runtime: [], dependencies: [] };
  const goModPath = path2.join(root, "go.mod");
  if (!fs2.existsSync(goModPath)) {
    return result;
  }
  try {
    const content = fs2.readFileSync(goModPath, "utf-8");
    const goVersionMatch = content.match(/^go (\d+\.\d+\.?\d*)/m);
    if (goVersionMatch) {
      result.runtime.push({
        name: "go",
        version: goVersionMatch[1],
        type: "runtime",
        ecosystem: "gomod",
        source: "go.mod"
      });
    }
    const requireMatches = content.matchAll(/require\s*\(?\s*([^)]+)\s*\)?/gs);
    for (const match of requireMatches) {
      const depSection = match[1];
      const depLines = depSection.split("\n");
      for (const line of depLines) {
        const depMatch = line.trim().match(/([\w./-]+)\s+v(\d+\.\d+\.?\d*)/);
        if (depMatch) {
          result.dependencies.push({
            name: depMatch[1],
            version: depMatch[2],
            type: "dependency",
            ecosystem: "gomod",
            source: "go.mod"
          });
        }
      }
    }
  } catch (error) {
    console.error("Error parsing go.mod:", error);
  }
  return result;
}
function detectDocker(root) {
  const result = [];
  const dockerfilePath = path2.join(root, "Dockerfile");
  if (!fs2.existsSync(dockerfilePath)) {
    return result;
  }
  try {
    const content = fs2.readFileSync(dockerfilePath, "utf-8");
    const fromMatches = content.matchAll(/FROM\s+([^:\s]+)(?::([^\s]+))?/gi);
    for (const match of fromMatches) {
      const image = match[1];
      const tag = match[2] || "latest";
      result.push({
        name: image,
        version: tag,
        type: "infrastructure",
        ecosystem: "docker",
        source: "Dockerfile"
      });
    }
  } catch (error) {
    console.error("Error parsing Dockerfile:", error);
  }
  return result;
}
function detectGitHubActions(root) {
  const result = [];
  const workflowsDir = path2.join(root, ".github", "workflows");
  if (!fs2.existsSync(workflowsDir)) {
    return result;
  }
  try {
    const files = fs2.readdirSync(workflowsDir).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
    for (const file of files) {
      const filePath = path2.join(workflowsDir, file);
      const content = fs2.readFileSync(filePath, "utf-8");
      const usesMatches = content.matchAll(/uses:\s+([^@\s]+)@([^\s]+)/g);
      for (const match of usesMatches) {
        const action = match[1];
        const version = match[2];
        if (!result.find((c) => c.name === action)) {
          result.push({
            name: action,
            version,
            type: "ci_cd",
            ecosystem: "github-actions",
            source: `.github/workflows/${file}`
          });
        }
      }
    }
  } catch (error) {
    console.error("Error parsing GitHub workflows:", error);
  }
  return result;
}
function extractVersion(versionSpec) {
  const match = versionSpec.match(/[\d.]+/);
  return match ? match[0] : versionSpec;
}

// ../packages/agent/src/index.ts
var DEFAULT_INTERVAL_MIN = 360;
var MANIFESTS = [
  "package.json",
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "requirements.txt",
  "Cargo.toml",
  "Cargo.lock",
  "go.mod",
  "go.sum",
  "Gemfile.lock",
  "composer.lock",
  "poetry.lock",
  "uv.lock"
];
function readConfigFile(root) {
  const file = path3.join(root, "patchpace.json");
  if (!fs3.existsSync(file)) return {};
  try {
    const raw = JSON.parse(fs3.readFileSync(file, "utf8"));
    return {
      apiUrl: raw.apiUrl,
      repo: raw.repo,
      branch: raw.branch,
      failOn: raw.failOn,
      includeDev: raw.includeDev,
      intervalMinutes: raw.intervalMinutes,
      runtime: raw.runtime
    };
  } catch (err) {
    console.error(`⚠️  Could not parse ${file}: ${err.message}`);
    return {};
  }
}
function detectRepo(root) {
  try {
    const gitConfig = fs3.readFileSync(path3.join(root, ".git", "config"), "utf8");
    const match = gitConfig.match(/url\s*=\s*.*[:/]([^/:]+\/[^/.]+?)(?:\.git)?\s*$/m);
    if (match) return match[1];
  } catch {
  }
  return path3.basename(path3.resolve(root));
}
function detectBranch(root) {
  try {
    const head = fs3.readFileSync(path3.join(root, ".git", "HEAD"), "utf8").trim();
    const match = head.match(/^ref: refs\/heads\/(.+)$/);
    if (match) return match[1];
  } catch {
  }
  return void 0;
}
function detectCommit(root) {
  const e = process.env;
  const fromCi = e.GITHUB_SHA || e.CI_COMMIT_SHA || e.CIRCLE_SHA1 || e.BUILDKITE_COMMIT || e.GIT_COMMIT || e.BITBUCKET_COMMIT;
  if (fromCi) return fromCi;
  try {
    const head = fs3.readFileSync(path3.join(root, ".git", "HEAD"), "utf8").trim();
    const ref = head.match(/^ref: (.+)$/)?.[1];
    const sha = ref ? fs3.readFileSync(path3.join(root, ".git", ref), "utf8").trim() : head;
    return /^[0-9a-f]{40,64}$/.test(sha) ? sha : void 0;
  } catch {
    return void 0;
  }
}
function isUnmergedChange() {
  const e = process.env;
  const set = (v) => Boolean(v) && v !== "false";
  return Boolean(e.GITHUB_HEAD_REF) || set(e.CI_MERGE_REQUEST_IID) || set(e.CIRCLE_PULL_REQUEST) || set(e.BUILDKITE_PULL_REQUEST) || set(e.CHANGE_ID) || set(e.BITBUCKET_PR_ID) || set(e.CI_DEFAULT_BRANCH) && set(e.CI_COMMIT_BRANCH) && e.CI_COMMIT_BRANCH !== e.CI_DEFAULT_BRANCH;
}
function isSeverity(v) {
  return v === "critical" || v === "high" || v === "medium" || v === "low";
}
function resolveConfig(args) {
  const root = args.get("root") || process.cwd();
  const fileCfg = readConfigFile(root);
  const failOnRaw = args.get("fail-on") ?? process.env.PATCHPACE_FAIL_ON ?? fileCfg.failOn;
  if (failOnRaw !== void 0 && !isSeverity(failOnRaw)) {
    console.error(`--fail-on must be critical, high, medium or low (got: ${failOnRaw})`);
    process.exit(2);
  }
  return {
    apiKey: args.get("api-key") || process.env.PATCHPACE_API_KEY,
    apiUrl: args.get("api-url") || process.env.PATCHPACE_API_URL || fileCfg.apiUrl || DEFAULT_API_URL,
    repo: args.get("repo") || process.env.PATCHPACE_REPO || fileCfg.repo || detectRepo(root),
    branch: args.get("branch") || process.env.PATCHPACE_BRANCH || fileCfg.branch || process.env.CI_COMMIT_REF_NAME || process.env.CIRCLE_BRANCH || process.env.BUILDKITE_BRANCH || detectBranch(root),
    commitSha: detectCommit(root),
    record: !(args.has("no-record") || isUnmergedChange()),
    root,
    failOn: failOnRaw,
    failOnMalware: !(args.has("allow-malware") || process.env.PATCHPACE_ALLOW_MALWARE === "1"),
    includeDev: args.has("include-dev") || fileCfg.includeDev === true,
    intervalMinutes: Number(args.get("interval") ?? fileCfg.intervalMinutes ?? DEFAULT_INTERVAL_MIN),
    runtime: args.has("runtime") || fileCfg.runtime === true
  };
}
async function runScan(cfg) {
  let stack;
  if (cfg.runtime) {
    const components = detectRuntime({ root: cfg.root });
    stack = { runtime: [], dependencies: components, infrastructure: [], ci_cd: [], all: components };
  } else {
    stack = await detectStack({ root: cfg.root, includeDevDeps: cfg.includeDev, detectCI: false });
  }
  if (stack.all.length === 0) {
    console.error(`No dependencies detected in ${path3.resolve(cfg.root)}${cfg.runtime ? " (runtime mode: no node_modules/site-packages found)" : ""} — nothing to scan.`);
    process.exit(2);
  }
  const scan = await submitScan(stack, {
    apiKey: cfg.apiKey,
    apiUrl: cfg.apiUrl,
    repo: cfg.repo,
    branch: cfg.branch,
    commitSha: cfg.commitSha,
    record: cfg.record,
    source: cfg.runtime ? "runtime" : "cli"
  });
  const stamp = (/* @__PURE__ */ new Date()).toISOString();
  if (scan.warning) console.warn(`[${stamp}] ⚠️  ${scan.warning.message}`);
  else if (!cfg.apiKey) console.warn(`[${stamp}] Checked, not recorded: no API key. Create one at https://patchpace.com/dashboard and set PATCHPACE_API_KEY to build your fix-time record.`);
  else if (!cfg.record) console.log(`[${stamp}] Checked, not recorded: this isn't the default branch (or --no-record was set).`);
  if (scan.cves.length === 0) {
    console.log(`[${stamp}] ✅ ${cfg.repo}: ${scan.components_scanned} components, no known CVEs (scan ${scan.scan_id})`);
  } else {
    console.log(`[${stamp}] ⚠️  ${cfg.repo}: ${scan.cves_found} CVEs in ${scan.components_scanned} components (scan ${scan.scan_id})`);
    for (const cve of scan.cves.slice(0, 10)) {
      const icon = cve.malicious ? "☠️ " : cve.severity === "critical" ? "🔴" : cve.severity === "high" ? "🟠" : "🟡";
      const epss = cve.epss != null && cve.epss >= 0.01 ? ` [EPSS ${Math.round(cve.epss * 100)}%]` : "";
      const tag = cve.malicious ? " [MALWARE — remove it and rotate credentials]" : "";
      console.log(`  ${icon} ${cve.cve_id} (${cve.severity.toUpperCase()}, CVSS ${cve.cvss_score})${cve.cisa_kev ? " [CISA KEV]" : ""}${epss}${tag} — ${cve.component}@${cve.installed_version}`);
    }
    if (scan.cves.length > 10) console.log(`  … and ${scan.cves.length - 10} more`);
  }
  return scan;
}
async function cmdScan(cfg) {
  const scan = await runScan(cfg);
  const malware = scan.cves.filter((c) => c.malicious);
  if (cfg.failOnMalware && malware.length > 0) {
    console.error(`❌ ${malware.length} known-malicious package${malware.length > 1 ? "s" : ""} — failing. Remove ${malware.length > 1 ? "them" : "it"} and rotate credentials (override: --allow-malware).`);
    process.exit(1);
  }
  if (cfg.failOn) {
    const failing = atOrAbove(scan.cves, cfg.failOn);
    if (failing.length > 0) {
      console.error(`❌ ${failing.length} CVE${failing.length > 1 ? "s" : ""} at or above "${cfg.failOn}" — failing.`);
      process.exit(1);
    }
  }
}
async function cmdWatch(cfg) {
  if (!cfg.apiKey) {
    console.error("watch needs an API key: pass --api-key or set PATCHPACE_API_KEY.");
    console.error("Create one at https://patchpace.com/dashboard");
    process.exit(2);
  }
  const intervalMs = Math.max(1, cfg.intervalMinutes) * 6e4;
  console.log(`👁  patchpace agent watching ${path3.resolve(cfg.root)}${cfg.runtime ? " (runtime mode: scanning what is installed)" : ""}`);
  console.log(`   repo: ${cfg.repo} · every ${cfg.intervalMinutes}m · rescan on ${cfg.runtime ? "install/manifest" : "manifest"} change`);
  let scanning = false;
  const scanSafely = async (reason) => {
    if (scanning) return;
    scanning = true;
    try {
      console.log(`— scan (${reason})`);
      await runScan(cfg);
    } catch (err) {
      console.error(`scan failed: ${err.message} — will retry on next trigger`);
    } finally {
      scanning = false;
    }
  };
  await scanSafely("startup");
  const timer = setInterval(() => {
    void scanSafely("interval");
  }, intervalMs);
  let debounce;
  const watchers = [];
  const trigger = (reason) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      void scanSafely(reason);
    }, 2e3);
  };
  for (const name of MANIFESTS) {
    const file = path3.join(cfg.root, name);
    if (!fs3.existsSync(file)) continue;
    try {
      watchers.push(fs3.watch(file, () => trigger(`${name} changed`)));
    } catch {
    }
  }
  if (cfg.runtime) {
    const nm = path3.join(cfg.root, "node_modules");
    if (fs3.existsSync(nm)) {
      try {
        watchers.push(fs3.watch(nm, () => trigger("node_modules changed")));
      } catch {
      }
    }
  }
  const stop = () => {
    clearInterval(timer);
    watchers.forEach((w) => w.close());
    console.log("\nagent stopped");
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
function cmdInit(cfg) {
  const file = path3.join(cfg.root, "patchpace.json");
  if (fs3.existsSync(file)) {
    console.error(`${file} already exists — edit it directly.`);
    process.exit(2);
  }
  const config = {
    repo: cfg.repo,
    failOn: cfg.failOn ?? "critical",
    includeDev: cfg.includeDev,
    intervalMinutes: cfg.intervalMinutes
  };
  fs3.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
  console.log(`✅ Wrote ${file}`);
  console.log(`
Next steps:
  1. Put your API key in the environment (never in the file):
       export PATCHPACE_API_KEY=cv_...          # from patchpace.com/dashboard
  2. Scan once:                patchpace scan
  3. Or keep it running:       patchpace watch
  4. In CI, add a step:        npx github:launchaddict/patchpace scan
`);
}
async function resolvePublicKey(pack, keyFlag) {
  const fromFlag = keyFlag || process.env.PATCHPACE_PUBLIC_KEY;
  if (fromFlag) return fromFlag.trim();
  const url = pack.signature?.public_key_url;
  if (!url) {
    throw new Error("no public key available — pass --key <hex> or set PATCHPACE_PUBLIC_KEY");
  }
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`could not fetch the signing key from ${url} (HTTP ${res.status}) — verify offline with --key <hex>`);
  }
  const body = await res.json();
  if (!body.public_key) throw new Error(`signing key response from ${url} had no public_key field`);
  return body.public_key;
}
async function cmdVerify(packPath, keyFlag) {
  let raw;
  try {
    raw = fs3.readFileSync(path3.resolve(packPath), "utf8");
  } catch (err) {
    console.error(`Cannot read ${packPath}: ${err.message}`);
    process.exit(2);
  }
  let pack;
  try {
    pack = JSON.parse(raw);
  } catch (err) {
    console.error(`❌ INVALID — not a JSON file (${err.message})`);
    process.exit(1);
  }
  if (!isEvidencePackFormat(pack.format)) {
    console.error(`❌ INVALID — expected format "${EVIDENCE_PACK_FORMAT}", got "${pack.format ?? "none"}". This is not a Patch Pace evidence pack.`);
    process.exit(1);
  }
  console.log(`Evidence pack ${pack.report_id ?? "(no report id)"} generated ${pack.generated_at ?? "(unknown)"}`);
  const claimedDigest = pack.integrity?.digest;
  if (!pack.evidence || typeof claimedDigest !== "string") {
    console.error("❌ INVALID — pack has no `evidence` payload or `integrity.digest`; nothing to verify.");
    process.exit(1);
  }
  const recomputed = await sha256Hex(JSON.stringify(pack.evidence));
  if (recomputed !== claimedDigest.toLowerCase()) {
    console.error("❌ TAMPERED — recomputed digest does not match the sealed one.");
    console.error(`   claimed:    ${claimedDigest}`);
    console.error(`   recomputed: ${recomputed}`);
    console.error("The `evidence` field changed after this pack was issued. Do not trust it.");
    process.exit(1);
  }
  console.log(`✅ Digest matches (SHA-256 ${recomputed.slice(0, 16)}…) over the evidence payload.`);
  if (!pack.signature || !pack.signature.value) {
    console.log("ℹ️  Pack is unsigned (digest-only). It proves integrity of the file you hold, not issuer authenticity.");
    console.log("✅ VALID (digest-only)");
    return;
  }
  if (pack.signature.algorithm !== EVIDENCE_SIGNATURE_ALGORITHM) {
    console.error(`❌ INVALID — unsupported signature algorithm "${pack.signature.algorithm}".`);
    process.exit(1);
  }
  let publicKey;
  try {
    publicKey = await resolvePublicKey(pack, keyFlag);
  } catch (err) {
    console.error(`⚠️  ${err.message}`);
    process.exit(2);
  }
  const payload = evidenceSignaturePayload({
    format: pack.format,
    report_id: pack.report_id ?? "",
    generated_at: pack.generated_at ?? "",
    algorithm: pack.integrity?.algorithm ?? "",
    digest: claimedDigest.toLowerCase()
  });
  const signedOk = await verifyEvidenceSignature(publicKey, payload, pack.signature.value);
  if (!signedOk) {
    console.error("❌ TAMPERED — Ed25519 signature does not verify against the Patch Pace public key.");
    console.error("Either the pack was altered after signing or it was not issued by this deployment.");
    process.exit(1);
  }
  console.log(`✅ Signature verifies (Ed25519, key ${publicKey.slice(0, 16)}…).`);
  console.log("✅ VALID — sealed by patchpace.com and unmodified since issuance.");
  if (pack.integrity?.verification_url) {
    console.log(`   Cross-check online: ${pack.integrity.verification_url}`);
  }
}
function showHelp() {
  console.log(`
patchpace — the Patch Pace agent. Install once; every scan lands in your audit trail.

Usage:
  patchpace scan   [options]   Scan and report once (exit 1 with --fail-on)
  patchpace watch  [options]   Scan on an interval + when a manifest changes
  patchpace init   [options]   Write patchpace.json for the project
  patchpace verify <pack>      Verify an evidence pack: digest + Ed25519 signature

Verify options:
  --key <hex>            Ed25519 public key (or PATCHPACE_PUBLIC_KEY env).
                         Omitted: fetched from the pack's public_key_url.

Options:
  --root <path>        Project directory (default: cwd)
  --api-key <key>      API key (or PATCHPACE_API_KEY env var)
  --api-url <url>      Engine URL (default: ${DEFAULT_API_URL})
  --repo <name>        Audit-trail identifier (default: git remote or dirname)
  --branch <name>      Branch (default: from .git/HEAD)
  --fail-on <sev>      scan: exit 1 at/above severity (critical|high|medium|low)
  --allow-malware      scan: don't exit 1 on known-malicious packages (default: always fail)
  --runtime            Inventory what's INSTALLED (node_modules, site-packages)
                       instead of what manifests claim — catches drift and
                       transitive deps; ideal for servers and containers
  --include-dev        Include dev dependencies when there is no lockfile
                       (lockfiles are always read in full)
  --no-record          Check only; leave your audit trail alone. Automatic for
                       pull and merge requests in CI
  --interval <min>     watch: minutes between scans (default: ${DEFAULT_INTERVAL_MIN})
  --help               This help

Environment: PATCHPACE_API_KEY, PATCHPACE_API_URL, PATCHPACE_REPO, PATCHPACE_BRANCH, PATCHPACE_FAIL_ON
Config file: patchpace.json in --root (created by \`patchpace init\`)

Examples:
  npx github:launchaddict/patchpace scan --fail-on critical   # any CI
  patchpace watch --interval 60                      # build box / server
  patchpace watch --runtime                          # what's DEPLOYED, not what's declared
  patchpace verify evidence.json                     # prove a pack is intact + authentic
  docker run -e PATCHPACE_API_KEY -v $PWD:/app -w /app node:24 \\
    npx --yes github:launchaddict/patchpace watch --runtime
`);
}
function parseArgs(argv) {
  const [command = "help", ...rest] = argv;
  const args = /* @__PURE__ */ new Map();
  const positionals = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (key === "include-dev" || key === "runtime" || key === "allow-malware" || key === "no-record" || key === "help") {
      args.set(key, "true");
    } else {
      args.set(key, rest[++i]);
    }
  }
  return { command, args, positionals };
}
async function main() {
  const { command, args, positionals } = parseArgs(process.argv.slice(2));
  if (command === "help" || command === "--help" || args.has("help")) {
    showHelp();
    return;
  }
  const cfg = resolveConfig(args);
  try {
    switch (command) {
      case "scan":
        await cmdScan(cfg);
        break;
      case "watch":
        await cmdWatch(cfg);
        break;
      case "init":
        cmdInit(cfg);
        break;
      case "verify": {
        const packPath = positionals[0];
        if (!packPath) {
          console.error("Usage: patchpace verify <pack.json> [--key <public key hex>]");
          process.exit(2);
        }
        await cmdVerify(packPath, args.get("key"));
        break;
      }
      default:
        console.error(`Unknown command: ${command}`);
        showHelp();
        process.exit(2);
    }
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }
}
void main();
