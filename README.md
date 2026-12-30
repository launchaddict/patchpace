# Patch Pace scanner

Checks your lockfiles for malware and known vulnerabilities, and keeps a dated
record of when each one was found and fixed. That record is your answer to
"how fast do you patch?" on security questionnaires and in SOC 2 and ISO 27001
audits. See [patchpace.com](https://patchpace.com).

This repo holds two things built from the same code, with no third-party
dependencies: a **GitHub Action** and a **command line scanner** for everything
else.

## GitHub Action

1. Create an API key at [patchpace.com/dashboard](https://patchpace.com/dashboard).
   It's free.
2. Save it in your repo under Settings → Secrets and variables → Actions as
   `PATCHPACE_API_KEY`.
3. Add `.github/workflows/patchpace.yml`:

```yaml
name: Patch Pace
on: [push, pull_request]
permissions:
  contents: read
  pull-requests: write   # for the results comment
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: launchaddict/patchpace@v1
        with:
          api-key: ${{ secrets.PATCHPACE_API_KEY }}
```

What happens on each run:

- **Push to the default branch:** checked, and added to your record. A finding
  that a later push no longer contains is marked fixed, with the time it took.
- **Pull requests and other branches:** checked and commented on, never
  recorded, because the fix hasn't shipped yet.
- **No API key** (pull requests from forks, or before you sign up): checked and
  reported, nothing recorded. These runs share an hourly limit.

The job fails on a known-malicious package or a critical vulnerability. Change
that with the inputs below.

| Input | Default | Description |
| --- | --- | --- |
| `api-key` | | API key from [patchpace.com/dashboard](https://patchpace.com/dashboard) |
| `min-severity` | `high` | Lowest severity to report: `critical`, `high`, `medium` or `low` |
| `fail-on-critical` | `true` | Fail the job on critical vulnerabilities |
| `fail-on-malware` | `true` | Fail the job on a known-malicious package |
| `comment-on-pr` | `true` | Post and update one comment per pull request |
| `include-dev-deps` | `false` | With no lockfile, read dev dependencies from `package.json` too |
| `github-token` | `${{ github.token }}` | Token for the comment |
| `api-url` | `https://cvescan-api.launchaddict.workers.dev` | API address |

Outputs: `cve-count`, `critical-count`, `high-count`, `malware-count`, and
`report` (the full result as JSON).

## Any other CI, or a server

Needs Node 20 or newer, and git.

```bash
export PATCHPACE_API_KEY=cv_...     # optional: without it, results print but aren't recorded
npx github:launchaddict/patchpace scan --fail-on critical
```

GitLab CI:

```yaml
patchpace:
  image: node:24
  script: npx --yes github:launchaddict/patchpace scan --fail-on critical
```

To keep scanning on a server, on a schedule and whenever a dependency changes:

```bash
npx github:launchaddict/patchpace watch --interval 60
npx github:launchaddict/patchpace watch --runtime     # what is installed, not what lockfiles say
```

`npx github:launchaddict/patchpace help` lists every option. To check an Evidence Pack:
`npx github:launchaddict/patchpace verify pack.json`.

## What it reads

`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `requirements.txt`,
`poetry.lock`, `uv.lock`, `Cargo.lock`, `go.mod` and `go.sum`, `Gemfile.lock`
and `composer.lock`, anywhere in the repo (up to 15 files).

## What it sends

Package names, versions and ecosystems, plus the repo name, branch and commit.
Never your code. Vulnerability data comes from [OSV.dev](https://osv.dev), the
[CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) list
and [EPSS](https://www.first.org/epss/).

## License

MIT
