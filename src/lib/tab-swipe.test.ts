import { describe, expect, it } from "vitest";

import { classifySwipe, neighbourTab, startsAtEdge } from "./tab-swipe";

const base = { y0: 400, y1: 400, ms: 250, width: 390 };

describe("classifySwipe", () => {
  it("reads a clear swipe to the left as the next tab", () => {
    expect(classifySwipe({ ...base, x0: 300, x1: 180 })).toBe("next");
  });

  it("reads a clear swipe to the right as the previous tab", () => {
    expect(classifySwipe({ ...base, x0: 100, x1: 220 })).toBe("prev");
  });

  it("ignores short swipes (70 px minimum)", () => {
    expect(classifySwipe({ ...base, x0: 200, x1: 140 })).toBeNull();
  });

  it("ignores diagonal movement (|dx| must be over 2·|dy|)", () => {
    expect(classifySwipe({ ...base, x0: 300, x1: 180, y1: 460 })).toBeNull();
    expect(classifySwipe({ ...base, x0: 300, x1: 180, y1: 445 })).toBe("next");
  });

  it("leaves touches near the edges to the system back gesture", () => {
    expect(classifySwipe({ ...base, x0: 12, x1: 200 })).toBeNull();
    expect(classifySwipe({ ...base, x0: 380, x1: 200 })).toBeNull();
    expect(startsAtEdge(23, 390)).toBe(true);
    expect(startsAtEdge(24, 390)).toBe(false);
    expect(startsAtEdge(367, 390)).toBe(true);
  });

  it("ignores slow drags", () => {
    expect(classifySwipe({ ...base, x0: 300, x1: 150, ms: 1200 })).toBeNull();
  });
});

describe("neighbourTab", () => {
  const tabs = ["/", "/descobrir", "/biblioteca", "/perfil"];
  it("moves one step without wrapping", () => {
    expect(neighbourTab(tabs, 0, "next")).toBe("/descobrir");
    expect(neighbourTab(tabs, 3, "prev")).toBe("/biblioteca");
    expect(neighbourTab(tabs, 3, "next")).toBeNull();
    expect(neighbourTab(tabs, 0, "prev")).toBeNull();
    expect(neighbourTab(tabs, -1, "next")).toBeNull();
  });
});
