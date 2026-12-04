// Regression tests for the security review of 2026-12-05, group 3/4 (approval rules). Each failed before its fix.
import { afterEach, expect, test } from "bun:test"
import { createHarness, pendingPermission, type Harness } from "./harness.ts"

let h: Harness | undefined
afterEach(async () => {
  await h?.close()
  h = undefined
})

for (const command of ["{ npm test; } > out.txt", "(npm test) > out.txt", "npm test\n>out.txt", "{ npm test; }>out.txt"])
  test(`C-5: an approval for "npm test *" does not cover a redirect into a file (${JSON.stringify(command)})`, async () => {
    h = await createHarness({ autoApprove: [{ action: "shell", resource: "npm test *", modes: [] }] })
    const sessionID = await h.prompt("x", { toolCalls: [{ name: "shell", arguments: { command } }] }, { text: "done" })
    const request = await pendingPermission(h, sessionID)
    expect(request.action).toBe("shell")
    await h.opencode.permission.reply({ sessionID, requestID: request.id, decision: "reject" })
  }, 30_000)

for (const command of ["env sh -c 'id'", "find . -exec id {} ;", "curl http://example.invalid/x", "git -c core.pager=id log"])
  test(`C-9: ${JSON.stringify(command)} asks even with a broad approval for it`, async () => {
    const first = command.split(" ")[0]!
    h = await createHarness({ autoApprove: [{ action: "shell", resource: `${first} *`, modes: [] }] })
    const sessionID = await h.prompt("x", { toolCalls: [{ name: "shell", arguments: { command } }] }, { text: "done" })
    const request = await pendingPermission(h, sessionID)
    expect(request.action).toBe("shell")
    await h.opencode.permission.reply({ sessionID, requestID: request.id, decision: "reject" })
  }, 30_000)
