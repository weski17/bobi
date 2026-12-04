# Image scan (Trivy) – how the gate works

The image workflow scans the demo image **and the server image** (since 2026-11-19) with Trivy (`HIGH` and
`CRITICAL`, only findings that have a fix) after the build and before the registry login. A finding that is **not** listed in [`.trivyignore.yaml`](../../.trivyignore.yaml) fails the workflow, so the
image is not published.

## The baseline (2026-11-06)

Trivy reported 53 distinct findings that day. None is in Bobi's own code; they come from:

- npm dependencies of the pinned engine (`vendor/opencode/node_modules`: e.g. `vite`, `seroval`, `undici`,
  `fast-xml-parser`, `js-yaml`, `brace-expansion`, an older MCP SDK),
- the engine's build tools `esbuild` and `tsgo` (Go binaries, so the Go standard library is flagged),
- the Debian base image (`apt`).

Bobi does not patch vendor code for this (CLAUDE.md: change upstream as little as possible). The findings go away
when the engine submodule or the base image is updated. Bobi's own MCP SDK is already at 2.4.0.

**What the baseline is not:** it is not a statement that these findings are harmless. Whether they are reachable in
the demo has not been analysed. The demo has no internet access and no production data, which limits the damage, but
that is a mitigation, not an analysis.

## Findings that appear later

The baseline lists what was known on 2026-11-06. New vulnerabilities are published all the time, so the gate will go
red now and then without any change in Bobi. That is intended: someone looks at it. Example: CVE-2026-78661
(`golang.org/x/net/html`, denial of service) appeared in the pinned Ollama binary on the first CI run of the gate; it
is listed with the reason, and it goes away when the Ollama version in `sandbox/Containerfile` is updated.

Debian packages are different: the base image is pinned by digest, but the build runs `apt-get upgrade`, so Debian
security fixes published after the pin are installed at build time. Example: CVE-2026-85091 (`zlib1g`, heap buffer
overflow) failed the image build from 2026-11-07 until that step was added; it is fixed, not listed.

## Scheduled rebuild (since 2026-12-05)

New advisories appear between pushes, so the image workflow also runs **every Monday** on `main`: the base layers pick
up that week's Debian fixes (the build argument `APT_REFRESH` carries the date), the scan runs again, and only a green
result is published. A red Monday run means a new vulnerability needs a decision (fix or a reasoned entry); nothing
is published in that case. Before this, the published images could age silently: on 2026-12-05 the `latest` images
(built 2026-11-29) carried 29 fixable HIGH/CRITICAL findings that were published after the build.

Entries added that day (`expired_at` 2027-01-15, shorter than the baseline so that the engine update is due first;
each names the exact file): `cross-spawn` in the engine (Windows-only flaws), `tar` in the engine (build and
install tooling, needs a crafted archive) and `ws` in the engine (memory exhaustion by a malicious WebSocket peer;
reachable by an authenticated peer, so treat it as the entry that matters). Bobi's own `cross-spawn` is fixed
(`overrides` in the root `package.json`).

## Rules

1. A new finding fails the build. Fix it (update the dependency or base image) or, after looking at it, add an entry
   with a real reason.
2. Every entry has `expired_at`. After that date the finding fails the build again until it is re-checked. The
   baseline expires on **2027-02-06**.
3. When the engine or the base image is updated, delete the entries that are gone (run the scan, compare). Stale
   entries are harmless but hide that the baseline shrinks.
4. Never add entries just to make a build pass.
5. New entries name the affected files with `paths:` (see CVE-2026-97054), so the same ID in another component is
   not hidden. The 54 baseline entries of 2026-11-06 are global by ID; they are replaced, not extended, when the
   engine is updated (security review 2026-11-19, M13).

## Reproduce locally

```bash
docker build -f sandbox/Containerfile --target demo -t bobi-demo:ci .
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/.trivyignore.yaml:/.trivyignore.yaml:ro" \
  aquasec/trivy:0.57.0 image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 --scanners vuln \
  --ignorefile /.trivyignore.yaml bobi-demo:ci
```
