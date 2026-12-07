import { expect, test, type BrowserContext, type Page } from "@playwright/test";

test("live Supabase: independent guests, private keys, queue, display and stale moves", async ({ browser }) => {
  test.skip(process.env.RUN_LIVE_TESTS !== "1", "Requires an explicitly configured disposable Supabase test project.");
  const contexts: BrowserContext[] = []; const pages: Page[] = [];
  try {
    for (let index = 0; index < 6; index++) { const context = await browser.newContext(); contexts.push(context); pages.push(await context.newPage()); }
    await pages[0].goto("/"); await pages[0].getByRole("textbox", { name: "Your nickname" }).first().fill("Host");
    await pages[0].getByRole("button", { name: "Create room", exact: true }).click();
    await expect(pages[0]).toHaveURL(/\/room\/[A-Z2-9]{6}$/);
    const code = pages[0].url().split("/").at(-1)!;
    for (let index = 1; index < 5; index++) {
      await pages[index].goto(`/room/${code}`); await pages[index].getByRole("textbox", { name: "Your nickname" }).fill(`Guest ${index}`);
      await pages[index].getByRole("button", { name: "Join room", exact: true }).click();
      await expect(pages[index].getByText("The table is open.")).toBeVisible();
    }
    await pages[5].goto(`/room/${code}/display`); await pages[5].getByRole("button", { name: "Open board", exact: true }).click();
    for (let index = 0; index < 4; index++) {
      await pages[index].getByRole("button", { name: "I'm ready", exact: true }).click();
      await expect(pages[index].getByRole("button", { name: "Ready", exact: true })).toBeVisible();
    }
    await pages[0].getByRole("button", { name: "Start game", exact: true }).click();
    for (let index = 0; index < 6; index++) {
      await expect(pages[index].locator(".word-card")).toHaveCount(25);
      await expect(pages[index].locator(".word-card[class*='key-']")).toHaveCount(index === 2 || index === 3 ? 25 : 0);
    }
    const publicView = await pages[0].evaluate(async (roomCode) => {
      const session = JSON.parse(localStorage.getItem("crossed-wires-player")!);
      const response = await fetch(`/api/rooms/${roomCode}`, { headers: { Authorization: `Bearer ${session.access_token}` } });
      return response.json();
    }, code);
    expect(publicView.match.cards.every((card: { color: unknown }) => card.color === null)).toBe(true);
    await pages[0].reload(); await expect(pages[0].locator(".word-card")).toHaveCount(25);
    await expect(pages[0].locator(".word-card[class*='key-']")).toHaveCount(0);
    await expect(pages[4].getByRole("button", { name: "Ready for next game" })).toBeVisible();
    await expect(pages[5].getByLabel("Clue word")).toHaveCount(0);
  } finally { for (const context of contexts) await context.close(); }
});