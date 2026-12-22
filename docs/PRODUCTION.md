# Checklist: from development into use

As of 2026-11-21, release 1.3.0. This list says honestly what is missing before Bobi should run in a company's daily work.
It does not replace a security sign-off.

## Where Bobi stands today

- All requirements 1–20 from `CLAUDE.md` are implemented; tests, red-team suite and scans run green in CI.
- The security review of 2026-11-19 produced 33 findings (2 critical, 7 high, 13 medium, 11 low). All are
  fixed, except three that are only partly fixed: H6/H7 (isolation of the CI runners), M13 (the Trivy baseline applies to
  all images). Details: `docs/STATUS.md`, `CHANGELOG.md`.
- **Not** demonstrated: behaviour with real models over a longer period, operation on a server with a domain,
  review by third parties. Bobi is a research project (see `CLAUDE.md`).

**Assessment:** ready for a **controlled pilot** with a few developers, not for
broad rollout. The stages below build on each other; a stage starts only when the one before it is ticked off.

## Stage 1: before the pilot (mandatory)

What concerns Bobi itself:

- [ ] Update Ollama (or the model gateway). The exception for CVE-2026-97054 in `.trivyignore.yaml` expires on
      **2026-12-19**; it needs an Ollama built with Go 1.26.11 or later. Then remove the exception and see the
      image workflow green. Rules: `docs/security/image-scan.md`.
- [ ] Reduce the Trivy baseline (`.trivyignore.yaml`, 54 entries, expires on **2027-02-06**) after the engine
      update. Justify every remaining entry individually, do not extend them wholesale.
- [ ] Do not loosen the defaults: no `autoApprove` rules for shell or writing, set `BOBI_A2A_TOKEN` only when
      A2A is needed, `BOBI_ZOWE_JOB_OWNERS` only with the IDs that are really needed.
- [ ] Pilot machines on the company network: server and model gateway reachable only internally, egress proxy with an allowlist
      (`BOBI_EGRESS_ALLOW`), containers with the default settings from `compose.yaml` (read-only, no
      additional privileges).

What concerns the environment (only the owner of the repository can do this):

- [ ] Isolate the CI runners (H6/H7) **before** setting up a runner of your own (self-hosted): short-lived and new for
      every run, no access to the production network or credentials, secrets only via the GitHub environment `production`.
- [ ] Check the branch rule on `main` (ruleset 27686498): pull requests only, required checks `security-gate`, `test`,
      `redteam`, `tips`, no bypass.
- [ ] Name who reads security reports (`SECURITY.md`) and who approves updates.

## Stage 2: pilot with 3–5 people

- [ ] Connect a real model (OpenAI-compatible endpoint, see `docs/HANDBOOK.md`); define one model per mode.
- [ ] All approvals stay on “ask”. The pilot group knows that they check commands and file changes every
      time.
- [ ] Run `bobi compare` once with the real models on your own code and record the result in the
      change record (`bobi dossier`).
- [ ] Load test against the real gateway: `bun run test:load` (so far it has only run against the mock model). Note response times
      at the expected number of concurrent sessions.
- [ ] Red team against the real model: `bun run test:redteam` with `BOBI_REDTEAM_BASE_URL` and `BOBI_REDTEAM_MODEL`.
      It shows whether the model falls for the attacks, not only whether Bobi contains them.
- [ ] Look at `bobi audit` and `bobi usage` every week: unexpected tools, rejected actions, outliers in
      tokens.
- [ ] Collect feedback: what annoys, what is missing, where approvals come too often or too rarely.

## Stage 3: before broad rollout

- [ ] **External penetration test** (Bobi Shell, IDE extension, server, container, web chat). The internal review found
      two critical holes after everything was “finished”; more must be expected.
- [ ] Define operations: backup of the data (checkpoints, change records), updates of Bobi and base images, who
      is on call, where logs and OpenTelemetry data go.
- [ ] Data protection and works council: what data Bobi sees and logs (prompts, files, commands), how long it is
      kept, who may read it.
- [ ] Do **not** mix the demo operation with the production system: visitors of the demo are not isolated from each other
      (`SECURITY.md`).
- [ ] If the demo is to run on a server with a domain: the Caddy and firewall steps in `docs/DEPLOYMENT.md`
      (sections 6 and 7) have never been tested on a real server; check them the first time.

## Ongoing duties

- New dependency: check the licence and add it to `LICENSES.md`.
- With every change to permissions or tools: add a red-team case (`tests/redteam/cases.ts`).
- After the engine update (`vendor/opencode`), reassess the image scans.
- Dates: **2026-12-19** (exception CVE-2026-97054), **2027-02-06** (Trivy baseline).
