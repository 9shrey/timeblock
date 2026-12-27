// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { countInYear } from "@/domain/highlights";
import { useStore } from "@/state/store";
import { NOW, polyfillDom, seededStore } from "@/test/harness";
import { YearView } from "./YearView";

polyfillDom();

beforeEach(async () => {
  await seededStore();
  useStore.setState({ view: "year" });
});
afterEach(cleanup);

const highlights = () => useStore.getState().data.highlights;
const day = (label: RegExp) => screen.getByRole("gridcell", { name: label });
const entry = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Add a day" });
const slot = () => entry().parentElement!.querySelector("output")!.textContent;

describe("YearView", () => {
  it("shows twelve months, the year's highlights in place and future days as plain numbers", () => {
    render(<YearView />);
    expect(screen.getAllByRole("row")).toHaveLength(12);
    const n = countInYear(highlights(), 2026);
    expect(screen.getByRole("heading").textContent).toBe(`${n} days worth remembering so far`);
    expect(day(/^Monday 19 October 2026: Finished the related-work section$/).tagName).toBe("BUTTON");
    expect(day(/^Thursday 22 October 2026$/).getAttribute("aria-disabled")).toBe("true");
    // The cursor stays put: only today (the latest live day) is in the tab order.
    expect(screen.getAllByRole("gridcell").filter((c) => c.getAttribute("tabindex") === "0").map((c) => c.dataset.day)).toEqual([NOW.day]);
  });

  it("moves focus with the arrow keys without touching the cursor", () => {
    render(<YearView />);
    const today = day(/^Wednesday 21 October 2026/);
    today.focus();
    fireEvent.keyDown(today, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(day(/^Tuesday 20 October 2026/));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(day(/^Sunday 20 September 2026/));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    // Never past today.
    expect(document.activeElement).toBe(today);
    expect(useStore.getState().cursor).toBe(NOW.day);
  });

  it("writes a day's line in the popover: Enter keeps it, Esc leaves it", () => {
    render(<YearView />);
    fireEvent.click(day(/^Tuesday 13 October 2026$/));
    const dialog = screen.getByRole("dialog", { name: "Tuesday 13 October" });
    const line = within(dialog).getByRole("textbox");
    fireEvent.change(line, { target: { value: "Nothing special" } });
    fireEvent.keyDown(line, { key: "Escape" });
    expect(highlights()["2026-10-13"]).toBeUndefined();

    fireEvent.click(day(/^Tuesday 13 October 2026$/));
    const again = within(screen.getByRole("dialog")).getByRole("textbox");
    fireEvent.change(again, { target: { value: "  Saw the comet  " } });
    fireEvent.keyDown(again, { key: "Enter" });
    expect(highlights()["2026-10-13"]?.text).toBe("Saw the comet");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(day(/^Tuesday 13 October 2026: Saw the comet$/)).toBeTruthy();
  });

  it("offers the day's blocks in one click, and Open day goes there", () => {
    render(<YearView />);
    fireEvent.click(day(/^Tuesday 20 October 2026$/));
    const suggestions = within(screen.getByRole("group", { name: "Suggestions" })).getAllByRole("button");
    expect(suggestions.length).toBeGreaterThan(0);
    const text = suggestions[0]!.querySelector(".truncate")!.textContent!;
    fireEvent.click(suggestions[0]!);
    expect(highlights()["2026-10-20"]?.text).toBe(text);

    fireEvent.click(day(/^Tuesday 20 October 2026/));
    fireEvent.click(screen.getByRole("button", { name: "Open day" }));
    expect(useStore.getState()).toMatchObject({ view: "day", cursor: "2026-10-20" });
  });

  it("adds a line from the entry line, warns before replacing and refuses the future", () => {
    render(<YearView />);
    fireEvent.change(entry(), { target: { value: "14 mar moved" } });
    expect(slot()).toBe("Sat 14 March");
    expect(day(/^Saturday 14 March 2026/).className).toContain("inset-ring-2");
    fireEvent.submit(entry().form!);
    expect(highlights()["2026-03-14"]?.text).toBe("moved");
    expect(entry()).toHaveProperty("value", "");

    fireEvent.change(entry(), { target: { value: "14 mar got the keys" } });
    expect(slot()).toBe("Replaces 14 Mar's line");
    fireEvent.submit(entry().form!);
    expect(highlights()["2026-03-14"]?.text).toBe("moved");
    expect(slot()).toBe("Enter again to replace");
    fireEvent.submit(entry().form!);
    expect(highlights()["2026-03-14"]?.text).toBe("got the keys");

    fireEvent.change(entry(), { target: { value: "25 dec presents" } });
    expect(slot()).toBe("Fri 25 December is still to come");
    fireEvent.submit(entry().form!);
    expect(highlights()["2026-12-25"]).toBeUndefined();
  });

  it("asks the question when a year has nothing yet", () => {
    act(() => useStore.setState({ cursor: "2024-05-01" }));
    render(<YearView />);
    expect(screen.getByRole("heading").textContent).toBe("What was worth remembering in 2024?");
    expect(slot()).toBe("A rough date is fine");
  });
});

describe("YearView popover", () => {
  it("keeps the line on a click away", async () => {
    render(<YearView />);
    fireEvent.click(day(/^Tuesday 13 October 2026$/));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Quiet day" } });
    // Radix starts listening for outside clicks a tick after opening.
    await act(() => new Promise((r) => setTimeout(r, 10)));
    fireEvent.pointerDown(screen.getByRole("heading"));
    fireEvent.click(screen.getByRole("heading"));
    expect(highlights()["2026-10-13"]?.text).toBe("Quiet day");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the line when another day is clicked, and opens that one", async () => {
    render(<YearView />);
    fireEvent.click(day(/^Tuesday 13 October 2026$/));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Quiet day" } });
    await act(() => new Promise((r) => setTimeout(r, 10)));
    const other = day(/^Wednesday 14 October 2026$/);
    fireEvent.pointerDown(other);
    fireEvent.click(other);
    expect(highlights()["2026-10-13"]?.text).toBe("Quiet day");
    expect(screen.getByRole("dialog", { name: "Wednesday 14 October" })).toBeTruthy();
  });

  it("removes a line", () => {
    render(<YearView />);
    fireEvent.click(day(/^Monday 19 October 2026/));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(highlights()["2026-10-19"]).toBeUndefined();
  });
});

describe("YearView extras", () => {
  it("jumps to a month typed on its own", () => {
    render(<YearView />);
    fireEvent.change(entry(), { target: { value: "march" } });
    expect(slot()).toBe("Enter jumps to March");
    fireEvent.submit(entry().form!);
    expect(document.activeElement).toBe(day(/^Sunday 1 March 2026/));
    expect(entry().value).toBe("");
  });

  it("offers the year as text once it has a line", () => {
    render(<YearView />);
    expect(screen.getByRole("button", { name: "Export as text" })).toBeTruthy();
    cleanup();
    act(() => useStore.setState({ cursor: "2024-05-01" }));
    render(<YearView />);
    expect(screen.queryByRole("button", { name: "Export as text" })).toBeNull();
  });
});
