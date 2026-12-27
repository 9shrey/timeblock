// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useStore } from "@/state/store";
import { polyfillDom, seededStore } from "@/test/harness";
import { TopBar } from "./TopBar";

polyfillDom();

beforeEach(async () => {
  await seededStore();
});
afterEach(cleanup);

const bar = () =>
  render(
    <TooltipProvider>
      <TopBar />
    </TooltipProvider>,
  );

describe("TopBar in the Day view", () => {
  it("shows the day's highlight and opens the year on it", () => {
    act(() => useStore.setState({ view: "day", cursor: "2026-10-19" }));
    bar();
    fireEvent.click(screen.getByRole("button", { name: "Highlight: Finished the related-work section. Open the year" }));
    expect(useStore.getState()).toMatchObject({ view: "year", cursor: "2026-10-19" });
  });

  it("shows nothing on a day without one", () => {
    act(() => useStore.setState({ view: "day", cursor: "2026-10-20" }));
    bar();
    expect(screen.queryByRole("button", { name: /^Highlight:/ })).toBeNull();
  });

  it("shows the year in the Year view, without the calendar menu", () => {
    act(() => useStore.setState({ view: "year" }));
    bar();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2026");
    expect(screen.queryByRole("button", { name: "More calendar actions" })).toBeNull();
  });
});
