const GHOST_XS = "inline-flex shrink-0 items-center justify-center rounded-[min(var(--radius-md),10px)] border border-transparent font-medium whitespace-nowrap h-6 gap-1 px-2 text-xs hover:bg-muted hover:text-foreground";
const FIELD = "field-sizing-content block w-full min-w-0 resize-none rounded-lg border border-input bg-transparent px-2.5 py-[5px] text-sm leading-5 outline-none placeholder:text-muted-foreground dark:bg-input/30";
const FOCUSED = "border-ring ring-3 ring-ring/50";
const SUGG = "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent";
function popHtml({ date, text = "", placeholder = "What was worth remembering?", items = [], count = "" }) {
  return `<div id=pop role=dialog aria-label="${date}" class="fixed z-50 flex w-80 flex-col gap-2 rounded-lg bg-popover p-2.5 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
<div class="flex h-6 items-center"><p class="mr-auto truncate pl-0.5 font-medium">${date}</p>${text ? `<button class="${GHOST_XS} text-muted-foreground">Remove</button>` : ""}<button class="${GHOST_XS} -mr-1">Open day</button></div>
<div class="relative"><textarea id=line rows=1 placeholder="${placeholder}" class="${FIELD} ${FOCUSED}">${text}</textarea>${count ? `<span class="absolute right-2.5 bottom-1.5 text-xs text-muted-foreground tabular-nums">${count}</span>` : ""}</div>
${items.length ? `<div class="-mx-0.5 flex flex-col">${items.map(([c, t, d]) => `<button class="${SUGG}"><span class="size-2 shrink-0 rounded-full" style="background:${c}"></span><span class="truncate">${t}</span><span class="ml-auto shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">${d}</span></button>`).join("")}</div>` : ""}</div>`;
}
