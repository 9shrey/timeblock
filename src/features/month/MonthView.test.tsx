// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { blocksOn } from "@/state/selectors";
import { useStore } from "@/state/store";
import { polyfillDom, seededStore } from "@/test/harness";
import { MonthView } from "./MonthView";

polyfillDom();

beforeEach(async () => {
  await seededStore();
  useStore.setState({ view: "month" });
});
afterEach(cleanup);

const cell = (day: string) => screen.getByRole("button", { name: new RegExp(`^Open ${day} in Day view`) });

describe("MonthView", () => {
  it("shows what was logged on past days and the plan ahead, with plain totals", () => {
    render(<MonthView />);
    const data = useStore.getState().data;
    const past = cell("2026-10-20");
    const logged = blocksOn(data, "2026-10-20").filter((b) => b.layer === "actual" && b.title.trim());
    expect(past.textContent).toContain(logged[0]!.title.trim());
    expect(past.textContent).toMatch(/\dh( \d+m)? logged$/);
    const ahead = cell("2026-10-23");
    expect(ahead.textContent).toMatch(/planned$/);
    expect(screen.queryByText(/P \d/)).toBeNull();
    expect(document.body.textContent).not.toContain(" · A ");
  });

  it("puts the day's highlight first", () => {
    render(<MonthView />);
    const day = cell("2026-10-19");
    expect(day.getAttribute("aria-label")).toBe("Open 2026-10-19 in Day view: Finished the related-work section");
    const lines = [...day.querySelectorAll(":scope > span")].map((s) => s.textContent);
    expect(lines[1]).toBe("Finished the related-work section");
  });
});
