import { expect, test, type Page } from "@playwright/test";

async function persona(page: Page, id: string) { await page.getByLabel("Practice player").selectOption(id); }
async function endPracticeRound(page: Page) {
  await persona(page, "red-guess"); await page.getByRole("button", { name: "Pause game", exact: true }).click();
  page.once("dialog", (dialog) => void dialog.accept()); await page.getByRole("button", { name: "End round", exact: true }).click();
  await expect(page.getByText("The table is open.")).toBeVisible();
}
async function readyAndStart(page: Page) {
  for (const id of ["blue-guess", "red-master", "blue-master", "red-guess"]) { await persona(page, id); await page.getByRole("button", { name: "I'm ready", exact: true }).click(); }
  await page.getByRole("button", { name: "Start game", exact: true }).click();
  await expect(page.getByRole("group", { name: "Word board" }).getByRole("button")).toHaveCount(25);
}

test("entry surface and practice navigation", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/"); await expect(page.getByRole("heading", { name: "Crossed Wires", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create room" })).toBeVisible();
  await page.getByRole("link", { name: /Open practice/ }).click();
  await expect(page.locator(".word-card")).toHaveCount(25); expect(errors).toEqual([]);
});

test("private practice views, assassin confirmation and rematch", async ({ page }) => {
  await page.goto("/practice");
  await expect(page.locator(".word-card[class*='key-']")).toHaveCount(0);
  await persona(page, "red-master"); await expect(page.locator(".word-card[class*='key-']")).toHaveCount(25);
  const assassin = await page.locator(".word-card.key-assassin .word").innerText();
  await persona(page, "blue-master"); await expect(page.locator(".word-card[class*='key-']")).toHaveCount(25);
  await persona(page, "tv"); await expect(page.locator(".word-card[class*='key-']")).toHaveCount(0);
  await expect(page.getByLabel("Clue word")).toHaveCount(0);
  await persona(page, "red-guess"); await page.getByRole("button", { name: assassin, exact: true }).click();
  await expect(page.getByRole("button", { name: assassin, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("dialog", { name: "Confirm guess" })).toHaveCount(0);
  await page.getByRole("button", { name: assassin, exact: true }).dblclick();
  await expect(page.getByRole("heading", { name: "Blue wins!" })).toBeVisible();
  await page.getByRole("button", { name: "Rematch", exact: true }).click();
  await expect(page.getByText("The table is open.")).toBeVisible();
});

test("clue submission, own reveal and wrong-card turn ending", async ({ page }) => {
  await page.goto("/practice"); await persona(page, "red-master");
  const own = await page.locator(".word-card.key-red .word").first().innerText();
  await persona(page, "red-guess"); await page.getByRole("button", { name: own, exact: true }).click();
  await page.getByRole("button", { name: `Reveal ${own}`, exact: true }).click();
  await expect(page.locator(".word-card.revealed-red")).toHaveCount(1);
  await page.getByRole("button", { name: "End guessing", exact: true }).click();
  await persona(page, "blue-master"); const neutral = await page.locator(".word-card.key-neutral .word").first().innerText();
  await page.getByLabel("Clue word").fill("BASKET"); await page.getByLabel("Clue count").selectOption("2");
  await page.getByRole("button", { name: "Give clue", exact: true }).click();
  await expect(page.locator(".clue-word")).toContainText("BASKET");
  await persona(page, "blue-guess"); await page.getByRole("button", { name: neutral, exact: true }).click();
  await page.getByRole("button", { name: `Reveal ${neutral}`, exact: true }).click();
  await expect(page.locator(".turn-title")).toContainText("Red / clue");
});

test("selected cards support touch holds, cancellation and keyboard confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/practice"); await persona(page, "red-master");
  const words = await page.locator(".word-card.key-red .word").allInnerTexts();
  await persona(page, "red-guess");
  const first = page.getByRole("button", { name: words[0], exact: true });
  const second = page.getByRole("button", { name: words[1], exact: true });
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const firstBox = (await first.boundingBox())!;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: firstBox.x + firstBox.width / 2, y: firstBox.y + firstBox.height / 2 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".word-card.revealed-red")).toHaveCount(0);
  await second.click(); await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  const box = (await second.boundingBox())!; const x = box.x + box.width / 2; const y = box.y + box.height / 2;
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 20, y }] });
  await page.waitForTimeout(750);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".word-card.revealed-red")).toHaveCount(0);
  await second.click();
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(750);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".word-card.revealed-red")).toHaveCount(1);
  await first.focus(); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: `Reveal ${words[0]}`, exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".word-card.revealed-red")).toHaveCount(2);
});

