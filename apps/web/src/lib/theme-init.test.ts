// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(
  resolve(__dirname, "../../static/theme-init.js"),
  "utf8",
);

describe("theme-init: a stale page reloads itself", () => {
  let reload: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    sessionStorage.clear();
    reload = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, pathname: "/app/today", reload },
      configurable: true,
    });
    new Function(source)();
  });

  it("reloads when a route module fails to load, once in 30 s", () => {
    const e = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(e);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
    window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads on a failed module import, not on any other rejection", () => {
    const reject = (reason: unknown) => {
      const e = new Event("unhandledrejection") as Event & { reason: unknown };
      e.reason = reason;
      window.dispatchEvent(e);
    };
    reject(new TypeError("Failed to fetch"));
    expect(reload).not.toHaveBeenCalled();
    reject(new TypeError("Importing a module script failed."));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("theme-init: the dressing-room screen is dark from the first paint (214)", () => {
  const boot = (pathname: string, search: string) => {
    document.documentElement.removeAttribute("data-surface");
    document.head.innerHTML = '<meta name="theme-color" content="#f7f5ef" />';
    Object.defineProperty(window, "location", {
      value: { ...window.location, pathname, search, reload: vi.fn() },
      configurable: true,
    });
    new Function(source)();
  };

  it("marks the root on a public sheet with ?pared=1, and the bar goes dark", () => {
    boot("/public/roadsheet/abc", "?pared=1");
    expect(document.documentElement.getAttribute("data-surface")).toBe("wall");
    const bar = document.querySelector('meta[name="theme-color"]')!;
    expect(bar.getAttribute("content")).toBe("#1a1814");
    // Its own colour waits for the page to give it back (review v2 1).
    expect(bar.getAttribute("data-content")).toBe("#f7f5ef");
  });

  it("leaves the sheet itself, and any other page, as they were", () => {
    boot("/public/roadsheet/abc", "");
    expect(document.documentElement.hasAttribute("data-surface")).toBe(false);
    boot("/app/today", "?pared=1");
    expect(document.documentElement.hasAttribute("data-surface")).toBe(false);
  });
});
