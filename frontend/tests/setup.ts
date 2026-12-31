// INPUT: jsdom test runtime
// OUTPUT: browser API shims for frontend tests
// EFFECT: Provides the UI test environment required by planner components and calendar features
import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

let screenWidth = 1024;
let reducedMotion = true;
const widthListeners = new Set<() => void>();
const motionListeners = new Set<() => void>();

export function setReducedMotion(on: boolean) {
  reducedMotion = on;
  motionListeners.forEach(listener => listener());
}

function matchesMediaQuery(query: string) {
  if (query.includes("prefers-reduced-motion")) return query.includes("no-preference") ? !reducedMotion : reducedMotion;
  if (query.includes(",")) return query.split(",").some(matchesMediaQuery);
  const maxHeight = query.match(/\(max-height:\s*(\d+(?:\.\d+)?)px\)/);
  if (maxHeight) return window.innerHeight <= Number(maxHeight[1]);
  const minMatch = query.match(/\(min-width:\s*(\d+(?:\.\d+)?)px\)/);
  const maxMatch = query.match(/\(max-width:\s*(\d+(?:\.\d+)?)px\)/);
  const minWidth = minMatch ? Number(minMatch[1]) : undefined;
  const maxWidth = maxMatch ? Number(maxMatch[1]) : undefined;
  const passesMin = minWidth === undefined || screenWidth >= minWidth;
  const passesMax = maxWidth === undefined || screenWidth <= maxWidth;
  return passesMin && passesMax;
}

export function setScreenWidth(nextWidth: number) {
  screenWidth = nextWidth;
  window.innerWidth = nextWidth;
  widthListeners.forEach(listener => listener());
  window.dispatchEvent(new Event("resize"));
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    get matches() { return matchesMediaQuery(query); },
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (type: string, listener: () => void) => {
      if (type === "change" && query.includes("width")) widthListeners.add(listener);
      if (type === "change" && query.includes("prefers-reduced-motion")) motionListeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => { motionListeners.delete(listener); widthListeners.delete(listener); },
    dispatchEvent: () => false,
  }),
});

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);
vi.stubGlobal("scrollTo", vi.fn());
