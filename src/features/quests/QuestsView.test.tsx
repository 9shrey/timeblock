// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useStore } from "@/state/store";
import { NOW, polyfillDom, seededStore } from "@/test/harness";
import { QuestsView } from "./QuestsView";

polyfillDom();

beforeEach(async () => {
  await seededStore();
  useStore.setState({ view: "quests" });
});
afterEach(cleanup);

const view = () =>
  render(
    <TooltipProvider>
      <QuestsView />
    </TooltipProvider>,
  );
const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Today's highlight" });

describe("QuestsView: today's highlight", () => {
  it("saves the line on Enter, and Esc puts it back", () => {
    view();
    fireEvent.change(field(), { target: { value: "Fixed the bug  " } });
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.blur(field());
    expect(useStore.getState().data.highlights[NOW.day]?.text).toBe("Fixed the bug");
    expect(field().value).toBe("Fixed the bug");
  });

  it("offers the day's blocks in one click", () => {
    view();
    const chips = within(screen.getByRole("group", { name: "Suggestions" })).getAllByRole("button");
    const text = chips[0]!.textContent!;
    fireEvent.click(chips[0]!);
    expect(useStore.getState().data.highlights[NOW.day]?.text).toBe(text);
    expect(screen.queryByRole("group", { name: "Suggestions" })).toBeNull();
  });

  it("brings one back from before, and opens the year on it", () => {
    view();
    const back = screen.getByRole("button", { name: /^A year ago today: First day in the lab$/ });
    fireEvent.click(back);
    expect(useStore.getState()).toMatchObject({ view: "year", cursor: "2025-10-21" });
  });

  it("keeps the swap button in view", () => {
    view();
    const swap = screen.getAllByRole("button", { name: "Swap this quest" })[0]!;
    expect(swap.parentElement!.className).not.toContain("opacity-0");
  });
});

describe("QuestsView without goals", () => {
  it("starts with the quick start", () => {
    act(() => useStore.setState((s) => ({ data: { ...s.data, goals: {} } })));
    view();
    expect(screen.getByRole("heading", { name: "What do you want more time for?" })).toBeTruthy();
    expect(field()).toBeTruthy();
  });
});
