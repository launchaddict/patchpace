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

// ../packages/github/src/index.ts
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));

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
var DEFAULT_API_URL = "https://cvescan-api.launchaddict.workers.dev";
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
    await new Promise((resolve) => setTimeout(resolve, attempt * 2e3));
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
var MAX_DEPTH = 8;
function findLockfiles(root) {
  const found = [];
  let level = [""];
  for (let depth = 0; depth <= MAX_DEPTH && level.length > 0 && found.length < MAX_LOCKFILES; depth++) {
    const next = [];
    for (const dir of level) {
      let entries;
      try {
        entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
        const rel = dir ? `${dir}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (!SKIP_DIRS.has(e.name.toLowerCase())) next.push(rel);
        } else if (e.isFile() && LOCKFILES.has(e.name.toLowerCase())) {
          if (fs.statSync(path.join(root, rel)).size <= MAX_LOCKFILE_BYTES) found.push(rel);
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
      content = fs.readFileSync(path.join(root, file), "utf-8");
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
  const packageJsonPath = path.join(root, "package.json");
  if (!fs.existsSync(packageJsonPath)) {
    return result;
  }
  try {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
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
  } catch (error2) {
    console.error("Error parsing package.json:", error2);
  }
  return result;
}
function detectPython(root) {
  const runtimePath = path.join(root, "runtime.txt");
  if (!fs.existsSync(runtimePath)) return [];
  const match = fs.readFileSync(runtimePath, "utf-8").match(/python-(\d+\.\d+\.?\d*)/i);
  return match ? [{ name: "python", version: match[1], type: "runtime", ecosystem: "pypi", source: "runtime.txt" }] : [];
}
function detectGo(root) {
  const result = { runtime: [], dependencies: [] };
  const goModPath = path.join(root, "go.mod");
  if (!fs.existsSync(goModPath)) {
    return result;
  }
  try {
    const content = fs.readFileSync(goModPath, "utf-8");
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
  } catch (error2) {
    console.error("Error parsing go.mod:", error2);
  }
  return result;
}
function detectDocker(root) {
  const result = [];
  const dockerfilePath = path.join(root, "Dockerfile");
  if (!fs.existsSync(dockerfilePath)) {
    return result;
  }
  try {
    const content = fs.readFileSync(dockerfilePath, "utf-8");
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
  } catch (error2) {
    console.error("Error parsing Dockerfile:", error2);
  }
  return result;
}
function detectGitHubActions(root) {
  const result = [];
  const workflowsDir = path.join(root, ".github", "workflows");
  if (!fs.existsSync(workflowsDir)) {
    return result;
  }
  try {
    const files = fs.readdirSync(workflowsDir).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
    for (const file of files) {
      const filePath = path.join(workflowsDir, file);
      const content = fs.readFileSync(filePath, "utf-8");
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
  } catch (error2) {
    console.error("Error parsing GitHub workflows:", error2);
  }
  return result;
}
function extractVersion(versionSpec) {
  const match = versionSpec.match(/[\d.]+/);
  return match ? match[0] : versionSpec;
}

// src/runner.ts
var fs2 = __toESM(require("node:fs"));
var import_node_crypto = require("node:crypto");
function getInput(name) {
  return (process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}
function getBoolean(name, fallback) {
  const raw = getInput(name).toLowerCase();
  if (raw === "") return fallback;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new Error(`Input "${name}" must be true or false (got: ${raw})`);
}
var escData = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escProp = (s) => escData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var info = (message) => console.log(message);
var group = (title) => console.log(`::group::${escData(title)}`);
var endGroup = () => console.log("::endgroup::");
var mask = (secret) => {
  if (secret) console.log(`::add-mask::${escData(secret)}`);
};
function annotate(level, message, title) {
  console.log(`::${level}${title ? ` title=${escProp(title)}` : ""}::${escData(message)}`);
}
var error = (message, title) => annotate("error", message, title);
var warning = (message, title) => annotate("warning", message, title);
var notice = (message, title) => annotate("notice", message, title);
function setFailed(message) {
  process.exitCode = 1;
  error(message);
}
function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const marker = `ghadelimiter_${(0, import_node_crypto.randomUUID)()}`;
  fs2.appendFileSync(file, `${name}<<${marker}
${value}
${marker}
`);
}
var SUMMARY_LIMIT = 1e6;
function writeSummary(markdown) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) fs2.appendFileSync(file, `${markdown.slice(0, SUMMARY_LIMIT)}
`);
}
function readEvent() {
  try {
    return JSON.parse(fs2.readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  } catch {
    return {};
  }
}

// src/index.ts
var SITE = "https://patchpace.com";
var MARKER = "<!-- patchpace-results -->";
var COMMENT_LIMIT = 6e4;
var isMalware = (c) => Boolean(c.malicious) || c.cve_id.startsWith("MAL-");
var advisoryUrl = (id) => id.startsWith("CVE-") ? `https://cve.now/${encodeURIComponent(id)}` : `https://osv.dev/vulnerability/${encodeURIComponent(id)}`;
var SEVERITY_EMOJI = { critical: "🔴", high: "🟠", medium: "🟡", low: "⚪" };
var plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function malwareSection(malware) {
  if (malware.length === 0) return "";
  const one = malware.length === 1;
  let md = `## 🚨 Malicious ${one ? "package" : "packages"} detected

`;
  md += `These dependencies include ${one ? "a package" : plural(malware.length, "package")} that OSV lists as **malware**. It is not a vulnerability: the package itself is hostile.

`;
  md += "| Package | Advisory |\n|---------|----------|\n";
  for (const m of malware) md += `| \`${m.component}@${m.installed_version}\` | [${m.cve_id}](${advisoryUrl(m.cve_id)}) |
`;
  md += `
**Do not merge.** Remove ${one ? "it" : "them"}, then rotate any secrets the CI runner or developer machines that installed ${one ? "it" : "them"} could read (npm and GitHub tokens, cloud keys, SSH keys).

`;
  return md;
}
function resultsTable(cves, minSeverity) {
  if (cves.length === 0) {
    return `✅ **No known malware, and no vulnerabilities at ${minSeverity} or above.** _Clean means no published advisory matched. It is not a guarantee._
`;
  }
  const count = (s) => cves.filter((c) => c.severity === s).length;
  let md = "### Patch Pace results\n\n| Severity | Count |\n|----------|-------|\n";
  for (const s of ["critical", "high", "medium", "low"]) {
    if (count(s) > 0) md += `| ${SEVERITY_EMOJI[s]} ${s[0].toUpperCase()}${s.slice(1)} | **${count(s)}** |
`;
  }
  md += "\n";
  const kev = cves.filter((c) => c.cisa_kev).length;
  if (kev > 0) {
    md += `> ⚠️ **${kev}** ${kev === 1 ? "is" : "are"} on the [CISA Known Exploited Vulnerabilities](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) list.

`;
  }
  md += `<details><summary>View all ${cves.length}</summary>

`;
  md += "| Advisory | Severity | CVSS | Package | Version | KEV | Description |\n|-----|----------|------|---------|---------|-----|-------------|\n";
  for (const c of cves) {
    const text = (c.description ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ");
    const label = isMalware(c) ? "☠️ malware" : `${SEVERITY_EMOJI[c.severity]} ${c.severity}`;
    md += `| [${c.cve_id}](${advisoryUrl(c.cve_id)}) | ${label} | ${c.cvss_score} | \`${c.component}\` | ${c.installed_version} | ${c.cisa_kev ? "⚠️" : ""} | ${text.length > 80 ? `${text.slice(0, 77)}...` : text} |
`;
  }
  return `${md}
</details>
`;
}
async function commentOnPullRequest(token, repo, number, markdown) {
  const api = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
  const call = async (path2, init = {}) => {
    const res = await fetch(`${api}${path2}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "patchpace-action",
        "X-GitHub-Api-Version": "2022-11-28"
      }
    });
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
    return await res.json();
  };
  const comments = await call(`/repos/${repo}/issues/${number}/comments?per_page=100`);
  const existing = comments.find((c) => c.body?.includes(MARKER));
  const body = JSON.stringify({ body: `${MARKER}
${markdown}`.slice(0, COMMENT_LIMIT) });
  if (existing) await call(`/repos/${repo}/issues/comments/${existing.id}`, { method: "PATCH", body });
  else await call(`/repos/${repo}/issues/${number}/comments`, { method: "POST", body });
}
async function run() {
  const apiKey = getInput("api-key");
  mask(apiKey);
  const minSeverity = (getInput("min-severity") || "high").toLowerCase();
  if (!(minSeverity in SEVERITY_ORDER)) throw new Error(`min-severity must be critical, high, medium or low (got: ${minSeverity})`);
  const failOnCritical = getBoolean("fail-on-critical", true);
  const failOnMalware = getBoolean("fail-on-malware", true);
  const wantComment = getBoolean("comment-on-pr", true);
  const event = readEvent();
  const repo = process.env.GITHUB_REPOSITORY || "unknown/unknown";
  const sha = process.env.GITHUB_SHA ?? "";
  const isPullRequest = (process.env.GITHUB_EVENT_NAME ?? "").startsWith("pull_request");
  const branch = isPullRequest ? process.env.GITHUB_HEAD_REF || event.pull_request?.head?.ref || "" : process.env.GITHUB_REF_NAME ?? "";
  const defaultBranch = event.repository?.default_branch;
  const record = !isPullRequest && process.env.GITHUB_REF_TYPE !== "tag" && (!defaultBranch || defaultBranch === branch);
  group("Reading lockfiles");
  const stack = await detectStack({
    root: process.env.GITHUB_WORKSPACE || process.cwd(),
    includeDevDeps: getBoolean("include-dev-deps", false),
    detectCI: false
  });
  for (const file of new Set(stack.dependencies.map((d) => d.source))) info(`${file}: ${stack.dependencies.filter((d) => d.source === file).length} packages`);
  endGroup();
  if (stack.dependencies.length === 0) {
    warning("No dependencies found. Run actions/checkout before this step, and commit your lockfile.", "Patch Pace");
    return;
  }
  group("Checking for malware and known vulnerabilities");
  let result;
  try {
    result = await submitScan(stack, {
      apiKey: apiKey || void 0,
      apiUrl: getInput("api-url") || void 0,
      repo,
      branch: branch || void 0,
      commitSha: sha || void 0,
      source: "github-action",
      record
    });
  } catch (err) {
    if (apiKey || !(err instanceof ScanError) || err.status !== 429) throw err;
    warning("Skipped: the hourly limit for checks without an API key was reached.", "Patch Pace");
    return;
  }
  info(`${plural(result.components_scanned, "package")} checked, ${plural(result.cves_found, "advisory match", "advisory matches")}`);
  endGroup();
  if (result.warning) warning(result.warning.message, "Patch Pace: scan not recorded");
  else if (!apiKey && record) {
    warning(`Checked, but not recorded: no API key was passed. Create one at ${SITE}/dashboard, save it as the PATCHPACE_API_KEY secret and pass it as api-key to build your fix-time record.`, "Patch Pace: scan not recorded");
  } else if (apiKey && !record) {
    info(`Not added to your record: only scans of the default branch${defaultBranch ? ` (${defaultBranch})` : ""} are.`);
  } else if (apiKey) info(`Recorded: ${SITE}/dashboard`);
  const malware = result.cves.filter(isMalware);
  const shown = result.cves.filter((c) => isMalware(c) || SEVERITY_ORDER[c.severity] <= SEVERITY_ORDER[minSeverity]);
  const critical = shown.filter((c) => c.severity === "critical");
  setOutput("cve-count", String(shown.length));
  setOutput("critical-count", String(critical.length));
  setOutput("high-count", String(shown.filter((c) => c.severity === "high").length));
  setOutput("malware-count", String(malware.length));
  setOutput("report", JSON.stringify(result));
  const summary = malwareSection(malware) + resultsTable(shown, minSeverity);
  writeSummary(summary);
  const token = getInput("github-token") || process.env.GITHUB_TOKEN || "";
  if (wantComment && token && event.pull_request) {
    const footer = `
---
*${plural(result.components_scanned, "dependency", "dependencies")} checked${sha ? ` at ${sha.slice(0, 7)}` : ""} · [Patch Pace](${SITE})*`;
    await commentOnPullRequest(token, repo, event.pull_request.number, summary + footer).catch((err) => notice(`Couldn't comment on the pull request (${err.message}). Add "permissions: pull-requests: write" to the job, or set comment-on-pr: false. The results are in the job summary.`, "Patch Pace"));
  }
  for (const m of malware) {
    error(`${m.component}@${m.installed_version} is a known-malicious package (${m.cve_id}). Remove it and rotate credentials this runner could read.`, `Malware: ${m.component}@${m.installed_version}`);
  }
  for (const c of shown) {
    if (isMalware(c) || c.severity !== "critical" && c.severity !== "high") continue;
    warning(`${c.cve_id} (${c.severity.toUpperCase()}, CVSS ${c.cvss_score}): ${c.component}@${c.installed_version}. ${(c.description ?? "").slice(0, 120)}`, c.cve_id);
  }
  const criticalCves = critical.filter((c) => !isMalware(c));
  if (failOnMalware && malware.length > 0) {
    setFailed(`${plural(malware.length, "malicious package")} found: ${malware.map((m) => `${m.component}@${m.installed_version}`).join(", ")}. Remove ${malware.length > 1 ? "them" : "it"} and rotate credentials.`);
  } else if (failOnCritical && criticalCves.length > 0) {
    setFailed(`${plural(criticalCves.length, "critical vulnerability", "critical vulnerabilities")} found. Fix ${criticalCves.length > 1 ? "them" : "it"}, or set fail-on-critical: false to continue.`);
  }
}
run().catch((err) => setFailed(err.message));
