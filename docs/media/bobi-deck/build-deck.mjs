#!/usr/bin/env node
// Builds the Bobi deck (bobi-deck.pptx) in the look of the feature video, plus an optional HTML/PNG preview.
//   node assets.mjs                  once: background, logo, wordmark (Chromium)
//   node build-deck.mjs              writes bobi-deck.pptx
//   node build-deck.mjs --preview    also renders every slide to preview/NN.png and reports text that does not fit
// pptxgenjs (MIT) is installed outside the repository: `npm install --prefix ~/.cache/bobi-deck pptxgenjs` (or DECK_HOME).
// Every statement on the slides is taken from the repository (docs/STATUS.md, README, ADRs, handbook) or from real runs
// (screens/ and terminal/ are captured by capture-screens.mjs and capture-terminal.sh).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { C, MONO, SANS, ellipse, image, loadPptx, newSlide, previewHtml, rect, slides, text, writePptx } from "./lib.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const assets = path.join(here, "assets")
const screens = path.join(here, "screens")
const TOTAL = 20
const L = 0.83
const CW = 11.67

// ---------------------------------------------------------------------------------------------------------------------
// building blocks
// ---------------------------------------------------------------------------------------------------------------------
let page = 0
function header(kicker, title, accentWord) {
  page++
  text(L, 0.42, 9, 0.35, kicker.toUpperCase(), { size: 14, bold: true, color: C.accent, spacing: 3 })
  text(10.2, 0.42, 2.3, 0.35, `${String(page).padStart(2, "0")} / ${TOTAL}`, { size: 14, color: C.muted, align: "right" })
  const parts = accentWord && title.includes(accentWord) ? title.split(accentWord) : [title]
  const runs = parts.length === 2 ? [{ t: parts[0] }, { t: accentWord, c: C.accent }, { t: parts[1] }] : [{ t: title }]
  text(L, 0.78, CW, 0.8, [runs], { size: 36, bold: true })
}

/** A card with a coloured title and a short text. */
function card(x, y, w, h, title, body, color = C.accent, o = {}) {
  rect(x, y, w, h)
  const size = o.titleSize ?? 22
  const bodyY = size === 20 ? 0.68 : 0.78
  text(x + 0.3, y + 0.2, w - 0.6, 0.45, title, { size, bold: true, color })
  text(x + 0.3, y + bodyY, w - 0.6, h - bodyY - 0.12, body, { size: 18, color: C.muted, after: 4 })
}

function chip(x, y, w, label, color = C.text, o = {}) {
  rect(x, y, w, o.h ?? 0.5, { fill: "0F1832", line: o.line ?? C.line, r: 0.25 })
  text(x, y, w, o.h ?? 0.5, label, { size: o.size ?? 18, bold: true, color, align: "center", valign: "middle" })
}

function badge(x, y, n, color = C.accent, d = 0.5) {
  ellipse(x, y, d, d, { fill: color })
  text(x, y, d, d, String(n), { size: 20, bold: true, color: C.bg, align: "center", valign: "middle" })
}

const readTerm = (name) => readFileSync(path.join(here, "terminal", `${name}.txt`), "utf8").replace(/\s+$/, "").split("\n")
/** Long identifiers are shortened with an ellipsis so a line fits the slide; nothing else is changed. */
const short = (line) =>
  line
    .replace(/ses_[A-Za-z0-9]{8,}/g, (m) => `${m.slice(0, 8)}…`)
    .replace(/\b[0-9a-f]{64}\b/g, (m) => `${m.slice(0, 8)}…`)
    .replace(/\b[0-9a-f]{16}\b/g, (m) => `${m.slice(0, 4)}…`)

