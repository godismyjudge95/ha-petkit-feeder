// The height of Home Assistant's dashboard header, which covers the top of
// the page. On a narrow screen with more than one view the header has two
// rows (the toolbar and the view tabs) and the safe area of the phone above
// them, so `--header-height` alone is too small. As in the Camera Hub and Inkbird Cook cards.

// Home Assistant's header: `.header` in the shadow root of `hui-root`, an
// ancestor of the card across shadow roots.
function findHeader(start: Node): HTMLElement | undefined {
  let node: Node | null = start;
  while (node) {
    if (node instanceof Element && node.localName === "hui-root") {
      return node.shadowRoot?.querySelector<HTMLElement>(".header") ?? undefined;
    }
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }
  return undefined;
}

// Sets `--pf-header` on `host` to the header's height while the header
// changes size. Returns the function that stops it. Without a header the
// card's CSS fallback is used.
export function trackHeaderHeight(host: HTMLElement): () => void {
  const header = findHeader(host);
  if (!header) return () => {};
  const observer = new ResizeObserver(() => host.style.setProperty("--pf-header", `${header.offsetHeight}px`));
  observer.observe(header);
  return () => {
    observer.disconnect();
    host.style.removeProperty("--pf-header");
  };
}
