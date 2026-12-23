import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver, saveStatusLabel, type SaveState } from "./save-status";

describe("saveStatusLabel", () => {
  it("speaks plainly", () => {
    expect(saveStatusLabel({ kind: "idle" })).toBe("");
    expect(saveStatusLabel({ kind: "saving" })).toBe("Salvando…");
    expect(saveStatusLabel({ kind: "pending" })).toBe("Salvando…");
    expect(saveStatusLabel({ kind: "saved", at: 1 })).toBe("Salvo");
    expect(saveStatusLabel({ kind: "saved", at: 1 }, "device")).toBe(
      "Rascunho salvo neste aparelho",
    );
    expect(saveStatusLabel({ kind: "error", message: "Sem conexão." })).toBe("Sem conexão.");
  });
});

describe("createAutosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(save = vi.fn(async (_v: string) => {})) {
    const states: SaveState["kind"][] = [];
    const a = createAutosaver({
      save,
      initial: "",
      delay: 500,
      onState: (s) => states.push(s.kind),
    });
    return { a, save, states };
  }

  it("waits for a pause in typing, then saves once", async () => {
    const { a, save, states } = setup();
    a.push("o");
    a.push("ol");
    a.push("olá");
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("olá");
    expect(states.at(-1)).toBe("saved");
  });

  it("does not save what is already saved", async () => {
    const { a, save, states } = setup();
    a.push("x");
    a.push("");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
    expect(states.at(-1)).toBe("idle");
  });

  it("reports an error and retries on the next change", async () => {
    let fail = true;
    const save = vi.fn(async () => {
      if (fail) throw new Error("Sem conexão.");
    });
    const { a, states } = setup(save);
    a.push("a");
    await vi.advanceTimersByTimeAsync(500);
    expect(states.at(-1)).toBe("error");
    fail = false;
    a.push("ab");
    await vi.advanceTimersByTimeAsync(500);
    expect(states.at(-1)).toBe("saved");
  });

  it("saves the latest text typed while a save was running", async () => {
    let release: () => void = () => {};
    const save = vi.fn(
      (v: string) =>
        new Promise<void>((r) => {
          release = r;
          void v;
        }),
    );
    const { a, states } = setup(save);
    a.push("a");
    await vi.advanceTimersByTimeAsync(500);
    a.push("abc");
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).not.toBe("saved");
    await vi.advanceTimersByTimeAsync(500);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenLastCalledWith("abc");
    expect(states.at(-1)).toBe("saved");
  });

  it("flush saves right away", async () => {
    const { a, save } = setup();
    a.push("nota");
    await a.flush();
    expect(save).toHaveBeenCalledWith("nota");
  });
});
