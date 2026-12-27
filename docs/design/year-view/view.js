// The year exactly as the spec describes it, with the class strings a builder would use.
const cx = (...a) => a.filter(Boolean).join(" ");
const DAY = "min-h-6 min-w-6 rounded-sm pl-[5px] text-left text-sm leading-6 text-muted-foreground outline-none";
const LIVE = "hover:bg-accent hover:text-foreground focus-visible:text-foreground focus-visible:inset-ring-2 focus-visible:inset-ring-foreground aria-expanded:bg-accent aria-expanded:text-foreground";
const WORDS = "max-w-full pr-[5px] wrap-anywhere";
const TODAY = "rounded-full bg-primary px-[5px] py-0.5 font-semibold text-primary-foreground";
const LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WD = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function dayHtml(y, m, d, o) {
  const key = `${m}-${d}`, text = o.words[key], future = m > o.tm || (m === o.tm && d > o.td), today = m === o.tm && d === o.td;
  const weekEnd = dow(y, m, d) === 0 && d < dim(y, m);
  const gap = text ? (weekEnd ? "mr-3 xl:mr-4.5" : "mr-1.5") : weekEnd ? "mr-1.5 xl:mr-3" : "";
  if (future) return `<span role=gridcell aria-disabled=true class="${cx(DAY, gap, "text-muted-foreground/45")}"><span class="text-xs leading-none tabular-nums">${d}</span></span>`;
  const dot = text && o.dot(key) ? `<span aria-hidden=true class="ml-1.5 inline-block size-1.5 -translate-y-px rounded-full align-middle" style="background:${o.dot(key)}"></span>` : "";
  const num = `<span class="${cx("text-xs leading-none tabular-nums", today && TODAY, today && (text ? "-ml-[5px]" : "-mx-[5px]"))}">${d}</span>`;
  return `<button type=button role=gridcell data-k="${key}" title="${WD[dow(y, m, d)]} ${d} ${LONG[m - 1]}" aria-expanded="${o.open === key}" class="${cx(DAY, LIVE, gap, text && WORDS, o.ring === key && "inset-ring-2 inset-ring-foreground text-foreground")}">${num}${dot}${text ? `<span dir=auto class="ml-1.5 leading-tight text-foreground">${text}</span>` : ""}</button>`;
}
function yearHtml(y, o) {
  let h = "";
  for (let m = 1; m <= 12; m++) {
    h += `<div role=row class="grid grid-cols-[2.5rem_minmax(0,1fr)]"><span role=rowheader class="${cx("text-sm leading-6 font-medium", m > o.tm && "text-muted-foreground/45")}">${MON[m - 1]}</span><div role=presentation class="flex flex-wrap items-baseline">`;
    for (let d = 1; d <= dim(y, m); d++) h += dayHtml(y, m, d, o);
    h += "</div></div>";
  }
  return h;
}
function pageHtml(y, o) {
  return `<div id=sc class="h-full overflow-y-auto"><section class="mx-auto max-w-[76rem] px-8 pt-6 pb-8">
<h2 class="text-2xl font-semibold tracking-tight">${o.h}</h2>
<form class="sticky top-0 z-10 mt-1 grid grid-cols-[2.5rem_minmax(0,1fr)] items-center bg-background py-2">
<svg class="size-4 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M12 5v14"/></svg>
<div class="relative -ml-1.5 max-w-2xl"><input id=add placeholder="Add a day, like &quot;14 mar moved into the new flat&quot;" value="${o.add || ""}" class="h-8 w-full rounded-lg border border-transparent bg-transparent pr-36 pl-2.5 text-sm outline-none placeholder:text-muted-foreground hover:bg-accent focus-visible:border-ring focus-visible:bg-background focus-visible:ring-3 focus-visible:ring-ring/50 dark:focus-visible:bg-input/30">
<output class="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">${o.slot || ""}</output></div></form>
<div id=year role=grid class="mt-1 grid gap-y-2.5">${yearHtml(y, o)}</div></section></div>`;
}
function chrome(inner) {
  const rail = ["Quests", "Calendar", "Goals", "Stats"].map((l) => `<div class="flex w-14 flex-col items-center gap-1 rounded-md py-2 text-[11px] ${l === "Calendar" ? "bg-accent text-foreground" : "text-muted-foreground"}"><i class="block size-5 rounded-sm border-2 border-current opacity-75"></i>${l}</div>`).join("");
  const seg = ["Day", "Week", "Month", "Year"].map((l) => `<span class="rounded-md px-3 py-1 text-xs font-medium ${l === "Year" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}">${l}</span>`).join("");
  return `<div class="flex h-screen overflow-hidden bg-background text-foreground"><nav class="flex w-16 shrink-0 flex-col items-center gap-1 border-r bg-muted/30 py-3">${rail}</nav><div class="flex min-w-0 flex-1 flex-col"><header class="flex h-12 shrink-0 items-center gap-1 border-b px-3"><span class="grid size-8 place-items-center">‹</span><span class="flex h-7 items-center rounded-md border px-2.5 text-[0.8rem] font-medium">Today</span><span class="grid size-8 place-items-center opacity-50">›</span><h1 class="ml-2 text-sm font-semibold">2026</h1><div class="flex-1"></div><div class="flex items-center rounded-lg bg-muted p-0.5">${seg}</div><div class="flex-1"></div><span class="size-8"></span><span class="size-8"></span><span class="size-8"></span></header><main class="min-h-0 flex-1">${inner}</main></div></div>`;
}
