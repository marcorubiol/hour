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

describe("theme-init: early T=0 boot fetches", () => {
  const makeStorage = (initial: Record<string, string> = {}) => {
    const map = new Map(Object.entries(initial));
    return {
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => void map.set(k, String(v)),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
    };
  };

  const runAt = (pathname: string, schemaHint: string | null, expectedSchema = "65") => {
    const store = makeStorage(schemaHint !== null ? { zerotour_cache_schema: schemaHint } : {});
    vi.stubGlobal("localStorage", store);
    Object.defineProperty(window, "localStorage", { value: store, configurable: true });
    delete window.__ztEarlySession;
    delete window.__ztEarlyBootstrap;
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        calls.push(String(input));
        return Promise.resolve(new Response("{}", { status: 200 }));
      }),
    );
    Object.defineProperty(window, "location", {
      value: { ...window.location, pathname, search: "", reload: vi.fn() },
      configurable: true,
    });
    new Function(source.replace("__ZT_CACHE_SCHEMA__", expectedSchema))();
    return calls;
  };

  it("starts both /api/auth/session and /api/bootstrap on a cold /app/today open", () => {
    try {
      const calls = runAt("/app/today", null);
      expect(calls[0]).toBe("/api/auth/session");
      expect(calls[1]).toMatch(/^\/api\/bootstrap\?today=\d{4}-\d{2}-\d{2}&dates_from=\d{4}-\d{2}-\d{2}$/);
      expect(window.__ztEarlySession).toBeDefined();
      expect(window.__ztEarlyBootstrap).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("starts only /api/auth/session on a warm /app/today open with matching schema hint", () => {
    try {
      const calls = runAt("/app/today", "65", "65");
      expect(calls).toEqual(["/api/auth/session"]);
      expect(window.__ztEarlySession).toBeDefined();
      expect(window.__ztEarlyBootstrap).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("starts neither on /login or public pages", () => {
    try {
      expect(runAt("/login", null)).toEqual([]);
      expect(runAt("/public/roadsheet/abc", null)).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
