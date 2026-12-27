import type React from "react";

/**
 * Arrow keys for a row of `role="radio"` buttons: Left/Up and Right/Down move to the previous
 * or next option and choose it, Home and End to the first and last. Put it on the radiogroup.
 */
export function radioArrows(e: React.KeyboardEvent<HTMLElement>): void {
  const keys: Record<string, number | "first" | "last"> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Home: "first", End: "last" };
  const move = keys[e.key];
  if (move === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])')];
  if (radios.length === 0) return;
  const at = radios.indexOf(e.target as HTMLElement);
  const next = move === "first" ? 0 : move === "last" ? radios.length - 1 : (Math.max(0, at) + move + radios.length) % radios.length;
  e.preventDefault();
  radios[next]!.focus();
  radios[next]!.click();
}
