// The CI scripts that decide what is published and which exceptions count (security review 2026-12-05,
// H-7, P-2, P-4), run against real git repositories.
import { afterEach, beforeEach, expect, test } from "bun:test"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const ROOT = path.resolve(import.meta.dir, "..", "..")
let repo: string

const run = (argv: string[], env: Record<string, string> = {}) => {
  const r = Bun.spawnSync(argv, {
    cwd: repo,
    env: { PATH: process.env.PATH!, HOME: repo, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test", ...env },
  })
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }
}
const git = (...args: string[]) => {
  const r = run(["git", ...args])
  if (r.code !== 0) throw new Error(r.err)
  return r.out.trim()
}
const file = (name: string) => path.join(repo, name)
const commit = (files: Record<string, string>) => {
  for (const [name, content] of Object.entries(files)) writeFileSync(file(name), content)
  git("add", "-A")
  git("commit", "-qm", "c")
}

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "bobi-ci-"))
  git("init", "-q", "-b", "main")
  commit({ ".trivyignore.yaml": "vulnerabilities: []\n", "app.ts": "1\n" })
  git("update-ref", "refs/remotes/origin/main", "HEAD")
})
afterEach(async () => {
  await rm(repo, { recursive: true, force: true })
})

const mayPublish = (event: string, ref: string) =>
  run(["sh", path.join(ROOT, "scripts/ci/may-publish.sh")], { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_SHA: git("rev-parse", "HEAD") })

test("H-7: only main publishes; pull requests and other branches do not", () => {
  for (const event of ["push", "schedule", "workflow_dispatch"]) expect(mayPublish(event, "refs/heads/main").out).toBe("publish=true\n")
  expect(mayPublish("workflow_dispatch", "refs/heads/feature").out).toBe("publish=false\n")
  expect(mayPublish("pull_request", "refs/pull/1/merge").out).toBe("publish=false\n")
  // A pull request never publishes, whatever its ref is called.
  expect(mayPublish("pull_request", "refs/heads/main").out).toBe("publish=false\n")
})

test("P-2: a version tag publishes only when its commit is on main", () => {
  expect(mayPublish("push", "refs/tags/v1.0.0").out).toBe("publish=true\n")
  git("switch", "-qc", "side")
  commit({ "app.ts": "2\n" })
  const refused = mayPublish("push", "refs/tags/v9.9.9")
  expect(refused.code).toBe(1)
  expect(refused.out).not.toContain("publish=true")
  expect(refused.err).toContain("not on main")
})

const trusted = (ref: string) => run(["sh", path.join(ROOT, "scripts/ci/trusted-exceptions.sh")], { GITHUB_REF: ref })

test("P-4: exceptions changed together with code are replaced by the ones from main", () => {
  git("switch", "-qc", "change")
  commit({ "app.ts": "2\n", ".trivyignore.yaml": "vulnerabilities: [{ id: CVE-1 }]\n", ".gitleaksignore": "abc\n" })
  const r = trusted("refs/pull/1/merge")
  expect(r.code).toBe(0)
  expect(r.out).toContain("::warning::")
  expect(readFileSync(file(".trivyignore.yaml"), "utf8")).toBe("vulnerabilities: []\n")
  // An exception file that main does not have is removed.
  expect(existsSync(file(".gitleaksignore"))).toBe(false)
})

test("P-4: a pull request of exceptions and documentation only keeps them; main is left as it is", () => {
  git("switch", "-qc", "exceptions")
  commit({ ".trivyignore.yaml": "vulnerabilities: [{ id: CVE-1 }]\n", "NOTES.md": "why\n" })
  expect(trusted("refs/pull/1/merge").code).toBe(0)
  expect(readFileSync(file(".trivyignore.yaml"), "utf8")).toContain("CVE-1")
  commit({ "app.ts": "3\n" })
  expect(trusted("refs/heads/main").code).toBe(0)
  expect(readFileSync(file(".trivyignore.yaml"), "utf8")).toContain("CVE-1")
})

type Job = { needs?: unknown; permissions?: Record<string, string>; env?: Record<string, string> }
test("H-7: the image workflow grants packages: write only to the jobs that the gate controls", () => {
  const workflow = Bun.YAML.parse(readFileSync(path.join(ROOT, ".github/workflows/image.yml"), "utf8")) as { permissions: Record<string, string>; jobs: Record<string, Job> }
  expect(workflow.permissions).toEqual({ contents: "read" })
  const writers = Object.entries(workflow.jobs).filter(([, job]) => job.permissions?.packages === "write")
  expect(writers.map(([name]) => name)).toEqual(["server", "demo"])
  for (const [, job] of writers) {
    expect(job.needs).toBe("gate")
    expect(job.env?.PUBLISH).toBe("${{ needs.gate.outputs.publish }}")
  }
})
