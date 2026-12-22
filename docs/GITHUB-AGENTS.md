# Using Bobi in GitHub (having pull requests reviewed)

Bobi can be used as a reviewer in GitHub Actions. This document describes what already runs in the repository and how
your company sets up the model-based review itself. **The model-based part is not built and not tested here** –
it depends on your model and your runner.

## 1. Already running: code tips as a pull request check (without a model)

`.github/workflows/ci.yml`, job `tips`: on every pull request

```bash
bobi tips --since "origin/<target-branch>" --fail-on warning
```

The PR turns red when it adds **new** warnings (functions that are too complex or too long, anti-patterns). Existing findings
do not block. Limits and thresholds: [HANDBOOK.md](HANDBOOK.md#8-code-tips).

## 1b. Already running: security gate (without a model) and security agent (with a model, advisory)

`.github/workflows/security.yml`: on every pull request and every push, Semgrep, gitleaks, `bun audit` and Trivy run; the
`security-gate` check is green only when all of them are green. A pull request fails only on what it **newly** adds.
The `security-agent` job (mode `security-ci`, read only) comments on the pull request and never blocks; it runs only on
a self-hosted runner with the labels `self-hosted, bobi-model` and the variable `BOBI_SECURITY_AGENT=true`.
Details, the protection rule for `main` and what to do on red: [security/security-gate.md](security/security-gate.md).

## 2. For your company: review with a model on a self-hosted runner

The model is on the company network; GitHub's own runners cannot reach it. Hence a **self-hosted runner** in the same network
(GitHub → Settings → Actions → Runners), with Bobi and Bun installed and `BOBI_MODEL_BASE_URL` pointing to your gateway
(key as a secret, never in the repository).

Skeleton (adapt it, then **try it out in a test repository**):

```yaml
name: bobi-review
on:
  pull_request:
    types: [labeled]          # only when someone sets the label "bobi-review" – no automatic run for third-party PRs
permissions:
  contents: read
  pull-requests: write
jobs:
  review:
    if: github.event.label.name == 'bobi-review' && github.event.pull_request.head.repo.full_name == github.repository
    runs-on: [self-hosted, bobi]
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: Review
        env:
          BOBI_MODEL_BASE_URL: ${{ vars.BOBI_MODEL_BASE_URL }}
          BOBI_MODEL: ${{ vars.BOBI_MODEL }}
          BOBI_MODEL_API_KEY: ${{ secrets.BOBI_MODEL_API_KEY }}
          BOBI_USER: github-actions
        run: |
          bobi --trust run --mode security "Review the changes of this pull request against ${{ github.base_ref }} (git diff origin/${{ github.base_ref }}...HEAD). Name only concrete problems with file and line." > review.md
      - name: Comment
        env: { GH_TOKEN: "${{ secrets.GITHUB_TOKEN }}" }
        run: gh pr comment ${{ github.event.pull_request.number }} --body-file review.md
```

What you have to watch out for:

- **Own branches only, on request only.** A PR from a fork could hide instructions in the code (prompt injection).
  Bobi treats file content as data, but the runner has access to your network – so the run must not start automatically for outsiders.
- **Read-only modes.** `security` and `ask` change nothing. A run without a screen cannot answer approvals; writing
  actions are denied. Changes (mode `code`) would need a deliberate auto-approval, only in a throw-away branch.
- **`--trust`** trusts the repository's rules and modes (AGENTS.md, `.bobi/`). That is fine for your own branches,
  not for third-party code.
- **Evidence:** afterwards upload `bobi dossier --out dossier.json --diff --test "<test-command>"` as a build artifact; `bobi dossier verify`
  checks it later.
- **Quality:** depends on the model. The demo's model is too weak for this.
