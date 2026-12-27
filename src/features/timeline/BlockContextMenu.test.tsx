// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { blocksOn } from "@/state/selectors";
import { useStore } from "@/state/store";
import { useUi } from "@/state/ui";
import { NOW, polyfillDom, seededStore } from "@/test/harness";
import { BlockContextMenu } from "./BlockContextMenu";
import type { ColumnSpec } from "./geometry";

polyfillDom();

beforeEach(async () => {
  await seededStore();
});
afterEach(cleanup);

/** Right-clicks the day's first logged block that has a title. */
function openMenuOn(day: string) {
  const block = blocksOn(useStore.getState().data, day).find((b) => b.layer === "actual" && b.title.trim())!;
  const col: ColumnSpec = { key: `${day}:actual`, day, layer: "actual", readOnly: false, locked: false, showGhosts: true };
  act(() => useUi.setState({ menu: { kind: "item", ref: { kind: "block", id: block.id }, col: 0, minute: block.startMinute } }));
  render(
    <ContextMenu>
      <ContextMenuTrigger>here</ContextMenuTrigger>
      <BlockContextMenu columns={[col]} />
    </ContextMenu>,
  );
  fireEvent.contextMenu(screen.getByText("here"));
  return block;
}

describe("BlockContextMenu", () => {
  it("makes a block the day's highlight", () => {
    const day = "2026-10-20";
    const block = openMenuOn(day);
    fireEvent.click(screen.getByRole("menuitem", { name: "Make it the day's highlight" }));
    expect(useStore.getState().data.highlights[day]).toMatchObject({ text: block.title.trim(), goalId: block.goalId });
  });

  it("says so when it already is", () => {
    openMenuOn(NOW.day);
    fireEvent.click(screen.getByRole("menuitem", { name: "Make it the day's highlight" }));
    cleanup();
    openMenuOn(NOW.day);
    expect(screen.getByRole("menuitem", { name: "It's the day's highlight" }).getAttribute("aria-disabled")).toBe("true");
  });
});
