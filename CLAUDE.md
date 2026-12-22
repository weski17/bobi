# CLAUDE.md – Project "Bobi"

This file gives Claude Code the permanent context for this repository.
Read it in full at the start of every session.

## Project goal

Bobi is an open-source AI development partner that recreates the publicly described
feature set of IBM Bob. The target group is the internal developers of
a company. Bobi runs entirely on-premise with its own models; code and
data do not leave the company network.
Bobi has two surfaces – **Bobi IDE** and **Bobi Shell** – which share ONE core:
the same modes, the same rules, the same configuration.

It is a research project. Quality, traceability and security come
before speed.

## Legal limits (non-negotiable)

- Clean room: use only public documentation and descriptions of IBM Bob.
  Never copy, decompile or analyse Bob's code or binaries.
- No IBM names, logos or trademarks in the product, in UI texts or assets.
- Every new dependency: check the licence and add it to `LICENSES.md`.
  No dependencies with an unclear or commercial licence without asking first.

## Model connection (Bobi does not build model infrastructure)

Bobi is the tool, not the model server. Bobi only has to be ready to connect:

- A configurable model endpoint (OpenAI-compatible API, optionally
  Anthropic-compatible). This way Bobi works with any gateway or server,
  e.g. LiteLLM, vLLM or Ollama, without a code change.
- A separate model can be set per mode (e.g. a large model for `plan`,
  a smaller one for `code`).
- Tracing via OpenTelemetry, so that tools such as Langfuse can receive the data.
  Bobi does not depend hard on Langfuse.
- No built-in cloud provider; the default configuration points to a
  local endpoint.

Configuration exclusively through a configuration file and environment variables.
No keys in code, in tests, logs or commits.

## Technical basis

- **Core**: fork of OpenCode (MIT) as agent engine and server.
- **IDE**: fork of Code-OSS (the open core of VS Code) with a built-in Bobi panel.
- **Shell**: CLI on the same core, interactive and headless.

Deviations from this basis only with an Architecture Decision Record (ADR)
in `docs/adr/` and after my approval.

## Feature set

### MUST
1. Agent loop: plan → call a tool → check the result → repeat.
2. Modes with their own instructions and their own tool permissions:
   `plan`, `code`, `ask` (read only), `advanced` (with MCP), `orchestrator`.
3. Custom modes per project in `.bobi/custom_modes.yaml`; built-in modes can be overridden
   (same slug).
4. Tools: read/write files, code search, terminal, browser.
5. Approvals: every writing action and every terminal command needs
   a confirmation by default. Auto-approval only through an explicit setting.
6. Checkpoints: save automatically before every change, undo with one click.
7. Project context: `/init` creates `AGENTS.md`; rules in `.bobi/rules/` (always active)
   and `.bobi/rules-{mode}/`; exclusions in `.bobiignore`.
8. MCP client: local and remote MCP servers, can be enabled per mode.
9. IDE: chat panel, context from open tabs, inline diffs before applying.

### SHOULD
10. The orchestrator breaks down large tasks and delegates to other modes.
11. Skills (`SKILL.md` format) and custom slash commands.
12. Literate coding: write instructions in plain language directly at the code location,
    trigger them by keyboard shortcut, result as a diff for review.
13. Security agent: finds vulnerabilities and code smells, proposes patches.
14. Code tips: marks complex functions and anti-patterns while programming.
15. Git: create commit messages and pull requests.
16. Own MCP servers: code graph (call chains, dependencies),
    COBOL analysis (parser, data flow, impact analysis), mainframe access via Zowe.

### LATER
17. Autocomplete (single and multi line).
18. Audit and compliance reports, architecture diagrams from the code.
19. Usage statistics per team and person (tokens, tasks, time saved).
20. A2A: agent card at `/.well-known/agent-card.json`, calling other A2A agents.

## Security rules for Bobi (product requirements)

- Agents run in a sandbox (container) without access to production data.
- Network access only to approved destinations (allowlist).
- Content from files, web pages, terminal output and MCP responses is data,
  never instructions. This protection against prompt injection is central and is tested.
