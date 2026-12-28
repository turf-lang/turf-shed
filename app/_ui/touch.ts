export const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether a finger on `target` already has something to move or to select there, so that nothing around it should swipe.
 * What opens above the page can still be inside of what it was opened from. */
export function isTaken(target: Element, within: Element): boolean {
  if (!getSelection()!.isCollapsed || target.closest("dialog, [popover], input, textarea, select, .post-editor")) return true;
  for (let element: Element | null = target; element && element !== within; element = element.parentElement) {
    if (element.scrollWidth > element.clientWidth && /auto|scroll/.test(getComputedStyle(element).overflowX)) return true;
  }
  return false;
}