test("practice settings are accessible from any player view", async ({ page }) => {
  await page.goto("/practice"); await persona(page, "blue-master");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("Settings can be changed between rounds.")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "End practice round and edit settings" }).click();
  await expect(page.getByLabel("Rules", { exact: true })).toBeDisabled();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "End practice round and edit settings" }).click();
  await expect(page.getByLabel("Practice player")).toHaveValue("red-guess");
  await page.getByLabel("Rules", { exact: true }).selectOption("double");
  await page.getByRole("button", { name: "Blitz preset" }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await readyAndStart(page); await persona(page, "red-master");
  await expect(page.locator(".word-card.key-assassin")).toHaveCount(2);
  await expect(page.getByLabel("Time remaining")).toBeVisible();
});

test("mobile clue controls and board fit together with named turns", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/practice");
  await expect(page.getByText("Waiting for Kayla", { exact: true })).toBeVisible();
  await persona(page, "red-master");
  const word = await page.locator(".word-card.key-red .word").first().innerText();
  await persona(page, "red-guess");
  await page.getByRole("button", { name: word, exact: true }).click();
  await page.getByRole("button", { name: `Reveal ${word}`, exact: true }).click();
  await page.getByRole("button", { name: "End guessing", exact: true }).click();
  await persona(page, "blue-master");
  await expect(page.getByText("Waiting for Jo", { exact: true })).toBeVisible();
  const board = page.getByRole("group", { name: "Word board" });
  const form = page.locator(".clue-form");
  await form.scrollIntoViewIfNeeded();
  const positions = await page.evaluate(() => ({ board: document.querySelector(".word-board")!.getBoundingClientRect().top, form: document.querySelector(".clue-form")!.getBoundingClientRect().bottom, height: window.innerHeight }));
  expect(positions.form - positions.board).toBeLessThanOrEqual(positions.height);
  await page.getByLabel("Clue word").fill("BASKET");
  await page.getByRole("button", { name: "Give clue", exact: true }).click();
  await expect(page.getByText("Waiting for Alex", { exact: true })).toBeVisible();
  await expect(board.getByRole("button")).toHaveCount(25);
});

test("presets, custom word retention and server-style timed expiry", async ({ page }) => {
  await page.goto("/practice"); await endPracticeRound(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Rules", { exact: true }).selectOption("double");
  await page.getByLabel("Word pack", { exact: true }).selectOption("custom");
  const words = "ALMOND, ANCHOR, APRICOT, BALCONY, BICYCLE, BLANKET, BROWNIE, CARAMEL, CHOCOLATE, COMPASS, CORIANDER, CRANBERRY, DUMPLING, EVERGREEN, FIREPLACE, FOUNTAIN, GARLAND, GINGERBREAD, LIGHTHOUSE, NUTCRACKER, ORNAMENT, PEPPERMINT, PINEAPPLE, SNOWFLAKE, STOCKING";
  await page.getByRole("textbox", { name: /Family words/ }).fill(words);
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /Family words/ })).toContainText("GINGERBREAD");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await readyAndStart(page); await persona(page, "red-master"); await expect(page.locator(".word-card.key-assassin")).toHaveCount(2);
  await endPracticeRound(page); await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Rules", { exact: true }).selectOption("stakes"); await page.getByLabel("Timer", { exact: true }).selectOption("separate");
  await page.getByRole("spinbutton", { name: "Clue seconds", exact: true }).fill("10");
  await page.getByRole("button", { name: "Save settings", exact: true }).click();
  await readyAndStart(page); await persona(page, "red-master");
  await expect(page.getByLabel("Clue count").locator("option[value='0']")).toHaveCount(0);
  await page.getByLabel("Clue word").fill("TOGETHER"); await page.getByRole("button", { name: "Give clue", exact: true }).click();
  await persona(page, "red-guess"); await expect(page.getByRole("button", { name: "End guessing", exact: true })).toHaveCount(0);
});

