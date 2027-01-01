import { useEffect } from "react";

export const keyboardPaper = { position: "absolute", top: 0, height: "100dvh", maxHeight: "none" };

export function scrollFocusedField(dialog: HTMLDivElement, shrinking: boolean) {
  const field = document.activeElement;
  if (shrinking && field instanceof HTMLElement && dialog.contains(field)) {
    field.scrollIntoView?.({ block: "nearest" });
  }
}

export function useKeyboardFit(open: boolean, isMobile: boolean, dialog: HTMLDivElement | null,
  onFit: (paper: HTMLDivElement, shrinking: boolean) => void) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !isMobile || !viewport || !dialog) return;
    let height = viewport.height;
    const fit = () => {
      if (viewport.scale !== 1) return;
      dialog.style.setProperty("height", viewport.height + "px");
      dialog.style.setProperty("top", viewport.offsetTop + "px");
      onFit(dialog, height > viewport.height);
      height = viewport.height;
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      dialog.style.removeProperty("height");
      dialog.style.removeProperty("top");
    };
  }, [open, isMobile, dialog, onFit]);
}
