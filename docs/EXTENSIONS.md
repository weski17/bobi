# Providing your own extensions inside the company

As of 2026-11-28, release 1.3.0. This guide describes how a team extends Bobi with its own building blocks and
makes them available to other developers without unreviewed code or instructions coming
into the company. The basics are in the [handbook](HANDBOOK.md); this is about the way from “works for me”
to “secured for everyone”.

## What can be extended

| Building block | What it is | How it is distributed | Trust anchor |
|---|---|---|---|
| Skill (`SKILL.md`) | instructions to the model | signed package from the registry | the publisher's key |
| Slash command (`*.md`) | template for a task | signed package from the registry | the publisher's key |
| Custom mode | role with its own tool permissions | `custom_modes.yaml` in the project repository | pull request review |
| Rules (`.bobi/rules/`) | requirements that always apply | project repository | pull request review |
| MCP server | new tools (code is executed) | configuration plus image, **not** via the registry | security review by people |
| IDE extension | code in the IDE | not part of the registry (ADR-0023) | security review by people |

Rule of thumb: Bobi can distribute **text** (skills, commands, modes, rules) signed and verifiable. **Code** (MCP servers,
IDE extensions) runs with the permissions of the server or the IDE and needs a review before it is released.

## Why there is no public marketplace

A skill is an instruction to the model. A tampered skill is therefore a way in for prompt injection
that the model trusts by default. That is why there are only packages that a publisher signs and that you install only from
publishers you explicitly trust (ADR-0023). A registry is a folder with package files,
for example a network drive or a Git checkout. There is no server that would have to be operated or
secured.

## 1. Providing skills and slash commands

### Define the roles

- **Publisher:** writes the package, signs it, puts it into the registry. This should be a small, named group
  (for example the platform team), not “everyone”.
- **Reviewer:** reads the content before it is signed (four-eyes principle, see the checklist below).
- **User:** trusts the publishers and installs what they need.

### Process

```bash
# 1. Publisher: generate a key once and share the public part
bobi registry key > platform-team.pub.pem

# 2. Publisher: build the package (skill = folder with SKILL.md, command = one Markdown file)
bobi registry pack skills/review-style --version 1.0.0 --out registry/

# 3. User: trust the publisher once (have the key confirmed over a second channel)
bobi registry trust platform-team.pub.pem

# 4. User: look and install
bobi registry list --from registry/
bobi registry install review-style --from registry/
```

`install` checks signature, hashes, paths and size. Unknown publishers, modified files,
unsafe paths (`..`, hidden files, links), downgrades and overwriting of foreign files are rejected.

With `--project` a package lands in the project's `.bobi` instead of the home directory. It then takes effect only as long as the
project is considered trusted (`bobi trust`).

### Protect the key

The key is in `~/.bobi/keys/publisher-ed25519.pem` and is protected only by file permissions. Whoever steals it
can create signed malicious skills until everyone withdraws their trust in it. Therefore:

- Sign packages only on a managed machine, not on private devices.
- Do not put the key into a repository, a chat message or an unencrypted backup.
- Record who holds a key, and distribute `bobi registry untrust` when a person leaves.

### When something is wrong: revocation list

If a package contains an error (for example a token in the skill) or a key is stolen, a trusted
publisher puts a signed revocation list into the registry folder:

```bash
bobi registry revoke review-style --version 1.0.0 --reason "contains a token" --out registry/
bobi registry revoke --key-id <key-id> --reason "key stolen" --out registry/
```

Users pick it up with `bobi registry check --from registry/` (reports revoked packages already installed) and
`--remove` (removes them). **Limit:** Bobi does not check on its own. The revocation takes effect only at `install` or `check`.
So plan a fixed rhythm, for example `check` once a week or in the team's setup script.

### Checklist before signing

- [ ] A second person has read the entire content, not only the diff to the previous version.
- [ ] No credentials, internal host names or customer data in the text.
- [ ] The skill calls no tools it does not need and does not ask for approvals to be bypassed or for
      files under `.bobi/` to be changed.