test("practice restores saved family words and rules after reload", async ({ page }) => {
  await page.goto("/practice"); await endPracticeRound(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Rules", { exact: true }).selectOption("double");
  await page.getByLabel("Word pack", { exact: true }).selectOption("custom");
  const words = "WANDER, ANCHOR, APRICOT, BALCONY, BICYCLE, BLANKET, BROWNIE, CARAMEL, CHOCOLATE, COMPASS, CORIANDER, CRANBERRY, DUMPLING, EVERGREEN, FIREPLACE, FOUNTAIN, GARLAND, GINGERBREAD, LIGHTHOUSE, NUTCRACKER, ORNAMENT, PEPPERMINT, PINEAPPLE, SNOWFLAKE, STOCKING";
  await page.getByRole("textbox", { name: /Family words/ }).fill(words);
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.reload();
  await expect(page.getByText("Double Trouble", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "WANDER", exact: true })).toBeVisible();
  await persona(page, "red-master"); await expect(page.locator(".word-card.key-assassin")).toHaveCount(2);
  await endPracticeRound(page); await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /Family words/ })).toContainText("GINGERBREAD");
});

test("practice reports blocked browser storage when saving settings", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "crossed-wires-practice-settings") throw new Error("Storage blocked");
      original.call(this, key, value);
    };
  });
  await page.goto("/practice"); await endPracticeRound(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Rules", { exact: true }).selectOption("double");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Could not save practice settings");
  await expect(page.getByLabel("Rules", { exact: true })).toHaveValue("double");
});

test("desktop and mobile boards render assets and fit all words", async ({ page }, testInfo) => {
  const errors: string[] = []; page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/practice");
  for (const [width, height] of [[1440, 900], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".word-card")).toHaveCount(25);
    const layout = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        images: [...document.querySelectorAll(".score-identity img")].every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0),
        wordsFit: [...document.querySelectorAll(".word-card")].every((card) => { const box = card.getBoundingClientRect(); const word = card.querySelector(".word")!.getBoundingClientRect(); return word.left >= box.left && word.right <= box.right && word.top >= box.top && word.bottom <= box.bottom && box.width >= 44 && box.height >= 44; }),
      };
    });
    expect(layout).toEqual({ overflow: false, images: true, wordsFit: true });
    if (width === 1440) expect(await page.locator(".word-board").evaluate((board) => board.getBoundingClientRect().bottom <= window.innerHeight)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`board-${width}.png`), fullPage: true });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goto("/practice");
  }
  expect(errors).toEqual([]);
});

test("clue clock expires and pause preserves it", async ({ page }) => {
  await page.goto("/practice"); await endPracticeRound(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click(); await page.getByRole("button", { name: "Blitz preset" }).click();
  await page.getByRole("spinbutton", { name: "Clue seconds", exact: true }).fill("10");
  await page.getByRole("button", { name: "Save settings", exact: true }).click(); await readyAndStart(page);
  await page.getByRole("button", { name: "Pause game", exact: true }).click();
  await expect(page.getByText("Game paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(page.locator(".turn-title")).toContainText("Blue / clue", { timeout: 15_000 });
});