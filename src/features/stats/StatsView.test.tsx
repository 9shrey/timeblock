// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useStore } from "@/state/store";
import { polyfillDom, seededStore } from "@/test/harness";
import { NavRail } from "@/app/NavRail";
import { TopBar } from "@/app/TopBar";
import { StatsView } from "./StatsView";

polyfillDom();

beforeEach(async () => {
  await seededStore();
  useStore.setState({ view: "stats", statsPeriod: "week" });
});
afterEach(cleanup);

function renderStats() {
  return render(
    <TooltipProvider>
      <NavRail />
      <TopBar />
      <StatsView />
    </TooltipProvider>,
  );
}

const figure = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement!;

describe("StatsView", () => {
  it("shows the week with its review, in goal order", () => {
    renderStats();
    expect(screen.getByRole("radio", { name: "Week" })).toHaveProperty("ariaChecked", "true");
    expect(figure("Time logged").textContent).toBe("Time logged6h 30m2h 10m a day");
    expect(screen.getAllByTestId("status").map((s) => s.textContent)).toEqual(["Behind", "On pace", "Watch", "In progress"]);
    expect(screen.getByRole("textbox", { name: "Reflection" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Unconfirmed days" }).textContent).toContain("2 days this week");
    expect(screen.getByRole("button", { name: "Stats (2 days to review)" })).toBeTruthy();
  });

  it("switches period from the top bar and steps by it", () => {
    renderStats();
    fireEvent.click(screen.getByRole("radio", { name: "Month" }));
    expect(useStore.getState().statsPeriod).toBe("month");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("October 2026");
    expect(screen.queryByRole("textbox", { name: "Reflection" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(useStore.getState().cursor).toBe("2026-09-21");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("September 2026");
  });

  it("shows records for all time", () => {
    renderStats();
    fireEvent.click(screen.getByRole("radio", { name: "All time" }));
    expect(screen.getByRole("heading", { name: "Records" })).toBeTruthy();
    expect(figure("Level")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Previous/ })).toBeNull();
  });

  it("invites logging when nothing has been logged yet", async () => {
    const repo = await seededStore();
    await repo.replaceAll({ ...(await repo.exportAll()), blocks: [], dayQuests: [] });
    const { reloadAll } = await import("@/state/store");
    await reloadAll();
    useStore.setState({ view: "stats", statsPeriod: "all" });
    renderStats();
    expect(screen.getByText("Nothing logged yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Today's quests/ }));
    expect(useStore.getState().view).toBe("quests");
  });
});