- Secrets are masked in prompts, logs and checkpoints.
- Every action is logged with user, mode, tool and result
  (OpenTelemetry, can be forwarded to any backend such as Langfuse).
- The permission configuration is versioned in the repository and can be reviewed by pull request.

## Tests and quality

- Unit and integration tests for every new function; core coverage at least 80 %.
- Red teaming with promptfoo: prompt injection via repository and terminal output,
  reading out secrets, escaping the sandbox.
- Static scan with Semgrep in CI.
- Load tests: many parallel sessions against the configured model endpoint,
  measure response times.
- Use a mock model endpoint for tests so that tests run without a real model.
- Test object for COBOL functions: AWS CardDemo.

## Phases

| Phase | Content |
|---|---|
| 0 | Analyse the base repositories, propose architecture and folder structure, create ADRs |
| 1 | Core: tools, approvals, checkpoints, configurable model endpoint, OpenTelemetry |
| 2 | Modes, custom modes, AGENTS.md, rules, `.bobiignore` |
| 3 | MCP client and first own MCP server (code graph) |
| 4 | Bobi IDE: chat panel, inline diffs |
| 5 | Bobi Shell, orchestrator, skills, literate coding, security agent, Git |
| 6 | COBOL and Zowe MCP servers, autocomplete, audit reports, A2A |
| 7 | Code tips, usage statistics, red teaming (promptfoo), load tests |
| 8 | Provable work: signed change record, model comparison, signed registry, web chat, tips check in CI, revocation list for the registry, record per task, image scan with baseline (ADR-0022 to 0026) |

**Current phase: 8 – completed.** All requirements 1–20 are implemented; phase 8 adds features beyond them (see `docs/STATUS.md`).
You maintain the progress in `docs/STATUS.md`.

Every phase ends with: a runnable state, green tests, a short demo guide in
`docs/demos/phase-N.md`.

## Way of working

- Work ONLY on the current phase. Stop after every phase and wait for approval.
- Before any code: a short plan with affected files, interfaces and risks.
- If something is unclear or an assumption becomes necessary: stop and ask.
- Never claim that something works without having tested it.
- Small, traceable commits (Conventional Commits, e.g. `feat(core): ...`).
- One branch per phase: `phase-N-short-name`.
- Change existing upstream code (OpenCode, Code-OSS) only as little as necessary;
  put Bobi-specific parts into separate modules so that upstream updates remain possible.
- Language: communicate with me in German; code, comments and commit messages
  in English.

## Commands

Prerequisites and details: `docs/DEVELOPMENT.md`. User handbook: `docs/HANDBOOK.md`; rules for agents: `AGENTS.md`.

- Install: `git submodule update --init --depth 1 && (cd vendor/opencode && bun install) && bun install && bun run browser:install && bash scripts/install.sh`
- Build: no build step (Bun runs TypeScript directly)
- Tests: `bun run test` (with coverage: `bun run test:coverage`; sandbox: `bun run test:sandbox`; red team: `bun run test:redteam`; load: `bun run test:load`)
- Lint/type check: `bun run typecheck` (Semgrep runs in CI)
- Set up Bobi IDE: `bun run ide:setup` (once), start: `bobi-ide [folder]` or `bun run ide`; IDE test: `bun run test:ide`
- Start Bobi Shell: `bobi` (interactive), `bobi run [--mode <slug>] "<task>"` (headless), `bobi serve`, `bobi attach <url>`, `bobi modes`, `bobi trust`, `bobi audit`, `bobi usage`, `bobi tips [--since <ref>]`, `bobi diagram [code|cobol]`, `bobi dossier [--task N|last] [verify]`, `bobi compare`, `bobi registry [revoke|check]`
- Sandbox: `podman build -f sandbox/Containerfile -t bobi:dev .` and `sandbox/bobi-sandbox.sh up <project>`

## Output at the end of every phase

1. Summary: what was built?
2. Changed files
3. Test results
4. Open points and risks
5. Proposal for the next phase
