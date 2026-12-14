// Accessibility scan with axe-core (TD-028; QA audit 2026-12-09): the key screens, desktop and phone, have no WCAG 2.1
// A or AA violations axe can detect. Colour contrast is checked separately until the token changes for QA-09 are
// approved (folded seats and paid settle-up rows are dimmed by design today); see docs/audits/qa-audit-2026-12-09.md.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SCREENS = [
  "E1Landing", "E2CreateTable", "E5LinkInvalid", "E7SessionEnded",
  "S1Viewing", "S2SeatRequest", "S3HostApproval", "S4WaitingHost", "S6PreActions", "S7Paused", "S8Reconnecting",
  "H1Showdown", "H3RunItTwiceVote", "V3PineappleDiscard",
  "P1Menu", "P2SettingsGame", "P5Players", "P7Ledger", "P9SettleUp", "P11Chat", "P13AddChips", "P14EndSession",
  "L1LifetimeLedger", "L3RecordPayment", "A2AccountMenu", "A6ChangePassword",
] as const;
const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

for (const frame of ["desktop", "phone"] as const) {
  test(`no axe violations on the key screens (${frame})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(SIZES[frame]);
    const found: string[] = [];
    for (const screen of SCREENS) {
      await page.goto(`/dev/screen/${screen}?frame=${frame}`);
      await expect(page.locator("main, [data-testid='table'], .t-create, .t-notice-page, .t-ended").first()).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).disableRules(["color-contrast"]).analyze();
      for (const v of r.violations) {
        // The one exception: Discard's name starts with its visible label ("Discard 7, seven of clubs", WCAG 2.5.3 as
        // W3C explains it), but axe's experimental rule also wants the key hint "D" inside the name.
        const nodes = v.id === "label-content-name-mismatch" ? v.nodes.filter((n) => !n.html.includes("t-discard__go")) : v.nodes;
        if (nodes.length > 0) found.push(`${screen}: ${v.id} (${nodes.length}) ${nodes[0]!.target.join(" ")}`);
      }
    }
    expect(found).toEqual([]);
  });
}

// Colour contrast in all four themes (QA brief 2026-12-14). A full sweep of every dev screen, desktop and phone, all
// four themes, found contrast failures only where the owner chose to dim (folded seats, paid settle-up rows and away
// avatars, kept dimmed 2026-12-10) or on inactive controls, which WCAG 1.4.3 exempts (a disabled field; the console
// while reconnecting). Those are excluded by selector; anything else fails here.
const CONTRAST_SCREENS = ["E1Landing", "E2CreateTable", "S1Viewing", "S2SeatRequest", "S6PreActions", "H1Showdown", "P1Menu", "P2SettingsGame", "P7Ledger", "P9SettleUp", "L1LifetimeLedger", "A6ChangePassword"] as const;
const DIMMED_BY_DESIGN = ['[aria-label*="folded"]', ".is-paid", ".c-avatar--away", ".c-field.is-disabled"];
for (const theme of ["jade", "oxblood", "ink", "carbon"] as const) {
  test(`colour contrast, ${theme} theme (desktop and phone)`, async ({ page }) => {
    test.setTimeout(120_000);
    const found: string[] = [];
    for (const frame of ["desktop", "phone"] as const) {
      await page.setViewportSize(SIZES[frame]);
      for (const screen of CONTRAST_SCREENS) {
        await page.goto(`/dev/screen/${screen}?frame=${frame}`);
        await expect(page.locator("main, [data-testid='table'], .t-create, .t-notice-page, .t-ended").first()).toBeVisible();
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
        let builder = new AxeBuilder({ page }).withRules(["color-contrast"]);
        for (const sel of DIMMED_BY_DESIGN) builder = builder.exclude(sel);
        const r = await builder.analyze();
        for (const v of r.violations) for (const n of v.nodes) found.push(`${screen} ${frame}: ${n.target.join(" ")} (${(n.any[0]?.data as { contrastRatio?: number } | undefined)?.contrastRatio ?? "?"})`);
      }
    }
    expect(found).toEqual([]);
  });
}
