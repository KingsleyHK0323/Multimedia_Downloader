// OpenAI-Codex: keyboard focus for in-page dialogs.
export function dialogFocus(node: HTMLElement, close: () => void) {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const controls = () => Array.from(node.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]")).filter(el => !el.hidden);
  queueMicrotask(() => controls()[0]?.focus());
  function keydown(event: KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== "Tab") return;
    const items = controls();
    if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
  }
  node.addEventListener("keydown", keydown);
  return { destroy() { node.removeEventListener("keydown", keydown); queueMicrotask(() => { if (previous?.isConnected) previous.focus(); }); } };
}
