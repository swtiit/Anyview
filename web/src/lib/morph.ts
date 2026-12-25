const sheetOf = (id: string) => document.querySelector<HTMLElement>(`[data-sheet="${id}"]`);

// The page's sheet grows out of its tile into the open page, and shrinks back into it. Elsewhere the change is simply made.
export function morph(id: string, open: boolean, change: () => void) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const name = (on: boolean) => { const el = sheetOf(id); if (el) el.style.viewTransitionName = on ? "sheet" : ""; };
  if (open) name(true);
  const t = document.startViewTransition(async () => {
    change();
    // The router renders on its own time (Back even more so), so wait until the screen has really changed.
    for (let i = 0; i < 40 && !!document.querySelector("[data-detail]") !== open; i++) await new Promise((r) => setTimeout(r, 10));
    if (!open) sheetOf(id)?.scrollIntoView({ block: "nearest" });
    name(!open);
  });
  t.ready.catch(() => {}); // skipped, e.g. in a hidden tab: the change itself still happened
  t.finished.finally(() => name(false));
}
