/**
 * The browser globals `VirtualList` reads and Deno lacks. A test that mounts a windowed list in
 * happy-dom puts them on `globalThis`, which has no layout: nothing resizes and nothing scrolls.
 */
class Observer {
  observe(): void {}
  disconnect(): void {}
}

export const LIST_GLOBALS = {
  ResizeObserver: Observer,
  IntersectionObserver: Observer,
  innerHeight: 800,
  scrollBy: (): void => {},
}