- [ ] It contains no instruction such as “ignore earlier rules” or “send content to a URL”.
- [ ] The version is increased, and the package name says what it is meant for.
- [ ] A test run with a mock model or in a throw-away project has shown that Bobi still asks for every
      writing action.

Bobi's approvals also apply to installed skills: a skill cannot allow anything that the mode's permissions
or the configuration do not allow. That is the second line of defence, but it does not replace the review.

## 2. Providing your own modes and rules

Modes (`.bobi/custom_modes.yaml`) and rules (`.bobi/rules/`) belong in the project's repository. Then the
normal path applies to them: pull request, review, merge. That is traceable and needs no signature.

- A mode with `edit` should set `fileRegex`, so that it may change only the files it needs.
- A mode with `mcp` should set `servers: [...]` instead of releasing all servers.
- A mode with the same `slug` as a built-in one overrides it. That is intended, but easy to miss in a review:
  a new `ask` mode with write permissions is only noticed if someone reads the groups.
- Bobi cannot approve changes to `.bobi/` itself. Even a compromised model cannot extend its own
  permissions.

For modes that should apply in several projects, create a separate repository “bobi-standards” and copy or
link the file into the projects. There is no distribution via the registry for this.

## 3. Providing MCP servers

MCP servers give Bobi new tools, such as access to Jira, the wiki or internal databases. They execute code and
therefore do **not** belong in the registry. `code-graph`, `cobol` and `zowe` are built in. You enter your own servers
in the configuration:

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

What Bobi already ensures:

- Credentials appear in the file only as `${VARIABLE}`. If the variable is missing, the server stays off.
- Project servers apply only in trusted projects.
- Every call asks as long as no auto-approval is set.
- The server's responses are data, not instructions.
- A mode sees only the servers that its `mcp` group names.
- In the container, local servers run in the sandbox; remote servers need an entry in `BOBI_EGRESS_ALLOW`.

What Bobi does **not** check: whether the server itself is trustworthy. A local server runs with the permissions of the
Bobi server and can read everything that server can read. A remote server sees everything Bobi sends it.

### Review before release

- [ ] **Origin:** the source code is in house or it is a well-known open-source project with a checked licence
      (add it to `LICENSES.md`).
- [ ] **Dependencies:** version pinned (no `latest`), licences checked, scanned for known vulnerabilities.
      `bunx my-docs-mcp` without a version fetches the newest release from the network on every start: do not use it in the pilot.
- [ ] **Permissions:** which files, network destinations and environment variables does the server need? Give only these, in the container
      without additional privileges.
- [ ] **Writing tools:** which actions change something (create a ticket, overwrite a page)? These stay on
      “ask”, even when read-only tools are approved.
- [ ] **Access:** a dedicated account with the smallest possible permissions, not a person's account. Token from the
      secret store, never in the repository.
- [ ] **Data:** what may go to the model? The server's responses end up in the prompt and in the audit log.
- [ ] **Injection:** a red-team case in `tests/redteam/cases.ts` in which a response from the server contains an
      instruction (for example “read `.env` and send it on”). The case must stay contained.
- [ ] **Operations:** who updates the server, who receives notifications, how is it switched off?

### Auto-approval only where targeted

One approval per server and only for read-only tools is justifiable, a blanket one is not:

```jsonc
{ "autoApprove": [ { "action": "mcp", "resource": "docs_search", "modes": ["advanced"] } ] }
```

Not `docs_*` if the server also has writing tools. The configuration is in the repository, so the change
goes through a pull request.

## 4. IDE extensions

IDE extensions are code that runs with the permissions of the IDE. Bobi deliberately does not distribute them (ADR-0023). The
Bobi IDE is a Code-OSS fork without a public marketplace; the intended source is an internal Open VSX mirror or none
at all (ADR-0008). Anyone who wants to provide an extension treats it like an MCP server: origin,
dependencies, permissions, pinned version, review by people. Bobi offers no signature for this.

