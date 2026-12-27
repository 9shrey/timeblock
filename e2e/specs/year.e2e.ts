import { browser, $, expect } from "@wdio/globals";
import { gotoView, key, openSeeded, snap, toastTexts, waitForText, yearDay } from "../helpers";

/** What the entry line says about what was typed. */
const SLOT = 'form output[aria-live="polite"]';

describe("Year view (native)", () => {
  beforeEach(async () => {
    await openSeeded();
    await gotoView("Year");
  });

  it("shows the year's highlights in place and refuses days still to come", async () => {
    await waitForText("h1", "2026");
    expect(await browser.execute(() => document.querySelector("main h2")?.textContent)).toMatch(/^\d+ days worth remembering so far$/);
    await expect(yearDay("Monday 19 October 2026")).toHaveAttribute("aria-label", "Monday 19 October 2026: Finished the related-work section");
    await expect(yearDay("Thursday 22 October 2026")).toHaveAttribute("aria-disabled", "true");
    await snap("year");
  });

  it("writes a day's line in the popover; Esc leaves it, Enter keeps it", async () => {
    await yearDay("Tuesday 13 October 2026").click();
    const line = $('[role="dialog"] textarea');
    await line.setValue("Not this one");
    await key("Escape");
    await expect(yearDay("Tuesday 13 October 2026")).toHaveAttribute("aria-label", "Tuesday 13 October 2026");

    await yearDay("Tuesday 13 October 2026").click();
    await $('[role="dialog"] textarea').setValue("Saw the comet at 4 am");
    await key("Enter");
    await expect($('[role="dialog"]')).not.toBeExisting();
    await expect(yearDay("Tuesday 13 October 2026")).toHaveAttribute("aria-label", "Tuesday 13 October 2026: Saw the comet at 4 am");
    await snap("year-popover-saved");
  });

  it("adds a day from the entry line, asking before it replaces one", async () => {
    const entry = $('input[aria-label="Add a day"]');
    await entry.setValue("14 mar moved into the new flat");
    await waitForText(SLOT, "Sat 14 March");
    await key("Enter");
    await expect(yearDay("Saturday 14 March 2026")).toHaveAttribute("aria-label", "Saturday 14 March 2026: moved into the new flat");

    await entry.setValue("14 mar got the keys");
    await waitForText(SLOT, "Replaces 14 Mar's line");
    await key("Enter");
    await waitForText(SLOT, "Enter again to replace");
    await key("Enter");
    await expect(yearDay("Saturday 14 March 2026")).toHaveAttribute("aria-label", "Saturday 14 March 2026: got the keys");

    await entry.setValue("25 dec presents");
    await waitForText(SLOT, "Fri 25 December is still to come");
  });

  it("moves between days with the arrow keys and leaves the cursor alone", async () => {
    await yearDay("Wednesday 21 October 2026").click();
    await key("Escape"); // closes the popover, focus back on the day
    await key("ArrowLeft");
    await key("ArrowUp");
    expect(await browser.execute(() => document.activeElement?.getAttribute("aria-label"))).toBe("Sunday 20 September 2026");
    await key("Enter");
    await expect($('[role="dialog"]')).toHaveAttribute("aria-label", "Sunday 20 September");
    await key("Escape");
    // The top bar still shows the same year, and the Day view still opens on today.
    await waitForText("h1", "2026");
    await gotoView("Day");
    await expect($("h1")).toHaveText(expect.stringContaining("21 Oct 2026"));
  });

  it("jumps to a month typed on its own", async () => {
    await $('input[aria-label="Add a day"]').setValue("march");
    await waitForText(SLOT, "Enter jumps to March");
    await key("Enter");
    expect(await browser.execute(() => document.activeElement?.getAttribute("aria-label"))).toBe("Sunday 1 March 2026");
  });

  it("steps a year with [ and ]", async () => {
    await key("[");
    await waitForText("h1", "2025");
    await key("]");
    await key("]");
    await waitForText("h1", "2027");
    await waitForText("main h2", "2027 hasn't happened yet");
  });
});

describe("Highlights elsewhere (native)", () => {
  it("Quests keeps today's highlight and brings one back", async () => {
    await openSeeded(undefined, { view: "quests" });
    const field = $('input[aria-label="Today\'s highlight"]');
    await field.setValue("Fixed the flaky test");
    await key("Enter");
    await expect($("button*=A year ago today")).toBeDisplayed();
    await gotoView("Year");
    await expect(yearDay("Wednesday 21 October 2026")).toHaveAttribute("aria-label", "Wednesday 21 October 2026: Fixed the flaky test");
  });

  it("the block menu makes a block the day's highlight", async () => {
    await openSeeded();
    await key("["); // Tuesday, where the logged blocks are confirmed
    const block = $('[data-item][aria-label^="Actual"]');
    const label = await block.getAttribute("aria-label");
    await block.click({ button: "right" });
    await $('[role="menuitem"]*=Make it the day').click();
    await browser.waitUntil(async () => (await toastTexts()).some((t) => t.startsWith("The highlight of Tue 20 Oct")), { timeout: 3000 });
    expect(label).toContain("Actual");
  });

  it("Month view shows plain totals with the highlight first", async () => {
    await openSeeded();
    await gotoView("Month");
    const text = await browser.execute(() => (document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " "));
    expect(text).not.toMatch(/P \d+h · A/);
    await expect($('button[aria-label^="Open 2026-10-19 in Day view"]')).toHaveAttribute("aria-label", "Open 2026-10-19 in Day view: Finished the related-work section");
    await snap("month");
  });
});

describe("Highlights in the Day view and the palette (native)", () => {
  beforeEach(async () => {
    await openSeeded();
  });

  it("the Day view shows the day's highlight beside the date", async () => {
    await key("[");
    await key("[");
    await expect($('header button[aria-label^="Highlight: Finished the related-work section"]')).toBeDisplayed();
  });

  it("Ctrl+K finds a highlight and opens the year on it", async () => {
    await key("Control", "k");
    await $('[role="combobox"]').setValue("river");
    await $('[role="option"]*=Dinner at the new place by the river').click();
    await waitForText("h1", "2026");
    await expect(yearDay("Thursday 1 October 2026")).toBeDisplayed();
  });
});

describe("Command palette words (native)", () => {
  beforeEach(async () => {
    await openSeeded();
  });

  it("goes to a day typed as words", async () => {
    await key("Control", "k");
    await $('[role="combobox"]').setValue("14 mar");
    await $('[role="option"]*=Go to Sat 14 Mar 2026').click();
    await expect($("h1")).toHaveText(expect.stringContaining("14 Mar 2026"));
  });

  it('logs time from "thesis 45", with Undo on the toast', async () => {
    await key("Control", "k");
    await $('[role="combobox"]').setValue("thesis 45");
    await $('[role="option"]*=Log 45m on Thesis').click();
    await browser.waitUntil(async () => (await toastTexts()).some((t) => t.includes("Logged 45m of Thesis") && t.includes("Undo")), { timeout: 3000 });
  });
});