function termRuns(line) {
  if (line.startsWith("$ ")) return [{ t: "$ ", c: C.muted }, { t: line.slice(2), c: C.text, b: true }]
  if (/^BROKEN|refused|is revoked/.test(line)) return [{ t: line, c: C.red, b: true }]
  if (/^REVOKED|warning \[/.test(line)) return [{ t: line, c: C.warn }]
  if (/^intact|^installed|^trusted|^\s+removed|^no revoked|^reg\/.*\.bobipkg|^reg\/revocations/.test(line)) return [{ t: line, c: C.green }]
  if (line.startsWith("bobi:") || line.startsWith("# ")) return [{ t: line, c: C.muted }]
  return [{ t: line, c: C.code }]
}

/** A terminal window; `lines` are real output lines (use "" for a blank line). Returns its height. */
function terminal(x, y, w, title, lines, o = {}) {
  const size = o.size ?? 18
  const cpl = Math.floor((w - 0.6) / ((size * 0.6) / 72))
  const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / cpl)), 0)
  const h = o.h ?? 0.45 + 0.3 + rows * ((size * 1.15) / 72) + 0.1
  rect(x, y, w, h, { fill: C.panel2, line: C.line, r: 0.12 })
  rect(x + 0.02, y + 0.02, w - 0.04, 0.4, { fill: C.bar, line: null, r: 0.1 })
  rect(x + 0.02, y + 0.22, w - 0.04, 0.2, { fill: C.bar, line: null, r: 0 })
  rect(x + 0.02, y + 0.42, w - 0.04, 0.012, { fill: C.line, line: null, r: 0 })
  ;[0, 1, 2].forEach((i) => ellipse(x + 0.22 + i * 0.2, y + 0.15, 0.11, 0.11, { fill: "39466F" }))
  text(x + 1.0, y + 0.08, w - 1.3, 0.3, title, { size: 14, color: C.muted })
  text(
    x + 0.3,
    y + 0.6,
    w - 0.6,
    h - 0.62,
    lines.map((l) => ({ runs: termRuns(short(l)).map((r) => ({ ...r, f: MONO })) })),
    { size },
  )
  return h
}

const pngSize = (file) => {
  const b = readFileSync(file)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

/** A real screenshot in a frame, as large as fits into the box (boxW x boxH), top-left aligned. Returns the drawn height. */
function shot(name, x, y, boxW, caption, boxH = 99, captionY) {
  const file = path.join(screens, name)
  if (!existsSync(file)) {
    text(x, y, boxW, 1, `(screenshot ${name} missing)`, { color: C.warn })
    return 1
  }
  const size = pngSize(file)
  const scale = Math.min(boxW / size.w, boxH / size.h)
  const w = size.w * scale
  const h = size.h * scale
  rect(x - 0.05, y - 0.05, w + 0.1, h + 0.1, { fill: C.panel2, line: C.line, r: 0.1 })
  image(file, x, y, w, h, caption ?? "Screenshot of the Bobi web chat")
  if (caption) text(x, captionY ?? y + h + 0.15, boxW, 0.4, caption, { size: 18, color: C.muted })
  return h
}

/** A screenshot with a numbered dot in its corner that matches the step chip above it. */
function shotStep(name, x, y, w, n, color) {
  const h = shot(name, x, y, w)
  badge(x + 0.12, y + 0.12, n, color, 0.42)
  return h
}

// ---------------------------------------------------------------------------------------------------------------------
// 1 Title
// ---------------------------------------------------------------------------------------------------------------------
newSlide({
  bg: "title",
  notes: "Welcome. Bobi is an AI development partner that runs entirely inside your own network. Today I will show what it can do, what has been added, and I will show it live.",
})
page++
image(path.join(assets, "logo.png"), 5.87, 0.75, 1.6, 1.6, "Bobi logo")
image(path.join(assets, "wordmark.png"), 4.65, 2.3, 4.03, 1.96, "Bobi")
text(0.7, 4.35, 11.93, 0.6, "Your AI development partner – entirely inside your own network", { size: 28, bold: true, align: "center" })
text(1.7, 5.05, 9.93, 0.9, "Plans, reads and writes code, runs commands. With your own models. Your code never leaves the network.", { size: 20, color: C.muted, align: "center" })
chip(2.3, 6.2, 2.7, "On-Premise", C.accent)
chip(5.3, 6.2, 2.95, "Your own models", C.accent2)
chip(8.55, 6.2, 2.5, "With approval", C.green)

// ---------------------------------------------------------------------------------------------------------------------
// 2 Why
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "The goal: a development partner that stays inside the company network. The model endpoint can be configured freely, there is no built-in cloud provider, and every action is logged." })
header("Why Bobi", "Your code stays in the network", "in the network")
{
  const w = (CW - 0.7) / 3
  card(L, 2.05, w, 4.4, "Your own models", ["One endpoint that you configure.", "Works with LiteLLM, vLLM or Ollama without changing code."], C.accent)
  card(L + w + 0.35, 2.05, w, 4.4, "No cloud", ["No provider built in.", "The default points to a local endpoint."], C.accent2)
  card(L + 2 * (w + 0.35), 2.05, w, 4.4, "Traceable", ["Every action is logged: user, mode, tool, result.", "Can be forwarded to Langfuse or another backend."], C.green)
}

