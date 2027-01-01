import { useEffect } from "react";

const textField = 'input:not([type="button"], [type="checkbox"], [type="color"], [type="file"], [type="image"], [type="radio"], [type="range"], [type="reset"], [type="submit"]), textarea, [role="textbox"], [contenteditable]:not([contenteditable="false"])';
const windowSelector = '.MuiModal-root, dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]';

export function useAutoOpenWhenIdle(enabled: boolean, open: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let waiting = true;
    const check = () => {
      if (!waiting || document.activeElement?.closest(textField)) return;
      for (const overlay of document.querySelectorAll(windowSelector)) {
        if (overlay.closest('[hidden], [aria-hidden="true"]')) continue;
        const { display, visibility } = getComputedStyle(overlay);
        if (display !== "none" && visibility !== "hidden") return;
      }
      waiting = false;
      open();
    };
    const afterFocusChange = () => queueMicrotask(check);
    const observer = new MutationObserver(check);
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ["aria-hidden", "hidden", "class", "style", "open", "role"],
    });
    document.addEventListener("focusin", afterFocusChange);
    document.addEventListener("focusout", afterFocusChange);
    check();
    return () => {
      waiting = false;
      observer.disconnect();
      document.removeEventListener("focusin", afterFocusChange);
      document.removeEventListener("focusout", afterFocusChange);
    };
  }, [enabled, open]);
}
