import { expect, story } from "../../stories/playwright/story"

// The copy buttons write the full error text, keeping the `Error:` prefix, cause and body.
story("new timeline error card copies the full error", async ({ mount, page }) => {
  const root = await mount("next-tools-error-card--all")
  const card = root.locator('[data-kind="tool-error-card"]').filter({ hasText: "Patch" })
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await card.hover()
  await card.getByRole("button", { name: "Copy error", exact: true }).click()
  await expect(card.getByRole("button", { name: "Copied", exact: true })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(
      "Error: patch verification failed: Failed to find expected lines in packages/session-ui/src/timeline/session-timeline.tsx",
    )
})

story("session error card copies the full message", async ({ mount, page }) => {
  const root = await mount("current-session-error-card--provider-errors")
  const card = root.locator('[data-kind="session-error-card"]').first()
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await card.getByRole("button", { name: "Copy error", exact: true }).click()
  await expect(card.getByRole("button", { name: "Copied", exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Provider blocked the response: Request declined.",
  )
})

story("legacy tool error card copies the full error, not the cleaned text", async ({ mount, page }) => {
  const root = await mount("components-tool-error-card--all", {
    args: { tool: "shell", error: "Error: boom", defaultOpen: true },
  })
  const card = root.locator('[data-kind="tool-error-card"]').first()
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await card.hover()
  await card.getByRole("button", { name: "Copy error", exact: true }).click()
  await expect(card.getByRole("button", { name: "Copied", exact: true })).toBeVisible()
  // The cleaned text would drop the `Error: ` prefix; the full text keeps it.
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Error: boom")
})