// ---------------------------------------------------------------------------------------------------------------------
// 3 Two surfaces
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "There are two surfaces: the IDE, a Code-OSS with the Bobi panel, and the shell for scripts and CI. Both share the same core, that is, the same modes, rules and configuration." })
header("Architecture", "Two surfaces, one core", "one core")
{
  card(L, 2.05, 5.6, 1.85, "Bobi IDE", "Code-OSS with a chat panel, diffs before applying.", C.blue)
  card(L + 6.07, 2.05, 5.6, 1.85, "Bobi Shell", "Terminal, interactive and headless for scripts and CI.", C.accent2)
  rect(L, 4.2, CW, 1.2, { fill: "10203A", line: C.accent })
  text(L + 0.3, 4.2, CW - 0.6, 1.2, [[{ t: "One core  ", c: C.accent, b: true }, { t: "same modes · same rules · same configuration" }]], { size: 22, valign: "middle", align: "center" })
  rect(L, 5.7, CW, 0.95, { fill: C.panel2 })
  text(L + 0.3, 5.7, CW - 0.6, 0.95, [[{ t: "Your model endpoint  ", c: C.muted }, { t: "LiteLLM · vLLM · Ollama", c: C.text, b: true }]], { size: 20, valign: "middle", align: "center" })
}

// ---------------------------------------------------------------------------------------------------------------------
// 4 Loop
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Bobi works in a loop: plan, call a tool, check the result, repeat. Every writing action and every terminal command asks first, there is a checkpoint before every change, and undo takes one click." })
header("The loop", "Plan, act, check", "act")
{
  const steps = ["Plan", "Call a tool", "Check the result", "Repeat"]
  const w = 2.72
  steps.forEach((s, i) => {
    const x = L + i * (w + 0.263)
    rect(x, 2.05, w, 1.0, { fill: C.panel, line: [C.accent, C.accent2, C.blue, C.green][i], lw: 1.5, r: 0.18 })
    text(x, 2.05, w, 1.0, s, { size: 20, bold: true, align: "center", valign: "middle" })
    if (i < 3) text(x + w, 2.05, 0.263, 1.0, "›", { size: 30, bold: true, color: C.muted, align: "center", valign: "middle" })
  })
  const cw = (CW - 0.7) / 3
  card(L, 3.5, cw, 2.9, "Approval", "Every writing action and every command asks first. Auto-approval only through a setting.", C.green)
  card(L + cw + 0.35, 3.5, cw, 2.9, "Checkpoint", "The state is saved automatically before every change.", C.accent)
  card(L + 2 * (cw + 0.35), 3.5, cw, 2.9, "Undo", "One click back to the state before.", C.accent2)
}

