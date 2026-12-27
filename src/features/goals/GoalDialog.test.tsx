// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { goalList } from "@/state/selectors";
import { useStore } from "@/state/store";
import { polyfillDom, seededStore } from "@/test/harness";
import { GoalDialog } from "./GoalDialog";

polyfillDom();

beforeEach(async () => {
  await seededStore();
});
afterEach(cleanup);

const open = (goal = null as Parameters<typeof GoalDialog>[0]["goal"]) =>
  render(<GoalDialog open onOpenChange={() => {}} goal={goal} weekStart="2026-10-19" />);

describe("GoalDialog", () => {
  it("asks for the name, hours and color first and folds the rest", () => {
    open();
    const dialog = screen.getByRole("dialog");
    const labels = [...dialog.querySelectorAll("form > div > label, form > div > [data-slot=label]")].map((l) => l.textContent);
    expect(labels).toEqual(["Name", "Hours a week", "Color"]);
    const details = dialog.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toContain("More options");
    expect(details.textContent).toContain("Levels up");
  });

  it("creates a goal from just a name and hours", () => {
    open();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Reading" } });
    fireEvent.change(screen.getByLabelText("Hours a week"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Create goal" }));
    const reading = goalList(useStore.getState().data.goals).find((g) => g.name === "Reading");
    expect(reading).toMatchObject({ kind: "min" });
  });

  it("moves through colors with the arrow keys", () => {
    open();
    const group = screen.getByRole("radiogroup", { name: "Color" });
    const radios = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = radios.findIndex((r) => r.getAttribute("aria-checked") === "true");
    radios[at]!.focus();
    fireEvent.keyDown(radios[at]!, { key: "ArrowRight" });
    const next = radios[(at + 1) % radios.length]!;
    expect(next.getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(next);
  });

  it("opens the folded options for an at-most goal", () => {
    const max = goalList(useStore.getState().data.goals).find((g) => g.kind === "max")!;
    open(max);
    expect(screen.getByRole("dialog").querySelector("details")!.open).toBe(true);
    expect(screen.getByLabelText("At most, hours a week")).toBeTruthy();
  });
});
