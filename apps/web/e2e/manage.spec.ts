// Step 2 (game features): Players tab, co-hosts, removal, chat, live log, reactions.
import { expect, test, type Page } from "@playwright/test";
import { createTable, joinAndSit, newPlayer, startGame, closePlayers, withFloatOpen } from "./helpers";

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
  await expect(playerItem(ana.page, "Ben")).toContainText("200");
  const act = async (page: Page, who: string, item: string) => {
    await playerItem(page, who).getByRole("button", { name: `Actions for ${who}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };

  // Edit Ben's stack (P6): needs a reason (chip and / or note); everyone is told.
  await act(ana.page, "Ben", "Edit stack");
  const edit = ana.page.getByRole("dialog", { name: "Edit stack" });
  await edit.getByLabel("New stack").fill("250");
  await expect(edit.getByRole("button", { name: /^Save/ })).toBeDisabled();
  await edit.getByRole("radio", { name: "Other" }).click();
  // Typed key by key across several table updates: focus must stay in the note (it used to jump to "New stack").
  await edit.getByLabel("Note").pressSequentially("Paid in cash", { delay: 60 });
  await expect(edit.getByLabel("Note")).toHaveValue("Paid in cash");
  await expect(edit.getByLabel("New stack")).toHaveValue("250");
  await edit.getByRole("button", { name: "Save · +50" }).click();
  await expect(ben.page.getByRole("status").filter({ hasText: "Ana set Ben's stack from 200 to 250 (Paid in cash)." })).toBeVisible();
  await expect(playerItem(ana.page, "Ben")).toContainText("250");

  // Make Cat a co-host: Cat now manages players, but has no co-host or End session powers.
  await act(ana.page, "Cat", "Make co-host");
  await expect(playerItem(ana.page, "Cat")).toContainText("Co-host");
  await ana.page.screenshot({ path: test.info().outputPath("players-tab.png") });
  await menu(cat.page, "Players");
  const catSettings = cat.page.getByRole("dialog", { name: "Players" });
  await playerItem(cat.page, "Ben").getByRole("button", { name: "Actions for Ben" }).click();
  await expect(cat.page.getByRole("menuitem", { name: "Edit stack" })).toBeVisible();
  await expect(cat.page.getByRole("menuitem", { name: "Mark away" })).toBeVisible();
  await expect(cat.page.getByRole("menuitem", { name: "Make co-host" })).toHaveCount(0);
  await cat.page.keyboard.press("Escape");
  await catSettings.getByRole("button", { name: "Close" }).click();
  await expect(cat.page.getByRole("button", { name: "End session" })).toHaveCount(0);

  // Remove Ben (with confirmation): his tab shows he was removed; the seat frees up.
  await act(ana.page, "Ben", "Remove from table");
  await ana.page.getByRole("alertdialog", { name: "Remove Ben?" }).getByRole("button", { name: "Remove" }).click();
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
  // P11d: a watcher reads but cannot write.
  const catChat = cat.page.getByRole("complementary", { name: "Chat", exact: true });
  await expect(catChat).toContainText("You're watching · read only");
  await expect(catChat.getByRole("button", { name: "Take a seat" })).toBeVisible();
  await cat.page.keyboard.press("Escape");

  // Ana mutes Ben from the Players tab: Ben can no longer write.
  await ana.page.keyboard.press("Escape");
  await menu(ana.page, "Players");
  await playerItem(ana.page, "Ben").getByRole("button", { name: "Actions for Ben" }).click();
  await ana.page.getByRole("menuitem", { name: "Mute in chat" }).click();
  await expect(playerItem(ana.page, "Ben")).toContainText("Muted");
  await withFloatOpen(ben.page, "Chat", (chat) => expect(chat).toContainText("The host muted you.", { timeout: 1_000 }));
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
  // Everyone is told the log is on (header pill); the hand log shows the hand by street (P10).
  await expect(cat.page.getByTestId("table-header")).toContainText("Live log on");
  await startGame(ana);
  await ben.page.getByRole("button", { name: "Hand log" }).click();
  // P11b: if the acting seat is under the panel it starts as the rail; open it from there.
  await withFloatOpen(ben.page, "Hand log", async (log) => {
    await expect(log).toContainText("The live log is on: everyone at this table can read it.", { timeout: 1_000 });
    await expect(log.getByRole("region", { name: "Hand 1" })).toContainText("Ana dealer", { timeout: 1_000 });
    await expect(log).toContainText("You post 2", { timeout: 1_000 }); // Ben's own big blind, in the second person
  });
  await ben.page.screenshot({ path: test.info().outputPath("live-log.png") });
  await ben.page.keyboard.press("Escape");

  // Reactions: from either seat, seen by everyone, including Cat without a seat.
  await ana.page.getByRole("button", { name: "Reactions" }).click();
  await ana.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "fire" }).click();
  for (const p of [ben, cat]) await expect(p.page.getByRole("img", { name: "Reaction 🔥" })).toBeVisible();
  await ben.page.getByRole("button", { name: "Reactions" }).click();
  await ben.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "clapping hands" }).click();
  for (const p of [ana, cat]) await expect(p.page.getByRole("img", { name: "Reaction 👏" })).toBeVisible();
  // The tray is disabled during the 2 s cooldown: wait for it to come back instead of sleeping (QA-15).
  await ana.page.getByRole("button", { name: "Reactions" }).click();
  const joy = ana.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "face with tears of joy" });
  await expect(joy).toBeEnabled();
  await joy.click();
  await expect(ben.page.getByRole("img", { name: "Reaction 😂" })).toBeVisible();
  await expect(ana.page.getByRole("alert")).toHaveCount(0); // no "too fast" notice
  // Quick phrases (P12, NEW): from the same tray, shown beside the seat.
  await ben.page.getByRole("button", { name: "Reactions" }).click();
  const nice = ben.page.getByRole("group", { name: "Reactions" }).getByRole("button", { name: "Nice hand" });
  await expect(nice).toBeEnabled();
  await nice.click();
  for (const p of [ana, cat]) await expect(p.page.getByRole("status", { name: "Reaction: Nice hand" })).toBeVisible();
});
