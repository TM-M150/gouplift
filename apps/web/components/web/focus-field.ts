/**
 * Puts the cursor in the control with this id, so a form can take the person
 * to what needs fixing. The id may belong to the control itself, to the hidden
 * input behind a checkbox, to a group of choices, or to a block that holds
 * controls.
 */
export function focusFieldElement(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  let target: HTMLElement | null | undefined;
  if (element.matches("input[aria-hidden=true]")) {
    // A checkbox's id sits on a hidden input. The box itself is beside it:
    // inside the same label, or next to it when the label is a separate one.
    target =
      element.closest("label")?.querySelector<HTMLElement>("[role=checkbox]") ??
      element.parentElement?.querySelector<HTMLElement>("[role=checkbox]");
  } else if (element.matches("input, textarea, button, select")) {
    target = element;
  } else {
    // A group of choices: the first one. Or a message that can be focused.
    // Or a block with controls in it, such as a file slot: its first button.
    target =
      element.querySelector<HTMLElement>("[role=radio]") ??
      (element.hasAttribute("tabindex")
        ? element
        : element.querySelector<HTMLElement>("button:not(:disabled)"));
  }
  if (!target) return;
  // Focusing alone would scroll the field to the edge, under the fixed header.
  // So focus without scrolling, then bring it to the middle of the screen.
  target.focus({ preventScroll: true });
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({
    block: "center",
    behavior: calm ? "auto" : "smooth",
  });
}
