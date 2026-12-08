import { vi } from "vitest";

/** Install a window.matchMedia stub. `reduce` controls prefers-reduced-motion, `dark` prefers-color-scheme. */
export function mockMatchMedia({ reduce = false, dark = false } = {}) {
  const impl = (query: string) => ({
    matches:
      (query.includes("prefers-reduced-motion") && query.includes("reduce") && reduce) ||
      (query.includes("prefers-color-scheme") && query.includes("dark") && dark),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn(impl),
  });
}

/** A no-op IntersectionObserver whose instances can be triggered manually. */
export function mockIntersectionObserver() {
  const instances: { cb: IntersectionObserverCallback; targets: Element[] }[] = [];
  class IO {
    cb: IntersectionObserverCallback;
    targets: Element[] = [];
    constructor(cb: IntersectionObserverCallback) {
      this.cb = cb;
      instances.push(this);
    }
    observe(el: Element) {
      this.targets.push(el);
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  Object.defineProperty(window, "IntersectionObserver", {
    configurable: true,
    writable: true,
    value: IO,
  });
  return instances;
}
