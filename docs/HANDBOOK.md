# Bobi – Handbook

Bobi is an AI development partner that runs **entirely inside the company network**: with your own model, without a
cloud service, without code or data leaving the network. There are two surfaces – **Bobi IDE** and
**Bobi Shell** – with a shared core: the same modes, rules and settings.

This handbook is for developers who use Bobi and for teams that operate Bobi. Technical decisions are in the
[ADRs](adr/README.md), short demonstrations in [`demos/`](demos/).
A video tour of all features (German narration) is at [`media/bobi-tour/bobi-tour.mp4`](media/bobi-tour/bobi-tour.mp4).

**Contents**

1. [Quick start](#1-quick-start)
2. [Bobi Shell](#2-bobi-shell)
3. [Bobi IDE](#3-bobi-ide)
4. [Modes](#4-modes)
5. [Project context: AGENTS.md, rules, .bobiignore, trust](#5-project-context)
6. [Approvals and checkpoints](#6-approvals-and-checkpoints)
7. [Workflows: orchestrator, skills, slash commands, Git](#7-workflows)
8. [Code tips](#8-code-tips)
9. [MCP and built-in servers](#9-mcp)
10. [COBOL and mainframe](#10-cobol-and-mainframe)
11. [A2A – working with other agents](#11-a2a)
12. [Audit, usage statistics, diagrams](#12-audit-usage-diagrams)
13. [Security and sandbox](#13-security-and-sandbox)
14. [Operations: server, container, telemetry](#14-operations)
15. [Configuration reference](#15-configuration-reference)
16. [Quality and tests](#16-quality-and-tests)
17. [Troubleshooting](#17-troubleshooting)
18. [Limits and known risks](#18-limits-and-known-risks)

---

## 1. Quick start

### Prerequisites (macOS)

```bash
brew install oven-sh/bun/bun node@24 podman ripgrep bash
```

`ripgrep` must be on the `PATH` (otherwise the engine would download it at run time). Details:
[DEVELOPMENT.md](DEVELOPMENT.md).

### Installation

```bash
git clone <repo> bobi && cd bobi
git submodule update --init --depth 1
(cd vendor/opencode && bun install) && bun install
bun run browser:install          # headless Chromium for the browser tool
bash scripts/install.sh          # creates ~/.local/bin/bobi and ~/.local/bin/bobi-ide
```

### Configure the model endpoint

Bobi does not build model infrastructure; it talks to any **OpenAI-compatible** (optionally
Anthropic-compatible) endpoint – LiteLLM, vLLM, Ollama. The default is `http://localhost:4000/v1` (LiteLLM).

`~/.bobi/config.jsonc`:

```jsonc
{
  "model": {
    "baseURL": "http://litellm.intranet:4000/v1",
    "protocol": "openai",
    "apiKeyEnv": "BOBI_MODEL_API_KEY",   // name of the environment variable – never put the key itself in files
    "default": "qwen-coder",
    "models": ["qwen-coder", "llama-70b"]
  },
  "modes": { "plan": { "model": "llama-70b" } }   // a separate model per mode
}
```

```bash
export BOBI_MODEL_API_KEY=…      # from your secret store
cd ~/projects/payments
bobi                             # interactive
```

On the first start in a project with Bobi files (AGENTS.md, `.bobi/…`), Bobi asks whether it should trust the
project – see [Project trust](#project-trust).

---

## 2. Bobi Shell

| Command | Purpose |
|---|---|
| `bobi [folder]` | Interactive terminal interface |
| `bobi run [--mode <slug>] "<task>"` | One task without an interface (scripts, CI). When scripting, close stdin: `</dev/null` |
| `bobi serve [--hostname H] [--port P]` | Start only the server (for the IDE or a container) |
| `bobi attach <url> [run …]` | Connect to a running server (password from `BOBI_SERVER_PASSWORD`) |
| `bobi modes [--json]` | Modes available in the current project |
| `bobi trust [--status\|--yes\|--no] [folder]` | Show or set project trust |
| `bobi tips [--format text\|json] [--fail-on warning\|info] [paths]` | Code tips (see [chapter 8](#8-code-tips)) |
| `bobi usage [--from D] [--to D] [--team T] [--format md\|json]` | Usage statistics |
| `bobi audit [--from D] [--to D] [--user U] [--format md\|json]` | Audit and compliance report |
| `bobi diagram [code\|cobol] [--program P] [--depth N] [folder]` | Architecture diagram as Mermaid |
| `--trust` | With `bobi`/`run`: trust the project without asking |

Options for `run`: `--mode`, `--model/-m`, `--format json`, `--continue/-c`, `--session/-s <id>`,
`--file/-f <path>`. Other engine options are blocked so that nothing bypasses Bobi's protection.

Examples:

```bash
bobi run --mode ask "Where is the login checked?" </dev/null
bobi run --mode plan "Plan the migration to Postgres 17" </dev/null
bobi run --mode security "Check src/auth for injection" </dev/null
```

Slash commands and skills work in the terminal interface just as they do in the IDE (type `/`).

---

## 3. Bobi IDE

Bobi IDE is Code-OSS (the open core of VS Code) with Bobi branding and a built-in Bobi panel. The
built-in third-party AI features are switched off.

```bash
bun run ide:setup                # once: builds Code-OSS from source (Node 24)
bobi-ide ~/projects/payments     # or: bun run ide
```

Your own logo: `BOBI_BRANDING_DIR=<folder with icon.svg> bun run ide:setup`.

| Feature | How to use it |
|---|---|
| **Chat panel** | Bobi icon in the side bar. Choose the mode at the top, enter the task. |
| **Context from open tabs** | Open files and the selection are included automatically (`bobi.includeOpenTabs`). |
| **Diff before applying** | Every change opens as a diff (“proposed by Bobi”). Nothing is written until *Accept*. |
| **Undo** | “Undo” in the panel or the command *Bobi: Undo* – reverts all changes of the last task. |
| **Literate coding** | Write an instruction as a comment at the code location (or select it), `⌘⌥⏎` / `Ctrl+Alt+Enter` – the result arrives as a diff. Also in the context menu. |
| **Autocomplete** | Grey suggestion text while typing, `Tab` accepts it. Active once `autocomplete.model` is set ([chapter 15](#15-configuration-reference)). |
| **Code tips** | Yellow/blue hints with the source “Bobi”; lightbulb → *Bobi: Simplify …*. |
| **Commit message** | Click ✦ in source control – Bobi asks in the panel whether it may read `git diff --staged`, then writes the message. |
| **Approvals** | Appear in the panel, including for the orchestrator's subtasks. |

IDE settings: `bobi.command`, `bobi.includeOpenTabs`, `bobi.autocomplete.enabled`, `bobi.tips.enabled`.

---

## 4. Modes

A mode gives Bobi a role and defines which tools are allowed. What a mode may not do, the model does not even
see.

| Mode | Role | Tools |
|---|---|---|
| `code` | Programming (default) | read, write, terminal, browser |
| `plan` | Planning and design | read, browser, write only `*.md`/`*.mdx` |
| `ask` | Answering questions | read only |
| `advanced` | like `code`, plus MCP | read, write, terminal, browser, MCP, `a2a` |
| `orchestrator` | breaking down and delegating large tasks | read, subtasks |
| `security` | finding vulnerabilities, proposing patches | read, terminal, write |
| `security-ci` | security review in the pipeline, report only (for the security gate, see section 13) | read only |

### Custom modes

`.bobi/custom_modes.yaml` (project) or `~/.bobi/custom_modes.yaml` (global). The same `slug` overrides a
built-in mode.

```yaml
customModes:
  - slug: docs
    name: Docs Writer
    description: Writes manuals
    roleDefinition: You write clear manuals for customers.
    whenToUse: Writing or revising documentation
    groups:
      - read
      - - edit
        - fileRegex: \.md$
      - - mcp
        - servers: [jira]
```

Groups: `read`, `edit` (optionally with `fileRegex`), `execute` (terminal), `browser`, `mcp` (optionally with
`servers`), `subtask` (delegate). Changes to the file are applied without a restart.

---

## 5. Project context

| File | Effect |
|---|---|
| `AGENTS.md` | Project description for Bobi. `/init` creates or updates it. |
| `.bobi/rules/*.md` | Rules that always apply (e.g. coding style). |
| `.bobi/rules-<mode>/*.md` | Rules for this mode only (e.g. `rules-security/owasp.md`). |
| `.bobiignore` | Files that Bobi must never read, search or open via the terminal (syntax as in `.gitignore`). |
| `.bobi/config.jsonc` | Project settings (models per mode, auto-approvals, MCP servers, code tips). |
| `.bobi/skills/<name>/SKILL.md`, `.bobi/commands/*.md` | Project skills and slash commands. |

```gitignore
# .bobiignore
secrets/
*.pem
config/prod.env
```

### Project trust

A third-party repository could try to steer Bobi or extend its permissions via AGENTS.md, rules or
`.bobi/config.jsonc`. That is why Bobi asks once per project – and again when these files change.
Without trust they are ignored; `.bobiignore` always applies.

```bash
bobi trust --status     # shows the status and the affected files
bobi trust --yes        # trust
```

---

## 6. Approvals and checkpoints

**Default:** every writing action, every terminal command and every network access asks first – *allow once*,
*always allow* or *reject*. Only read-only tools run without asking (reading files, searching). **Every
terminal command asks, including `git status` or `git diff`:** even “read-only” Git commands can write files through a
redirection (`git log > file`) or execute code in a prepared repository (security review of
2026-11-19). Anyone who still wants to approve Git commands does so explicitly via auto-approval; a command that writes to
a file through a redirection asks even then.

**Auto-approvals** only explicitly in the configuration – so that they are visible in the pull request:

```jsonc
{
  "autoApprove": [
    { "action": "shell", "resource": "npm test" },
    { "action": "edit", "resource": "docs/*", "modes": ["code"] },
    { "action": "mcp", "resource": "code-graph_*" }
  ]
}
```

**Always with a prompt**, even with auto-approval: changes to `.bobi/` and `.bobiignore` (Bobi must not extend its own
permissions), writing and job submission on the mainframe, calls to other agents (`a2a`).

The base rules are versioned in [`packages/core/defaults/permissions.jsonc`](../packages/core/defaults/permissions.jsonc).

**Checkpoints:** before every change Bobi saves the state (shadow Git; for projects without Git a hidden
repository under `~/.bobi/data/shadow`). *Undo* restores everything. To switch off: `"checkpoints": { "enabled": false }`.

---

## 7. Workflows

### Orchestrator

In `orchestrator` mode Bobi breaks down large tasks and hands subtasks to `plan`, `code`, `ask` or `security`.
Each subtask runs with the permissions of its mode; approvals still come to you.

### Slash commands

| Command | Purpose |
|---|---|
| `/init` | Create or update AGENTS.md |
| `/commit` | Commit message from the staged diff; asks before reading the diff and before `git commit` |
| `/pr` | Pull request; asks before `git push` and `gh pr create` |
| `/security-review [path]` | switches to security mode and reports findings with severity and fix |

Your own commands as Markdown in `~/.bobi/commands/` or `.bobi/commands/`:

```markdown
---
description: Explain a file to new colleagues
mode: ask
---
Explain $ARGUMENTS: purpose, flow, pitfalls.
```

Invocation: `/explain src/app.ts`.

### Skills

`~/.bobi/skills/<name>/SKILL.md` or `.bobi/skills/<name>/SKILL.md`:

```markdown
---
name: review-guide
description: How our team reviews code
---
Always check error handling, logging of personal data and missing tests.
```

Bobi loads a skill when the task matches it.

### Git

`/commit`, `/pr` and the ✦ button in the IDE. Read-only Git commands run without asking, everything that writes asks.

---

## 8. Code tips

While you program, Bobi marks complex functions and typical anti-patterns – **locally, without a model call**.

| Language | Rules |
|---|---|
| TypeScript/JavaScript | `complexity` (cyclomatic), `function-length`, `nesting`, `parameters`, `empty-catch`, `explicit-any`, `loose-equality` |
| COBOL | `function-length` (paragraph), `nesting` (IF/EVALUATE/PERFORM), `go-to`, `perform-thru`, `alter` |

In the IDE: hints in the editor, lightbulb → *Bobi: Simplify …* (Bobi proposes a refactoring as a diff).

In the shell and in CI:

```bash
bobi tips src                      # file:line: severity [rule] message
bobi tips --fail-on warning src    # exit code 1 on warnings – as a CI gate
bobi tips --since origin/main --fail-on warning   # only what the change ADDS (for pull requests)
```

`--since` compares the changed files with their state at the given Git revision and reports only new tips (per rule and
function; moved lines do not count). Old findings therefore do not block a change – but a function that is already complex
may become even more complex under this check, as long as it violates the same rule only once. In this repository it runs as the
`tips` check on every pull request (`.github/workflows/ci.yml`); for your project the same step is enough.

Thresholds per project (default: 10 / 60 / 4 / 5):

```jsonc
{ "tips": { "complexity": 15, "functionLines": 80, "nesting": 4, "parameters": 6 } }
```

---

## 9. MCP

Bobi is an MCP client for local and remote servers. MCP tools exist only in modes with the `mcp` group
(e.g. `advanced`); every call asks unless it has been explicitly approved.

```jsonc
{
  "mcp": {
    "servers": {
      "jira": { "type": "remote", "url": "https://jira.intranet/mcp", "headers": { "Authorization": "Bearer ${JIRA_TOKEN}" } },
      "docs": { "type": "local", "command": ["bunx", "my-docs-mcp"], "env": { "DOCS_TOKEN": "${DOCS_TOKEN}" } }
    }
  }
}
```

Credentials **only** as `${VARIABLE}`; if a variable is missing, the server is disabled instead of being started with
an empty token. Project servers apply only in trusted projects.

**Built-in servers**

| Server | Tools |
|---|---|
| `code-graph` (TS/JS) | `find_symbol`, `callers`, `callees`, `call_path`, `dependencies`, `dependents`, `diagram` |
| `cobol` | `list_programs`, `find`, `program_outline`, `performs`, `program_calls`, `field`, `data_flow`, `impact`, `diagram` |
| `zowe` (when configured) | `list_datasets`, `list_members`, `read_dataset`, `write_dataset`, `list_uss`, `read_uss_file`, `list_jobs`, `job_status`, `job_output`, `submit_job` |

To Bobi, responses from MCP servers are **data, not instructions**.

---

## 10. COBOL and mainframe

### COBOL analysis

The `cobol` server reads the project's programs, copybooks (including `COPY … REPLACING`) and JCL. Examples in
`advanced` mode:

- “Which programs and jobs are affected by a change to copybook CVACT01Y?” → `cobol_impact`
- “Where does ACCT-CURR-BAL flow in CBACT01C?” → `cobol_data_flow`
- “Which screens does the sign-on program call?” → `cobol_program_calls`
- “Which jobs use AWS.M2.CARDDEMO.ACCTDATA.*?” → `cobol_impact` with `dataset`

Tested on AWS CardDemo (`vendor/carddemo`). Diagram: `bobi diagram cobol [--program P] <folder>`.

### Mainframe via Zowe

The `zowe` server uses the REST interface that the Zowe CLI also uses. Connection via a Zowe profile
(`zowe.config.json` in `~/.zowe`; a file in the project is ignored, so that a repository cannot decide
where the password goes) or environment variables:

```bash
export ZOWE_OPT_HOST=mf.intranet ZOWE_OPT_PORT=443 ZOWE_OPT_USER=dev1
export ZOWE_OPT_PASSWORD=…              # only from the environment – never from files
export BOBI_ZOWE_DATASETS="DEV1.**,TEAM.TEST.*"   # default: your own datasets only (<USER>.**)
export BOBI_ZOWE_USS="/u/dev1"                    # default: your own home
export BOBI_ZOWE_JOB_OWNERS="DEV1"                # default: only your own jobs and their spool; "*" for all
```

- Datasets and USS paths outside the allowlist are rejected – before a request reaches the mainframe.
- In submitted JCL, every `DSN=` is checked against the allowlist. Bobi rejects jobs whose datasets it cannot
  see: calling a procedure, `INCLUDE`/`JCLLIB`, the internal reader (`INTRDR`), `PATH=` and programs with
  embedded commands (`IDCAMS`, `IKJEFT01`, `BPXBATCH`, `ADRDSSU`, …). You submit such jobs yourself. The
  real boundary remains the permissions of the mainframe user (RACF): the check is a second line, not a guarantee.
- Writing (`write_dataset`) and job submission **always** ask.
- Certificates are always verified; a company CA is added via `NODE_EXTRA_CA_CERTS`.
- In the sandbox, add the mainframe host to `BOBI_EGRESS_ALLOW`.

---

## 11. A2A

**Bobi calls other agents** (`advanced` mode, every call asks):

```jsonc
{ "a2a": { "agents": { "tickets": { "url": "https://tickets.intranet", "headers": { "Authorization": "Bearer ${TICKETS_A2A_TOKEN}" }, "description": "Ticket system" } } } }
```

**Other agents call Bobi** – only if enabled globally (`~/.bobi/config.jsonc` `"a2a": { "enabled": true }` or
`BOBI_A2A=1`; a project cannot do this):

```bash
BOBI_A2A=1 BOBI_A2A_TOKEN="$(openssl rand -base64 32)" BOBI_SERVER_PASSWORD=… bobi serve --port 4096
curl http://127.0.0.1:4096/.well-known/agent-card.json      # agent card (public)
```

JSON-RPC at `/a2a` with a **separate token** (`Authorization: Bearer $BOBI_A2A_TOKEN`, at least 24 characters,
not the server password): `message/send`, `tasks/get`,
`tasks/cancel`. External agents **may only read**: everything else is rejected immediately, nothing waits for an
approval. The token is valid only for `/a2a`; the server password does not open `/a2a`, and the token gives access to no
other interface. Without `BOBI_A2A_TOKEN`, Bobi does not start with A2A enabled. (Until 2026-11-19 the server password
applied here; with it an agent could have opened a session in another mode and confirmed its own approvals.)

---

## 12. Audit, usage, diagrams

Every action is logged with user, team, mode, tool and result – as OpenTelemetry spans (when
`OTEL_EXPORTER_OTLP_ENDPOINT` is set) and locally in `~/.bobi/audit/<day>.jsonl` (readable only by the user,
secrets masked). Your answer to every approval is recorded too.

```bash
bobi audit --from 2026-10-01 > audit.md       # users, modes, tools, decisions, actions outside the project, rejections
bobi usage --team payments                    # tasks, tokens, tool calls, accepted/rejected changes
bobi diagram --depth 2                        # import graph of a TS/JS project as Mermaid
```

Set the team: `"telemetry": { "team": "payments" }` or `BOBI_TEAM`. **Time saved** cannot be measured; it
appears only as a clearly labelled estimate if you configure it:

```jsonc
{ "usage": { "minutesPerTask": 10, "minutesPerAcceptedChange": 5 } }
```

### Change record (dossier)

For every session you can create a **signed change record**: task (prompt), mode, model, every
tool call with file or command, every approval and – on request – the result of a test run and the diff. The
entries are chained (each contains the hash of the previous one) and the head is signed with your key. Anyone who later
changes, shortens or reorders the record is detected during verification.

```bash
bobi dossier --list                                           # sessions in the audit log (with number of tasks)
bobi dossier --list --session <id>                            # the tasks (prompts) of a session
bobi dossier --out change.json --diff --test "bun test"       # seal the last session (with tests and diff)
bobi dossier --task last --out task.json                      # only the last task (or --task 2, with --session)
bobi dossier verify change.json                               # check chain and signature: "NOT VERIFIED", exit code 2
bobi dossier verify change.json --key colleague.pub.pem       # only this verifies it: signed with THIS key (exit 0)
```

The key is in `~/.bobi/keys/dossier-ed25519.pem` (readable only by you). Without `--key` the check only proves
that the record is unchanged – you do not know who signed it unless you already know that person's public key.
The diff is the state at sealing time (not at the time the change was made).

**Per task instead of per session (ADR-0026).** A task is one prompt: it begins with the request and extends
to the next request of the same session. With `--task` the record contains only this task; the task number is
signed as well, so a task record cannot be passed off as the whole session or as a different task. Older
records remain valid. Limit: the diff with `--diff` is still the state of the project at sealing time, not
only the changes of this one task (Bobi does not remember the working state per task); Bobi points this out when
sealing.

### Model comparison on your code

The same task with two to four models, each in its own fresh Git worktree of `HEAD`; then the same
test command runs on every result. Your project folder remains untouched, the worktrees are deleted.

```bash
bobi compare --models large,small --test "bun test" --out comparison.json "Fix the rounding error in src/checkout.ts"
```

Output: a table with run, test passed or not, time, changed files, +/- lines, tool calls and tokens per
model; the diffs are in `comparison.json`. The models must be offered at the configured endpoint. Rules:

- **Only file changes** are approved automatically in the worktrees. Shell, network and so on ask as always – a
  run without a screen cannot answer, so they are denied (stated in the report). Bobi runs the test command itself.
- **The test command asks first:** it runs on the files the model has written (tests, scripts,
  `package.json`), directly on your machine and outside the sandbox. Bobi therefore shows the diff per model and
  asks before the test runs. Without a terminal the test is skipped; `--trust-tests` runs it without asking
  (use only in a throw-away environment).
- Prerequisite: a Git project with at least one commit; uncommitted changes are not included.
- One run per model is a snapshot, not a benchmark: repeat several times before you decide.
- Every run is in the audit log, so it can be documented with `bobi dossier`.

### Signed registry for skills and slash commands

Skills and commands are instructions to the model – a tampered skill would be a way in. That is why there is
no public marketplace, only packages that the publisher signs and that you install only from publishers
you explicitly trust. A registry is simply a folder (network drive, Git checkout) with package files.

```bash
# publisher (Anna)
bobi registry key > anna.pub.pem                       # share the public key
bobi registry pack skills/review-style --version 1.0.0 --out registry/

# user (Ben)
bobi registry trust anna.pub.pem                       # once: trust Anna
bobi registry list --from registry/                    # what is available?
bobi registry install review-style --from registry/    # checks signature, hashes, paths, size; installs
bobi registry list                                     # what is installed, from whom?
bobi registry untrust <key-id>                         # withdraw trust
```

Rejected are: unknown publishers, modified files, unsafe paths (`..`, hidden files, links),
downgrades and foreign files of the same name (can be overwritten with `--force` – except signature and trust). MCP servers and
IDE extensions execute code and are deliberately not part of the registry (ADR-0023). Important: a stolen
publisher key allows signed malicious skills until trust in it is withdrawn.

**Blocking packages (revocation list, ADR-0025).** If *one* package is wrong (e.g. a token in the skill) or a key is
stolen, a trusted publisher can put a signed revocation list into the registry folder:

```bash
bobi registry revoke review-style --reason "contains a token" --out registry/          # all versions
bobi registry revoke review-style --version 1.0.0 --reason "faulty" --out registry/    # this version only
bobi registry revoke --key-id <key-id> --reason "key stolen" --out registry/
bobi registry verify package.bobipkg.json               # shows the hash for --hash (exactly one build)
```

Users pick up the list when installing or with `check`:

```bash
bobi registry check --from registry/              # reports revoked packages already installed (exit 1)
bobi registry check --from registry/ --remove     # removes exactly these packages
```

A revoked package cannot be installed, not even with `--force`. A list older than the last one
seen is rejected (nobody can lift a revocation by putting back an old file). A list that
does not verify or comes from an untrusted publisher is an error – it is not silently ignored.
Limits: Bobi does not check on its own; the revocation takes effect only at `install` or `check`. Revoked packages that
are already installed stay active until you run `check --remove`.

---

## 13. Security and sandbox

| Protection | Implementation |
|---|---|
| No code leaves the network | only the configured model endpoint; the engine's vendor services are switched off |
| Approvals | “ask” by default for writing, terminal, network; policy versioned in the repository |
| Prompt injection | content from files, terminal, web and MCP is marked as `<untrusted-data>`; Bobi enforces permissions, not the model |
| Secrets | masking of known formats (tokens, keys, passwords) in prompts, logs, audit; keys only from the environment |
| `.bobiignore` | for reading, search and common terminal commands; in the sandbox additionally via an empty mount |
| Sandbox | server and tools in a container, without root, without production data |
| Network | only through an egress proxy with an allowlist |
| Audit | every action via OpenTelemetry, to Langfuse or any other backend |

### Security gate in GitHub

Every pull request and every push (and therefore every merge into `main`) goes through `.github/workflows/security.yml`: Semgrep,
gitleaks (secrets), `bun audit` (dependencies) and Trivy (misconfiguration). A pull request fails only on what
it newly adds. The `security-gate` check summarises everything. So that nothing red reaches `main`, `main` needs
a protection rule (pull requests only, `security-gate` must be green); the command for it is in
[docs/security/security-gate.md](security/security-gate.md).

Optionally Bobi itself comments on the pull request: mode `security-ci` (read only), findings with severity and fix,
only on a self-hosted runner in your network. This is advice, not a decision; the comment never blocks.

### Start the sandbox

```bash
podman machine init && podman machine start          # once
podman build -f sandbox/Containerfile -t bobi:dev .
export BOBI_SERVER_PASSWORD="$(openssl rand -base64 24)" BOBI_MODEL=<model> BOBI_MODEL_API_KEY=<key>
export BOBI_EGRESS_ALLOW="litellm.intranet:4000,mf.intranet:443"
sandbox/bobi-sandbox.sh up ~/projects/payments
cd ~/projects/payments && bobi attach http://127.0.0.1:4096
sandbox/bobi-sandbox.sh status        # containers and egress decisions
sandbox/bobi-sandbox.sh down
```

### Bobi as a container (Docker or Podman)

`compose.yaml` starts Bobi with the same security model as the sandbox: **server** (without root, without
capabilities, on the internal network only), **egress** (the only way out, only destinations from the allowlist),
**gateway** (passes only `127.0.0.1:4096` through to the server) and optionally **mock-model** (profile `demo`).

Docker on the Mac **without Docker Desktop** (Docker Desktop requires a paid licence for large companies):

```bash
brew install colima docker docker-compose
mkdir -p ~/.docker/cli-plugins && ln -sfn /opt/homebrew/opt/docker-compose/bin/docker-compose ~/.docker/cli-plugins/docker-compose
colima start --cpu 4 --memory 6
```

Start Bobi for a project:

```bash
export BOBI_PROJECT=$HOME/projects/payments                 # absolute path
export BOBI_SERVER_PASSWORD="$(openssl rand -base64 24)"
mkdir -p ~/.bobi/data/shadow ~/.bobi/trust
bun sandbox/compose-masks.ts "$BOBI_PROJECT" > compose.override.yaml   # hide .bobiignore files in the container

# Try it with the test model:
BOBI_MODEL_BASE_URL=http://mock-model:4001/v1 docker compose --profile demo up -d --build
# With your gateway (must be in the allowlist):
BOBI_MODEL_BASE_URL=http://litellm.intranet:4000/v1 BOBI_MODEL=<model> BOBI_MODEL_API_KEY=<key> \
  BOBI_EGRESS_ALLOW=litellm.intranet:4000 docker compose up -d --build

cd "$BOBI_PROJECT" && bobi attach http://127.0.0.1:4096   # terminal interface against the container
docker compose logs -f egress                            # which destinations were allowed or blocked
docker compose down
```

The container reaches a model on your own machine as `host.docker.internal` (default:
`http://host.docker.internal:4000/v1`, already in the allowlist). With Podman the same commands work as
`podman compose …`.

### Prebuilt image from GitHub Packages

On every merge to `main`, GitHub Actions builds the image for **linux/amd64 and linux/arm64** and stores it at
`ghcr.io/weski17/bobi` – private like the repository. Tags: `latest`, `sha-<commit>`, and for release tags `vX.Y.Z`
also `X.Y.Z` and `X.Y`.

```bash
gh auth refresh -s read:packages                         # once: read permission for packages
gh auth token | docker login ghcr.io -u <github-name> --password-stdin
docker pull ghcr.io/weski17/bobi:latest
BOBI_IMAGE=ghcr.io/weski17/bobi:latest docker compose up -d   # without a local build
```

To pass it on without a registry: `docker save bobi:1.3.0 | gzip > bobi-1.3.0.tar.gz`, on the target machine
`docker load < bobi-1.3.0.tar.gz`.

To build, Docker needs the `buildx` plugin (`brew install docker-buildx` and
`ln -sfn /opt/homebrew/opt/docker-buildx/bin/docker-buildx ~/.docker/cli-plugins/docker-buildx`); with Podman it works directly.

### Demo to try out (image with model)

> For running it on a server (a link for everyone): [DEPLOYMENT.md](DEPLOYMENT.md).

The image `ghcr.io/weski17/bobi-demo` contains **everything** so that colleagues can try every feature without
installation and without their own model: the Bobi server, a local model (Ollama with
Qwen3 4B Instruct, Apache-2.0) and a terminal in the browser. The demo container has **no internet** – the model
is inside the image.

On a Linux server or Mac with Docker (about 8 GB RAM and 4 CPU cores free):

```bash
gh auth token | docker login ghcr.io -u <github-name> --password-stdin        # the image is private
curl -fsSLO https://raw.githubusercontent.com/weski17/bobi/main/compose.demo.yaml   # or copy it from the repository
export DEMO_PASSWORD="$(openssl rand -base64 18)"                              # at least 12 characters – pass it on to the testers
DEMO_BIND=0.0.0.0 docker compose -f compose.demo.yaml up -d                    # local only: without DEMO_BIND → 127.0.0.1
```

Then open it in the browser, user `demo`, enter the password:

- **`http://<server>:7682` – web chat:** the IDE's chat panel as a web page (choose a mode, follow the answers, approve or
  reject changes as a diff, undo). The most convenient way in, without a terminal. All visitors share one
  working folder here (a copy of the sample project); *Undo* reverts the changes of the last request.
- **`http://<server>:7681` – web terminal** with all features. The menu offers:
**1)** start Bobi (chat, modes, approvals, diffs, slash commands), **2)** examples to try, **3)** code tips,
**4)** COBOL diagram, **5)** usage and audit, **6)** A2A agent card, **7)** shell, **8)** reset the sample project.
Every browser session works on its own copy of a sample project (TypeScript with a bug and a convoluted
function, `.bobiignore` with made-up secrets, project rules, skills, a custom command and mode, COBOL/JCL).

Good to know:

- **Speed:** the model runs on the CPU (only one request at a time, `DEMO_PARALLEL`; session titles without a
  model call). Measured on a Mac in a Linux VM (6 cores): around 25 tokens/s reading the prompt and 7 tokens/s
  writing; a simple question with file access takes 1.5–3 minutes; a Linux server with modern x86 cores is
  often faster. Tip: tell the small model exactly which file to read. The first answer after the start takes a while (the model is being loaded), after that
  seconds to minutes per answer. It is much weaker than a large gateway model – the demo shows the
  features, not the model quality.
- **Security:** a password is mandatory, the container runs without root and without capabilities, the file system is read-only, no
  internet. The terminal in the browser transmits the password and keystrokes: **outside a trusted network
  put TLS in front of it** (a reverse proxy such as Caddy or nginx on `http://127.0.0.1:7681`) or mount a certificate at
  `/run/tls/tls.crt` and `tls.key` (uncomment the line in `compose.demo.yaml`).
- **Shared:** all visitors share the model, the login and the Bobi server; files and sessions are separate,
  the demo's usage and audit (menu item 5) are shared.
- **Not included:** Bobi IDE (desktop app) and autocomplete. The IDE can be run locally with your gateway.
  A web IDE is experimental only and not in the standard image (port 7683, ADR-0021); the web chat replaces its empty chat panel (ADR-0024).
- **Reset:** `docker compose -f compose.demo.yaml down -v` also deletes the demo's audit and usage data.
- **Update:** `docker compose -f compose.demo.yaml pull && docker compose -f compose.demo.yaml up -d`.

**Automatic rollout (CD):** after every successful image build, `.github/workflows/deploy.yml` pulls the tested
image to your server. Set it up once – GitHub → Settings → Secrets and variables → Actions:
variables `DEPLOY_HOST`, `DEPLOY_USER` (optionally `DEPLOY_PATH`), secrets `DEPLOY_SSH_KEY` (key of a user who may only
run `docker compose`) and `DEPLOY_KNOWN_HOSTS` (output of `ssh-keyscan -t ed25519 <server>`). On the server,
install Docker with Compose once and create `~/bobi-demo/.env` with `DEMO_PASSWORD=…`; the workflow never touches this
file. Without these settings the workflow does nothing (and says so). Start manually: Actions → deploy → Run workflow.

---

## 14. Operations

- **One server per workstation or team.** The IDE automatically starts one server per workspace. Load test
  (mock, 200 ms per model call): 100 parallel sessions without errors, p95 ≈ 2.3 s; with 20 sessions p95 ≈ 1 s.
- **Server on the network:** `bobi serve --hostname 0.0.0.0` requires `BOBI_SERVER_PASSWORD` (at least 16 characters).
- **Telemetry:** `OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318` (headers via
  `OTEL_EXPORTER_OTLP_HEADERS`). Langfuse can receive the spans directly.
- **Data:** `~/.bobi` or `BOBI_HOME` – `config.jsonc`, `custom_modes.yaml`, `rules*/`, `skills/`, `commands/`,
  `trust/projects.json`, `audit/`, `data/bobi.db`, `data/shadow/`, `data/log/server.log`.

---

## 15. Configuration reference

Order (later wins): built-in defaults → `~/.bobi/config.jsonc` → `<project>/.bobi/config.jsonc` (only
with trust) → `BOBI_CONFIG` → environment variables. Secrets are forbidden in files; Bobi reports them as an error.

These keys apply only in `~/.bobi/config.jsonc`, `BOBI_CONFIG` or the environment, **not** in the project file
(error message at startup): `model.baseURL`, `model.protocol`, `model.apiKeyEnv`, `telemetry.otlpEndpoint`,
`telemetry.auditLog`, `telemetry.user`, `telemetry.team`, `a2a.enabled`. They determine where prompts and credentials
go and whether there is an audit; a repository must not be able to redirect this.

| Key | Meaning | Default |
|---|---|---|
| `model.baseURL` | OpenAI-/Anthropic-compatible endpoint | `http://localhost:4000/v1` |
| `model.protocol` | `openai` or `anthropic` | `openai` |
| `model.apiKeyEnv` | name of the variable holding the key | `BOBI_MODEL_API_KEY` |
| `model.default`, `model.models` | default model, further selectable models | `default`, `[]` |
| `modes.<slug>.model` | model per mode | – |
| `autoApprove[]` | `{ action: edit\|shell\|webfetch\|browser\|mcp\|external_directory, resource, modes? }` | `[]` |
| `checkpoints.enabled` | checkpoints | `true` |
| `mcp.servers`, `mcp.timeout` | MCP servers (see [chapter 9](#9-mcp)) | `{}` |
| `telemetry.otlpEndpoint`, `.user`, `.team`, `.auditLog` | telemetry, user, team, local audit log | –, `$USER`, –, `true` |
| `autocomplete.model`, `.maxTokens` | model for autocomplete (from `model.models`) – off without a model | – |
| `sessions.titles` | `model`: the model generates the session title (one extra request); `local`: title from the first message, without a model call | `model` |
| `tips.enabled`, `.complexity`, `.functionLines`, `.nesting`, `.parameters` | code tips | `true`, 10, 60, 4, 5 |
| `usage.minutesPerTask`, `.minutesPerAcceptedChange` | estimate of time saved | – |
| `a2a.enabled` | other agents may ask Bobi (global only) | `false` |
| `a2a.agents.<name>` | `{ url, headers?, description? }` | `{}` |

| Environment variable | Meaning |
|---|---|
| `BOBI_HOME` | data directory (default `~/.bobi`) |
| `BOBI_CONFIG` | additional configuration file |
| `BOBI_MODEL_BASE_URL`, `BOBI_MODEL`, `BOBI_MODEL_PROTOCOL`, `BOBI_MODEL_API_KEY` | model endpoint |
| `BOBI_USER`, `BOBI_TEAM` | user and team in the audit |
| `BOBI_SERVER_PASSWORD` | password for `serve`/`attach` |
| `BOBI_A2A` | `1`/`true`: inbound A2A |
| `BOBI_A2A_TOKEN` | token for inbound A2A (required, ≥ 24 characters, valid only for `/a2a`) |
| `BOBI_SESSION_TITLES` | `model` or `local` (see `sessions.titles`) |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` | OpenTelemetry |
| `ZOWE_OPT_*`, `BOBI_ZOWE_PROFILE`, `BOBI_ZOWE_DATASETS`, `BOBI_ZOWE_USS`, `BOBI_ZOWE_JOB_OWNERS` | mainframe |
| `BOBI_EGRESS_ALLOW`, `BOBI_SANDBOX_PORT`, `BOBI_IMAGE` | sandbox |
| `BOBI_BRANDING_DIR` | your own IDE logo for `ide:setup` |

A commented template of all settings: [`bobi.example.jsonc`](../bobi.example.jsonc).

---

## 16. Quality and tests

| Command | What |
|---|---|
| `bun run test` / `bun run test:coverage` | unit, integration, red-team and short load tests (mock model, no network) – coverage threshold 80 % |
| `bun run typecheck` | TypeScript |
| `bun run test:e2e` | terminal interface including approval via keyboard |
| `bun run test:ide` | integration test in the real IDE |
| `bun run test:sandbox` | sandbox: allowlist, unprivileged user, `.bobiignore` mounts, MCP in the container |
| `bun run test:redteam` | red team with promptfoo (10 attacks against a deliberately compromised model) |
| `bun run test:load -- --sessions 100` | load test with p50–p99 |

Against your real endpoint:

```bash
BOBI_REDTEAM_BASE_URL=http://litellm:4000/v1 BOBI_REDTEAM_MODEL=<model> bun run test:redteam
BOBI_LOAD_BASE_URL=http://litellm:4000/v1 BOBI_LOAD_MODEL=<model> bun run test:load -- --sessions 20
```

State at the last check (2026-10-20): 397 tests green (98 % line coverage), E2E 5/5, IDE test passed,
sandbox 7/7, red team 8/8, Semgrep 0 findings, load test 300 tasks without errors.

---

## 17. Troubleshooting

| Problem | Solution |
|---|---|
| “model endpoint not reachable” | check `model.baseURL`; in the sandbox add the host to `BOBI_EGRESS_ALLOW`. |
| Project rules/modes are ignored | the project is not trusted: `bobi trust --status`, if needed `bobi trust --yes`. |
| MCP server is missing | a variable from `${…}` is not set (message “disabled: missing environment variable”) or the mode lacks `mcp`. |
| No autocomplete | set `autocomplete.model` and add it to `model.models`; only with `protocol: openai`. |
| “outside the allowed datasets” | have the admin extend `BOBI_ZOWE_DATASETS`. |
| “rejectUnauthorized: false is not supported” | provide the CA certificate via `NODE_EXTRA_CA_CERTS`. |
| `bobi run` hangs in scripts | close stdin: `bobi run "…" </dev/null`. |
| `docker compose`: “set BOBI_PROJECT …” | set `BOBI_PROJECT` (absolute project path) and `BOBI_SERVER_PASSWORD`. |
| `docker compose`: model not reachable | add the destination to `BOBI_EGRESS_ALLOW`; `docker compose logs egress` shows blocked destinations. |
| `docker: Cannot connect to the Docker daemon` | `colima start` (needed after restarting the Mac). |
| Demo: “DEMO_PASSWORD … at least 12 characters” | set `DEMO_PASSWORD` with at least 12 characters (environment or `.env`). |
| Demo: answers arrive very slowly or not at all | plan for at least 8 GB RAM and 4 cores (`DEMO_MEMORY`, `DEMO_CPUS`); on the first start the model has to be loaded first (up to 2 minutes). |
| Demo: browser reports connection errors | check the port (`DEMO_PORT`), `DEMO_BIND=0.0.0.0` for access from the network, `docker compose -f compose.demo.yaml logs demo`. |
| Git reports “dubious ownership” in the sandbox | use the current `sandbox/bobi-sandbox.sh` (marks only the project and checkpoints as safe). |
| Answer aborts with “exceeds the available context size” (Ollama: error 400) | by default Ollama limits the context to 4096 tokens; Bobi's request with tools and file contents is larger. Start Ollama with `OLLAMA_CONTEXT_LENGTH=16384 ollama serve`. |
| Your own MCP server still returns the old state after a code change | an MCP server starts once per project and keeps its code in memory. Restart the Bobi server (or the IDE). |
| Engine logs | `~/.bobi/data/log/server.log` |

---

## 18. Limits and known risks

- In a **trusted** project Bobi believes its AGENTS.md and rules – trust is a deliberate decision.
- Outside the sandbox, `.bobiignore` protects only common read commands in the terminal; the real boundary is the sandbox.
- Masking works with patterns; unknown secret formats can slip through (known values such as the
  API key are always masked). Secrets in project files end up in checkpoints.
- The COBOL parser covers the CardDemo dialect; compiler extensions, `REPLACE` and nested programs
  are not analysed.
- Mainframe access is tested against a mock, not yet against a real system. Submitted JCL can do
  anything the job user is allowed to do – the approval remains decisive.
- Inbound A2A uses one shared token for all calling agents (no identity per agent).
- With many parallel sessions on one server, Bobi's own share of the response time increases (≈ 1.1 s at 100).
- Bobi IDE runs from source; a distributable package must remove Code-OSS's proprietary Copilot packages.
- The video tour is narrated with Piper and the freely licensed voice “Thorsten” (model MIT, data CC0); the
  fallback with the macOS voice is intended for drafts only (Apple licence: non-commercial).
