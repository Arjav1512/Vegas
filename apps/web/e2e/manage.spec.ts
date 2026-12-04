// Step 2 (game features): Players tab, co-hosts, removal, chat, live log, reactions.
import { expect, test, type Page } from "@playwright/test";
import { createTable, joinAndSit, newPlayer, startGame, closePlayers } from "./helpers";

// Close every player opened by the test, so stale table pages never slow the next one.
test.afterEach(closePlayers);

async function menu(page: Page, item: string) {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

const playerItem = (page: Page, name: string) => page.getByRole("list", { name: "Players" }).getByRole("listitem").filter({ hasText: name });

test("Players tab: edit a stack with a reason, make a co-host, remove a player", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const cat = await newPlayer(browser, "Cat");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await joinAndSit(cat, ana, invite, 3);

  await menu(ana.page, "Players");
  // The menu's Players opens player management (P5).
  const settings = ana.page.getByRole("dialog", { name: "Players" });
  await expect(settings).toBeVisible();
  await expect(playerItem(ana.page, "Ben")).toContainText("Playing · seat 2 · 200 chips");

  // Edit Ben's stack: needs a reason; everyone is told.
  await playerItem(ana.page, "Ben").getByRole("button", { name: "Edit stack" }).click();
  await settings.getByLabel("New stack").fill("250");
  await expect(settings.getByRole("button", { name: "Save stack" })).toBeDisabled();
  await settings.getByLabel(/Reason/).fill("Paid in cash");
  await settings.getByRole("button", { name: "Save stack" }).click();
  await expect(ben.page.getByRole("alert")).toContainText("Ana set Ben's stack from 200 to 250 (Paid in cash).");
  await expect(playerItem(ana.page, "Ben")).toContainText("250 chips");

  // Make Cat a co-host: Cat now has the Players tab, but no co-host or End session powers.
  await playerItem(ana.page, "Cat").getByRole("button", { name: "Make co-host" }).click();
  await expect(playerItem(ana.page, "Cat")).toContainText("co-host");
  await ana.page.screenshot({ path: test.info().outputPath("players-tab.png") });
  await menu(cat.page, "Players");
  const catSettings = cat.page.getByRole("dialog", { name: "Players" });
  await expect(playerItem(cat.page, "Ben").getByRole("button", { name: "Edit stack" })).toBeVisible();
  await expect(playerItem(cat.page, "Ben").getByRole("button", { name: "Make co-host" })).toHaveCount(0);
  await expect(playerItem(cat.page, "Ana").getByRole("button", { name: "Remove" })).toHaveCount(0);
  await catSettings.getByRole("button", { name: "Close" }).click();
  await expect(cat.page.getByRole("button", { name: "End session" })).toHaveCount(0);

  // Remove Ben (with confirmation): his tab shows he was removed; the seat frees up.
  await playerItem(ana.page, "Ben").getByRole("button", { name: "Remove" }).click();
  await ana.page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(ben.page.getByRole("heading", { name: "You were removed from this table" })).toBeVisible();
  await expect(playerItem(ana.page, "Ben")).toHaveCount(0);
  await expect(ana.page.getByRole("button", { name: "Sit in seat 2" })).toHaveCount(0); // Ana is seated: empty seats show numbers
  await expect(cat.page.getByTestId("table")).not.toContainText("Ben");
});

test("chat with unread badge and mute; live log with banner; reactions reach everyone", async ({ browser }) => {
  const ana = await newPlayer(browser, "Ana");
  const ben = await newPlayer(browser, "Ben");
  const cat = await newPlayer(browser, "Cat");
  const invite = await createTable(ana);
  await joinAndSit(ben, ana, invite, 2);
  await cat.page.goto(invite);
  await expect(cat.page).toHaveURL(/\/t\/tbl_/);

  // Ben chats; Ana gets an unread badge; Cat (no nickname yet) can read but not write.
  await ben.page.getByRole("button", { name: "Chat", exact: true }).click();
  await ben.page.getByLabel("Message", { exact: true }).fill("good luck all");
  await ben.page.getByRole("button", { name: "Send" }).click();
  await expect(ben.page.getByRole("list", { name: "Messages" })).toContainText("good luck all");
  await expect(ana.page.getByRole("button", { name: "Chat, 1 unread" })).toBeVisible();
  await ana.page.getByRole("button", { name: "Chat, 1 unread" }).click();
  await expect(ana.page.getByRole("list", { name: "Messages" })).toContainText("Bengood luck all");
  await cat.page.getByRole("button", { name: /^Chat/ }).click();
  await expect(cat.page.getByRole("list", { name: "Messages" })).toContainText("good luck all");
  await expect(cat.page.getByRole("dialog", { name: "Chat" })).toContainText("Ask for a seat to pick a nickname");
  await cat.page.keyboard.press("Escape");

  // Ana mutes Ben from the Players tab: Ben can no longer write.
  await ana.page.keyboard.press("Escape");
  await menu(ana.page, "Players");
  await playerItem(ana.page, "Ben").getByRole("button", { name: "Mute" }).click();
  await expect(ben.page.getByRole("dialog", { name: "Chat" })).toContainText("The host muted you.");
  await expect(ben.page.getByLabel("Message", { exact: true })).toHaveCount(0);

  // Live log: off by default, Ana turns it on; everyone gets the banner and readable lines.
  // The switch is in Game settings · Players (P3).
  await ana.page.keyboard.press("Escape");
  await menu(ana.page, "Game settings");
  const gs = ana.page.getByRole("dialog", { name: "Game settings" });
  await gs.getByRole("tab", { name: "Players" }).click();
  const liveLog = gs.getByRole("switch", { name: "Live hand log" });
  await expect(liveLog).toHaveAttribute("aria-checked", "false");
  await liveLog.click();
  await expect(liveLog).toHaveAttribute("aria-checked", "true");
  await ana.page.keyboard.press("Escape");
  await ben.page.keyboard.press("Escape");
  await expect(cat.page.getByRole("status").filter({ hasText: "The live log is on" })).toBeVisible();
  await startGame(ana);
  await ben.page.getByRole("status").filter({ hasText: "The live log is on" }).getByRole("button", { name: "Open log" }).click();
  const log = ben.page.getByRole("dialog", { name: "Live log" });
  await expect(log.getByRole("region", { name: "Hand 1" })).toContainText("Hand 1 (NLHE): Ana has the button");
  await expect(log).toContainText("Ben posts the big blind 2");
  await ben.page.screenshot({ path: test.info().outputPath("live-log.png") });
  await ben.page.keyboard.press("Escape");

  // Reactions: from either seat, seen by everyone, including Cat without a seat.
  await ana.page.getByRole("button", { name: "Reactions" }).click();
  await ana.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "fire" }).click();
  for (const p of [ben, cat]) await expect(p.page.getByRole("img", { name: "Reaction 🔥" })).toBeVisible();
  await ben.page.getByRole("button", { name: "Reactions" }).click();
  await ben.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "clapping hands" }).click();
  for (const p of [ana, cat]) await expect(p.page.getByRole("img", { name: "Reaction 👏" })).toBeVisible();
  await ana.page.waitForTimeout(2100);
  await ana.page.getByRole("button", { name: "Reactions" }).click();
  await ana.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "face with tears of joy" }).click();
  await expect(ben.page.getByRole("img", { name: "Reaction 😂" })).toBeVisible();
  await expect(ana.page.getByRole("alert")).toHaveCount(0); // no "too fast" notice
});