// ---------------------------------------------------------------------------------------------------------------------
// 5 Modes
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Six built-in modes give Bobi a role and limit its permissions. Ask can only read, plan writes only Markdown, security looks for vulnerabilities. You create custom modes per project in one file." })
header("Modes", "Six modes for six roles", "six roles")
{
  const modes = [
    ["code", "Programming, the default", C.accent],
    ["plan", "Planning, writes Markdown only", C.blue],
    ["ask", "Answers questions, read only", C.green],
    ["advanced", "Like code, plus MCP", C.accent2],
    ["orchestrator", "Breaks down large tasks", C.warn],
    ["security", "Finds vulnerabilities, proposes patches", C.red],
  ]
  const w = (CW - 0.7) / 3
  modes.forEach(([name, body, color], i) => {
    const x = L + (i % 3) * (w + 0.35)
    const y = 2.0 + Math.floor(i / 3) * 2.15
    rect(x, y, w, 1.9)
    text(x + 0.3, y + 0.2, w - 0.6, 0.5, name, { size: 24, bold: true, color, font: MONO })
    text(x + 0.3, y + 0.85, w - 0.6, 0.95, body, { size: 18, color: C.muted })
  })
  text(L, 6.4, CW, 0.5, [[{ t: "Custom modes ", c: C.accent, b: true }, { t: "per project in " }, { t: ".bobi/custom_modes.yaml", f: MONO, c: C.code }]], { size: 20 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 6 Project context
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Bobi reads what is in the project: an AGENTS.md with the project description, rules that apply always or only in one mode, and a .bobiignore for files it must never touch. It uses third-party projects only once you trust them." })
header("Project context", "Bobi knows your project", "knows")
{
  const lines = ["AGENTS.md", ".bobiignore", ".bobi/", "  config.jsonc", "  custom_modes.yaml", "  rules/   rules-<mode>/", "  skills/   commands/"]
  terminal(L, 2.05, 5.2, "your-project/", lines, { h: 4.3 })
  card(6.35, 2.05, 6.15, 1.3, "AGENTS.md", "Description of the project. /init writes it.", C.accent, { titleSize: 20 })
  card(6.35, 3.55, 6.15, 1.3, "Rules", "Always active, or in one mode only.", C.accent2, { titleSize: 20 })
  card(6.35, 5.05, 6.15, 1.3, ".bobiignore", "These files stay untouched.", C.red, { titleSize: 20 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 7 More than a chat
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "The orchestrator breaks down large tasks and hands them to other modes. Skills and custom slash commands make recurring work shareable. With literate coding you write in plain language at the code location, press a shortcut and review the result as a diff." })
header("Tools", "More than a chat", "More")
{
  const w = (CW - 0.35) / 2
  card(L, 2.05, w, 2.1, "Orchestrator", "Breaks down large tasks and delegates them to other modes.", C.warn)
  card(L + w + 0.35, 2.05, w, 2.1, "Skills and commands", "SKILL.md and custom slash commands. /commit, /pr, /security-review.", C.accent)
  card(L, 4.4, w, 2.1, "Literate Coding", "Write a plain-language instruction at the code location, press a shortcut, get the result as a diff.", C.accent2)
  card(L + w + 0.35, 4.4, w, 2.1, "Git", "Commit messages and pull requests. Push always asks.", C.blue)
}

// ---------------------------------------------------------------------------------------------------------------------
// 8 Tips and security
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Code tips mark complex functions and anti-patterns, locally and without a model call. Here Bobi checks its own code and finds two functions that are too complex. Security mode looks for vulnerabilities and proposes patches." })
header("Quality while writing", "Tips and security agent", "security agent")
{
  const t = readTerm("tips-self")
  terminal(L, 2.05, 7.2, "bobi tips: Bobi checks its own code", [t[0], t[1].replace(/^packages\/core\/src\//, "…/"), t[2].replace(/^packages\/core\/src\//, "…/"), "", t[3]], { h: 4.6 })
  card(8.4, 2.05, 4.1, 2.15, "Code tips", "Complexity, length, nesting. Local, without a model.", C.warn, { titleSize: 20 })
  card(8.4, 4.4, 4.1, 2.25, "Security", "Security mode: find vulnerabilities, propose patches.", C.red, { titleSize: 20 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 9 MCP
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Bobi speaks MCP, local and remote, enabled per mode. Three servers of its own come with it: a code graph, a COBOL analysis tested on AWS CardDemo, and mainframe access via Zowe-compatible services with an allowlist." })
header("MCP", "Code, COBOL, Mainframe", "COBOL")
{
  const w = (CW - 0.7) / 3
  card(L, 2.05, w, 3.6, "Code-Graph", ["Call chains and dependencies.", "Diagrams from the code."], C.accent)
  card(L + w + 0.35, 2.05, w, 3.6, "COBOL", ["Parser, data flow, impact analysis.", "Tested on AWS CardDemo."], C.accent2)
  card(L + 2 * (w + 0.35), 2.05, w, 3.6, "Mainframe", ["Datasets and jobs via Zowe.", "Approved datasets only."], C.blue)
  text(L, 5.95, CW, 0.5, "MCP client for local and remote servers, enabled per mode.", { size: 20, color: C.muted })
}

// ---------------------------------------------------------------------------------------------------------------------
// 10 Security
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Security is part of the product. Bobi runs in a sandbox, may access only approved destinations and treats content from files, web pages and the terminal as data, never as instructions. This is tested with a red team. Secrets are masked, everything is logged." })
header("Security", "Secure by design", "Secure")
{
  const items = [
    ["Sandbox", "Container without access to production data.", C.accent],
    ["Allowlist", "Network only to approved destinations.", C.blue],
    ["Prompt-Injection", "Content is data, never instructions. Red-team tested.", C.red],
    ["Secrets masked", "In prompts, logs, audit and checkpoints.", C.warn],
    ["Audit", "User, mode, tool, result. OpenTelemetry.", C.green],
    ["Rights in the repo", "Versioned, reviewable by pull request.", C.accent2],
  ]
  const w = (CW - 0.7) / 3
  items.forEach(([t, b, c], i) => card(L + (i % 3) * (w + 0.35), 2.0 + Math.floor(i / 3) * 2.3, w, 2.1, t, b, c, { titleSize: 22 }))
}

// ---------------------------------------------------------------------------------------------------------------------
// 11 Dossier  (NEW)
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "New: the signed change record. It records the task, model, every tool call and every approval, as a hash chain with a signature. It can be created for a whole session or for a single task. The output on the right comes from a real session with the model." })
header("New · Provable", "The change record", "change record")
{
  const seal = readTerm("dossier-seal")
  const verify = readTerm("dossier-verify")
  const forged = readTerm("dossier-verify-forged")
  const pick = (re) => seal.find((l) => re.test(l))
  terminal(
    5.7,
    1.9,
    6.8,
    "real session, one task",
    [
      "$ bobi dossier --task 1 --out task.json",
      pick(/^- Models/),
      pick(/^- Tokens/),
      pick(/^- Tool calls/),
      pick(/^- Approvals/),
      "",
      verify[0],
      verify[1],
      "",
      '# "task": 1 → 2 changed in the file',
      forged[0],
      forged[1],
    ],
    { h: 5.0 },
  )
  card(L, 1.9, 4.6, 1.5, "What it contains", "Task, model, every tool call, every approval.", C.accent, { titleSize: 20 })
  card(L, 3.55, 4.6, 1.5, "Why you can trust it", "Hash chain and signature: changes are detected.", C.green, { titleSize: 20 })
  card(L, 5.2, 4.6, 1.6, "Per task", "Also for a single prompt, with --task.", C.accent2, { titleSize: 20 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 12 Model comparison  (NEW)
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "New: model comparison. The same task runs with two to four models, each in its own Git worktree, and Bobi then runs the same test command itself. That shows which model holds up on your own code. To be honest: a run with real models is still pending, so far it has only run against the mock." })
header("New · Provable", "Model comparison on your code", "your code")
{
  terminal(L, 2.05, 6.4, "bobi compare", ['$ bobi compare --models a,b \\', '    --test "bun test" "<task>"', "", "→ each model in its", "  own git worktree", "→ Bobi runs the test itself"], { h: 3.0 })
  card(7.45, 2.05, 5.05, 3.0, "The table shows", ["Test passed or not", "Time, files, changed lines", "Tool calls and tokens"], C.accent2)
  rect(L, 5.35, CW, 1.15, { fill: "2A2210", line: C.warn })
  text(L + 0.3, 5.35, CW - 0.6, 1.15, [[{ t: "Still open: ", c: C.warn, b: true }, { t: "a run with real models. So far only tested against the mock model." }]], { size: 20, valign: "middle" })
}

// ---------------------------------------------------------------------------------------------------------------------
// 13 Registry (NEW)
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "New: a signed registry for skills and slash commands. You can install only from publishers you trust. Also new is the revocation list: a publisher can revoke a package, after which it can no longer be installed, not even with force. All output here comes from real runs." })
header("New · Provable", "Registry with a revocation list", "revocation list")
{
  const pack = readTerm("registry-pack")
  const trust = readTerm("registry-trust")
  const inst = readTerm("registry-install")
  const rev = readTerm("registry-revoke")
  const ref = readTerm("registry-refused")
  const chk = readTerm("registry-check")
  terminal(L, 1.75, 5.7, "Publisher and user", [pack[0], pack[1], "", trust[0], trust[1], "", inst[0], inst[1]], { h: 5.3 })
  terminal(6.8, 1.75, 5.7, "Afterwards: revoked", [rev[0], rev[1], "", ref[0], ref[2], "", chk[0], chk[2]], { h: 5.3 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 14 Web chat and demo (NEW)
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "New: the web chat. The IDE's chat panel also runs as a web page, served by a narrow gate that lets only the chat's calls through. The demo image brings the server and a small local model with it, and the container has no internet. The picture is a real screenshot." })
header("New · Try it", "Web chat and online demo", "online demo")
{
  shot("chat-approval.png", L, 2.0, 7.0, "Real approval card in the demo", 4.5)
  card(8.2, 2.0, 4.3, 1.55, "Just a browser", "Sign in, try it, install nothing.", C.accent, { titleSize: 20 })
  card(8.2, 3.72, 4.3, 1.55, "Narrow gate", "Lets only the chat's calls through.", C.accent2, { titleSize: 20 })
  card(8.2, 5.44, 4.3, 1.4, "No internet", "The model is inside the image.", C.green, { titleSize: 20 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 15 CI (NEW)
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "New in CI: on pull requests the tips check reports only what the change adds. And the image scan with Trivy fails the build as soon as a new finding appears. The 54 known findings are in a baseline with an expiry date of 6 February 2027. That is a snapshot, not a clean bill of health." })
header("New · Quality in CI", "The CI keeps watch too", "CI")
{
  const w = (CW - 0.35) / 2
  rect(L, 2.0, w, 4.6)
  text(L + 0.3, 2.2, w - 0.6, 0.45, "Tips check on pull requests", { size: 22, bold: true, color: C.accent })
  text(L + 0.3, 2.8, w - 0.6, 1.45, [[{ t: "Only new", s: 54, b: true, c: C.green }]], { size: 54 })
  text(L + 0.3, 4.3, w - 0.6, 2.1, ["Reports only what the change adds.", [{ t: "bobi tips --since origin/main", f: MONO, c: C.code, s: 18 }], "On the latest pull requests: 0 new tips."], { size: 18, color: C.muted, after: 8 })
  rect(L + w + 0.35, 2.0, w, 4.6)
  text(L + w + 0.65, 2.2, w - 0.6, 0.45, "Image scan with Trivy", { size: 22, bold: true, color: C.accent2 })
  text(L + w + 0.65, 2.8, w - 0.6, 1.45, [[{ t: "54", s: 66, b: true, c: C.warn }, { t: "  known findings", s: 22, c: C.muted }]], { size: 66 })
  text(L + w + 0.65, 4.3, w - 0.6, 2.1, ["A new finding breaks the build.", "The known ones are in a baseline that expires on 6 February 2027."], { size: 18, color: C.muted, after: 8 })
}

// ---------------------------------------------------------------------------------------------------------------------
// 16 Live demo
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Now the live demo. We go through five tasks: have something explained, have a bug fixed and review the diff, undo, reject a change, and finally have a blocked file read, which must not work. The pictures are real screenshots from the demo." })
header("Live demo", "Five tasks, live", "live")
{
  const steps = [["1", "Explain", C.accent], ["2", "Fix a bug", C.accent2], ["3", "Undo", C.blue], ["4", "Reject", C.warn], ["5", "Blocked file", C.red]]
  const w = (CW - 0.6) / 5
  steps.forEach(([n, label, color], i) => {
    const x = L + i * (w + 0.15)
    rect(x, 2.0, w, 1.05)
    badge(x + 0.12, 2.28, n, color, 0.5)
    text(x + 0.72, 2.0, w - 0.78, 1.05, label, { size: 18, bold: true, valign: "middle" })
  })
  shotStep("chat-answer.png", L, 3.4, 5.6, 1, C.accent)
  shotStep("chat-secret.png", L, 5.1, 5.6, 5, C.red)
  shotStep("chat-approval.png", 6.9, 3.4, 5.6, 2, C.accent2)
}

// ---------------------------------------------------------------------------------------------------------------------
// 17 Numbers
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "A few figures on quality: more than 500 tests are green, core coverage must be at least 80 percent or the check turns red, the red team with ten attacks was fully contained, and a hundred parallel sessions ran without errors. Important: all of this ran against a mock model, not a real one." })
header("Quality", "Quality in numbers", "numbers")
{
  const stats = [["500+", "tests green", C.green], ["≥ 80 %", "coverage, enforced by CI", C.accent], ["10/10", "red-team attacks contained", C.accent2], ["100", "parallel sessions, 0 errors", C.blue]]
  const w = (CW - 0.9) / 4
  stats.forEach(([n, label, color], i) => {
    const x = L + i * (w + 0.3)
    rect(x, 2.2, w, 2.7)
    text(x, 2.5, w, 1.2, n, { size: 54, bold: true, color, align: "center" })
    text(x + 0.2, 3.85, w - 0.4, 1.2, label, { size: 18, color: C.muted, align: "center" })
  })
  text(L, 5.3, CW, 0.9, "All against a mock model, without a real model and without a network.", { size: 20, color: C.warn })
}

// ---------------------------------------------------------------------------------------------------------------------
// 18 Limits
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "Honestly about the limits: the small model on the CPU is slow, an answer takes seconds to minutes, between 22 and 85 seconds in our measurements. The online demo is not running permanently yet. The Trivy list expires in February 2027. And much has so far only been tested against the mock model, the model comparison not at all with real models." })
header("Honestly", "Limits and open points", "Limits")
{
  const items = [
    ["The demo model is small and slow", "On the CPU: seconds to minutes per answer."],
    ["The online demo is not running permanently yet", "Currently only local on one machine, no server."],
    ["Much is only tested against the mock model", "The model comparison has never run with real models."],
    ["The Trivy baseline expires on 6 February 2027", "It is a snapshot, not a clean bill of health."],
  ]
  items.forEach(([t, b], i) => {
    const y = 2.0 + i * 1.18
    rect(L, y, CW, 1.05)
    ellipse(L + 0.3, y + 0.4, 0.25, 0.25, { fill: C.warn })
    text(L + 0.85, y + 0.1, CW - 1.1, 0.45, t, { size: 20, bold: true })
    text(L + 0.85, y + 0.55, CW - 1.1, 0.4, b, { size: 18, color: C.muted })
  })
}

// ---------------------------------------------------------------------------------------------------------------------
// 19 Next steps
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ notes: "The next steps: first make the demo reachable for two or three testers, then collect their feedback. In parallel, a model comparison with real models. Updating Ollama makes the Trivy list shorter. What gets built after that we decide based on the feedback." })
header("Outlook", "Next steps", "Next")
{
  const steps = [
    ["Invite testers", "Two or three people try the demo.", C.accent],
    ["Evaluate the feedback", "What was unclear, what broke?", C.accent2],
    ["Model comparison with real models", "A real run on our own code.", C.blue],
    ["Update Ollama", "The Trivy list gets shorter.", C.green],
  ]
  steps.forEach(([t, b, c], i) => {
    const y = 2.0 + i * 1.18
    rect(L, y, CW, 1.05)
    badge(L + 0.3, y + 0.28, i + 1, c, 0.5)
    text(L + 1.1, y + 0.1, CW - 1.4, 0.45, t, { size: 20, bold: true })
    text(L + 1.1, y + 0.55, CW - 1.4, 0.4, b, { size: 18, color: C.muted })
  })
  text(L, 6.8, CW, 0.4, "Then we decide what gets built.", { size: 18, color: C.muted })
}

// ---------------------------------------------------------------------------------------------------------------------
// 20 Thank you
// ---------------------------------------------------------------------------------------------------------------------
newSlide({ bg: "title", notes: "Thank you. Questions, wishes and criticism are expressly welcome, also after you have tried it." })
page++
image(path.join(assets, "logo.png"), 5.87, 1.3, 1.6, 1.6, "Bobi logo")
text(1.2, 3.1, 10.93, 1.3, "Questions?", { size: 54, bold: true, align: "center" })
text(1.7, 4.4, 9.93, 0.6, "Thank you for watching and trying it out.", { size: 24, color: C.muted, align: "center" })
chip(2.0, 5.7, 4.4, "Handbook: docs/HANDBOOK.md", C.accent, { size: 18 })
chip(6.9, 5.7, 4.4, "Code: github.com/weski17/bobi", C.accent2, { size: 18 })

// ---------------------------------------------------------------------------------------------------------------------
// output
// ---------------------------------------------------------------------------------------------------------------------
if (page !== TOTAL) throw new Error(`expected ${TOTAL} slides, built ${page}`)
const out = path.join(here, "bobi-deck.pptx")
await writePptx(loadPptx(), out, assets)
console.log(`wrote ${out} (${slides.length} slides)`)

// Text must not sit on other text or on a picture (shapes behind text are fine: cards, chips, windows).
{
  const hit = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
  const found = []
  slides.forEach((slide, i) => {
    const texts = slide.els.filter((e) => e.k === "text")
    const pics = slide.els.filter((e) => e.k === "img")
    texts.forEach((a, n) => {
      for (const b of texts.slice(n + 1)) if (hit(a, b)) found.push(`slide ${i + 1}: text "${a.paras[0].runs[0].t.slice(0, 30)}" overlaps text "${b.paras[0].runs[0].t.slice(0, 30)}"`)
      for (const b of pics) if (hit(a, b) && !a.paras[0].runs[0].t.match(/^\d$/)) found.push(`slide ${i + 1}: text "${a.paras[0].runs[0].t.slice(0, 30)}" lies on a picture`)
    })
  })
  console.log(found.length ? `OVERLAPS:\n${found.join("\n")}` : "layout: no text overlaps text or pictures")
}

if (process.argv.includes("--preview")) {
  const dir = path.join(here, "preview")
  mkdirSync(dir, { recursive: true })
  const htmlFile = path.join(dir, "preview.html")
  writeFileSync(htmlFile, previewHtml(assets))
  const require = createRequire(import.meta.url)
  const core = [process.env.PLAYWRIGHT_CORE, path.resolve(here, "../../../packages/browser/node_modules/playwright-core"), "/Users/waeleskeif/Documents/GitHub/bobi/packages/browser/node_modules/playwright-core"].filter(Boolean).find((c) => existsSync(c))
  const { chromium } = require(core)
  const browser = await chromium.launch()
  const tab = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await tab.goto(`file://${htmlFile}`)
  await tab.evaluate(() => document.fonts.ready)
  const problems = await tab.$$eval(".txt", (nodes) =>
    nodes
      .filter((n) => n.scrollHeight > n.clientHeight + 2 || n.scrollWidth > n.clientWidth + 2)
      .map((n) => `slide ${n.dataset.slide}: "${n.textContent.slice(0, 60)}" (needs ${n.scrollHeight}px of ${n.clientHeight}px, width ${n.scrollWidth}/${n.clientWidth})`),
  )
  for (let i = 1; i <= slides.length; i++) await tab.locator(`#s${i}`).screenshot({ path: path.join(dir, `${String(i).padStart(2, "0")}.png`) })
  await browser.close()
  console.log(problems.length ? `TEXT DOES NOT FIT:\n${problems.join("\n")}` : "preview: all text fits")
}
