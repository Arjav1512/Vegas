import { test } from "@playwright/test";
import { actionPanel, actor, createTable, joinAndSit, newPlayer, startGame, closePlayers } from "./helpers";
test.afterEach(closePlayers);
test("probe board deal", async ({ browser }) => {
  test.setTimeout(120_000);
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await startGame(ana);
  const a = await actor([ana, ben]);
  await actionPanel(a).getByRole("button", { name: /^Call/ }).click();
  const b = await actor([ana, ben]);
  const watch = b === ana ? ben : ana;
  await actionPanel(b).getByRole("button", { name: "Check", exact: true }).click();
  for (let i = 0; i < 12; i++) { await watch.page.locator('[data-testid="board"]').screenshot({ path: "/private/tmp/claude-501/-Users-arjavjain-Downloads-Projects-Vegas/18cafde0-22a0-4532-af56-c76f98fadf94/scratchpad/probe/f" + String(i).padStart(2, "0") + ".png" }); await watch.page.waitForTimeout(70); }
});
