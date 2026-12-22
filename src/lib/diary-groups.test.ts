import { describe, expect, it } from "vitest";

import { calendarDaysApart, groupDiaryRuns, runWhen } from "./diary-groups";

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();

type E = { id: string; bookTitle: string; bookAuthor: string; t: number | null };
const e = (
  id: string,
  bookTitle: string,
  t: number | null,
  bookAuthor = "Machado de Assis",
): E => ({
  id,
  bookTitle,
  bookAuthor,
  t,
});
const timeOf = (x: E) => x.t;
const NOW = at(22, 23);

describe("groupDiaryRuns", () => {
  it("folds entries of the same book on the same day", () => {
    const runs = groupDiaryRuns(
      [
        e("3", "Braz Cubas", at(22, 21)),
        e("2", "Braz Cubas", at(22, 20)),
        e("1", "Braz Cubas", at(22, 9)),
      ],
      timeOf,
      { now: NOW },
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]!.items.map((x) => x.id)).toEqual(["3", "2", "1"]);
    expect(runs[0]!.key).toBe("1"); // the oldest: stable when a new one joins
    expect(runs[0]!.newest).toBe(at(22, 21));
    expect(runs[0]!.oldest).toBe(at(22, 9));
  });

  it("joins consecutive days, but not a gap of two or more", () => {
    const runs = groupDiaryRuns(
      [
        e("4", "Dom Casmurro", at(22, 8)),
        e("3", "Dom Casmurro", at(21, 23)),
        e("2", "Dom Casmurro", at(18, 10)),
      ],
      timeOf,
      { now: NOW },
    );
    expect(runs.map((r) => r.items.length)).toEqual([2, 1]);
  });

  it("breaks the run when another book comes in between", () => {
    const runs = groupDiaryRuns(
      [
        e("3", "Braz Cubas", at(22, 21)),
        e("2", "Dom Casmurro", at(22, 20)),
        e("1", "Braz Cubas", at(22, 19)),
      ],
      timeOf,
      { now: NOW },
    );
    expect(runs.map((r) => r.bookTitle)).toEqual(["Braz Cubas", "Dom Casmurro", "Braz Cubas"]);
  });

  it("matches the book ignoring case and accents, but not another author", () => {
    const same = groupDiaryRuns(
      [e("2", "Memórias Póstumas", at(22, 21)), e("1", "memorias postumas ", at(22, 20))],
      timeOf,
      { now: NOW },
    );
    expect(same).toHaveLength(1);
    const other = groupDiaryRuns(
      [e("2", "Contos", at(22, 21)), e("1", "Contos", at(22, 20), "Eça de Queirós")],
      timeOf,
      { now: NOW },
    );
    expect(other).toHaveLength(2);
  });

  it("treats an entry still being saved as now", () => {
    const runs = groupDiaryRuns(
      [e("2", "Braz Cubas", null), e("1", "Braz Cubas", at(22, 20))],
      timeOf,
      {
        now: NOW,
      },
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]!.newest).toBe(NOW);
  });

  it("keeps single entries as runs of one and handles an empty diary", () => {
    expect(groupDiaryRuns([], timeOf)).toEqual([]);
    const runs = groupDiaryRuns([e("1", "Iracema", at(20, 10))], timeOf, { now: NOW });
    expect(runs[0]!.items).toHaveLength(1);
  });

  it("can be strict about the same day only", () => {
    const runs = groupDiaryRuns(
      [e("2", "Dom Casmurro", at(22, 8)), e("1", "Dom Casmurro", at(21, 23))],
      timeOf,
      { now: NOW, maxGapDays: 0 },
    );
    expect(runs).toHaveLength(2);
  });
});

describe("calendarDaysApart", () => {
  it("counts calendar days, not 24 h blocks", () => {
    expect(calendarDaysApart(at(22, 0, 5), at(21, 23, 55))).toBe(1);
    expect(calendarDaysApart(at(22, 23), at(22, 0))).toBe(0);
    expect(calendarDaysApart(at(1, 12), at(22, 12))).toBe(21);
  });
});

describe("runWhen", () => {
  it("names today, yesterday and ranges", () => {
    expect(runWhen(at(22, 21), at(22, 9), NOW)).toBe("hoje");
    expect(runWhen(at(21, 21), at(21, 9), NOW)).toBe("ontem");
    expect(runWhen(at(22, 8), at(21, 22), NOW)).toBe("ontem a hoje");
  });
});
