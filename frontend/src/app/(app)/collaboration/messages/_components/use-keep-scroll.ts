import { useLayoutEffect, useRef, type RefObject } from "react";

/** Keeps the message being read in place when older ones are added above it. Rows are marked with data-message-row. */
export function useKeepScroll(paneRef: RefObject<HTMLDivElement | null>) {
  const firstRow = useRef<{ el: HTMLElement; top: number } | null>(null);

  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const previous = firstRow.current;
    if (previous && pane.contains(previous.el)) {
      const moved = previous.el.offsetTop - previous.top;
      if (moved !== 0) pane.scrollTop += moved;
    }
    const el = pane.querySelector<HTMLElement>("[data-message-row]");
    firstRow.current = el && { el, top: el.offsetTop };
  });
}