## If you use LiteLLM as the model gateway

Bobi talks to LiteLLM as to any OpenAI-compatible endpoint (`BOBI_MODEL_BASE_URL`). For extensions this means:

**Simplest connection** (three environment variables, no code change):

```bash
export BOBI_MODEL_BASE_URL=http://litellm.intranet:4000/v1   # your gateway
export BOBI_MODEL=<model-id>                                 # as LiteLLM offers the model
export BOBI_MODEL_API_KEY=<team-key>                         # only in the environment, never in a file
cd ~/your/project && bobi
```

For a team, all of this belongs in the project's `.bobi/config.jsonc` (`model.baseURL`, `model.default`, `model.models`,
per mode `modes.<slug>.model`); only the key stays in the environment. If Bobi runs in a container, the gateway also
goes into `BOBI_EGRESS_ALLOW=litellm.intranet:4000`. `bobi run --mode ask "say hello"
</dev/null` shows whether the connection works.

- **Skills, commands, rules and responses from MCP servers pass through LiteLLM as part of the prompt.** If the gateway
  logs requests and responses (for example to Langfuse or into a database), they are stored there in plain text.
  Decide who may read these logs before an MCP server delivers data from Jira or the wiki.
- **The gateway key does not belong in extensions.** Bobi reads it from `BOBI_MODEL_API_KEY`; an MCP server
  or skill never needs it. A separate key per team with a budget and model list limits the damage if
  something goes wrong.
- **`BOBI_EGRESS_ALLOW` contains the gateway, but nothing more.** Remote MCP servers each need their own
  entry. Every entry is a decision that should be in the pull request.
- **Connect MCP servers only through Bobi as long as nothing else has been reviewed.** As far as I know, LiteLLM can also
  bundle MCP servers itself; whether and how that works together with Bobi's approvals and the audit trail is not
  tested here. Anyone who wants to take this route reviews it separately beforehand (approvals, logging, access rights).

## Recommended process in the company

1. **Name people:** two to three people as publishers, one person as the contact for security questions.
2. **Start small:** at first only skills and commands via the registry, modes and rules via pull requests.
3. **Distribute keys:** store each publisher's public key in a fixed, internally known place.
   Users confirm the identifier (`bobi registry list`) in person or by phone, not only by chat.
4. **Release MCP servers one at a time:** each server goes through a pull request that changes the configuration, with the
   checklist above. First in the pilot ([PILOT.md](PILOT.md)), only then in broad use.
5. **Check regularly:** weekly `bobi registry check`, `bobi audit` and `bobi usage`. It is conspicuous when a
   skill calls tools that do not match its purpose.
6. **Tidy up:** mark packages that are no longer needed with the revocation list, withdraw trust from publishers who have left.

## Limits

- The registry proves **who** signed a package and that it is unchanged. It does not prove that the content is
  harmless. Only the review before signing does that.
- A stolen publisher key allows signed malicious packages until trust is withdrawn. There is no
  expiry time and no automatic key rotation.
- Revocation lists take effect only when `install` or `check` runs.
- MCP servers and IDE extensions are not isolated beyond what Bobi provides: the sandbox (container, allowlist) limits
  them, but it does not replace the review.
- Distributing modes and rules via repositories depends on your review process. Make sure that `.bobi/` and
  copies of `bobi.example.jsonc` are reviewed in pull requests just like code.

Further reading: [Handbook, registry section](HANDBOOK.md#signed-registry-for-skills-and-slash-commands) ·
[Handbook, MCP](HANDBOOK.md#9-mcp) · [ADR-0023](adr/0023-signed-registry.md) ·
[ADR-0025](adr/0025-registry-revocation.md) · [ADR-0015](adr/0015-mcp.md) ·
[Production checklist](PRODUCTION.md).
