// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blocksOn } from "@/state/selectors";
import { useStore } from "@/state/store";
import { setCommandPaletteOpen, useUi } from "@/state/ui";
import { NOW, polyfillDom, seededStore } from "@/test/harness";
import { CommandPalette } from "./CommandPalette";

polyfillDom();

beforeEach(async () => {
  await seededStore();
  useStore.setState({ view: "quests" });
  act(() => setCommandPaletteOpen(true));
});
afterEach(() => {
  cleanup();
  setCommandPaletteOpen(false);
});

const type = (text: string) => fireEvent.change(screen.getByRole("combobox"), { target: { value: text } });
const option = (name: string) => screen.getByRole("option", { name: new RegExp(name) });

describe("CommandPalette", () => {
  it("logs time from plain words", () => {
    render(<CommandPalette />);
    const before = blocksOn(useStore.getState().data, NOW.day).filter((b) => b.layer === "actual").length;
    type("thesis 45");
    fireEvent.click(option("^Log 45m on Thesis$"));
    const actuals = blocksOn(useStore.getState().data, NOW.day).filter((b) => b.layer === "actual");
    expect(actuals).toHaveLength(before + 1);
    expect(useUi.getState().commandPaletteOpen).toBe(false);
  });

  it("starts a timer", () => {
    render(<CommandPalette />);
    type("start exer");
    fireEvent.click(option("^Start a timer on Exercise$"));
    const id = useUi.getState().runningBlockId;
    expect(id && useStore.getState().data.blocks[id]?.goalId).toBe("seed-goal-exercise");
  });

  it("goes to a day typed the way people write it", () => {
    render(<CommandPalette />);
    type("14 mar");
    fireEvent.click(option("^Go to Sat 14 Mar 2026$"));
    expect(useStore.getState()).toMatchObject({ cursor: "2026-03-14", view: "day" });
  });

  it("finds highlights and opens the year on one", () => {
    render(<CommandPalette />);
    type("river");
    fireEvent.click(option("Dinner at the new place by the river"));
    expect(useStore.getState()).toMatchObject({ view: "year", cursor: "2026-10-01" });
  });

  it("offers the year view", () => {
    render(<CommandPalette />);
    type("year");
    fireEvent.click(option("Calendar: year"));
    expect(useStore.getState().view).toBe("year");
  });
});
