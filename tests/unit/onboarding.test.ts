import { describe, expect, it } from "vitest";
import { ampm, defaults, sectionLetters, sectionTotal, shortDay, validateStep, type Onboarding } from "@/lib/onboarding";

const clone = (): Onboarding => structuredClone(defaults);

describe("onboarding helpers", () => {
  it("names sections A, B, C", () => {
    expect(sectionLetters(3)).toEqual(["A", "B", "C"]);
    expect(sectionLetters(0)).toEqual([]);
  });

  it("formats times and days", () => {
    expect(ampm("00:05")).toBe("12:05 AM");
    expect(ampm("12:00")).toBe("12:00 PM");
    expect(ampm("14:30")).toBe("2:30 PM");
    expect(shortDay("2026-08-14")).toBe("14 Aug 2026");
    expect(shortDay("")).toBe("");
  });

  it("counts sections only in grades that are on", () => {
    const d = clone();
    d.grades = [
      { grade: 1, on: true, sections: 2 },
      { grade: 2, on: false, sections: 5 },
      { grade: 3, on: true, sections: 1 },
    ];
    expect(sectionTotal(d)).toBe(3);
  });
});

describe("validateStep", () => {
  it("accepts the defaults once the school is named", () => {
    const d = clone();
    d.school = { name: "Alpha School", principal: "Sara Khan" };
    for (const key of ["school", "calendar", "timings", "classes", "subjects"] as const) expect(validateStep(key, d)).toEqual({});
  });

  it("needs a school and principal name of 3+ characters", () => {
    const d = clone();
    d.school = { name: " ab ", principal: "" };
    expect(Object.keys(validateStep("school", d))).toEqual(["ob-name", "ob-principal"]);
  });

  it("rejects a calendar with no exam term, no school day, or a backwards holiday", () => {
    const d = clone();
    d.calendar.examTerms = ["  "];
    d.calendar.schoolDays = [];
    d.calendar.holidays = [{ id: "x", name: "Break", from: "2026-12-31", to: "2026-12-22" }];
    expect(validateStep("calendar", d)).toEqual({
      "ob-exam-0": "Add at least one exam term.",
      "ob-days": "Pick at least one school day.",
      "ob-hol-x": "The end date must be on or after the start date.",
    });
  });

  it("rejects overlapping periods and periods outside school hours", () => {
    const d = clone();
    d.timings = {
      start: "08:00",
      end: "12:00",
      periods: [
        { id: "a", label: "P1", start: "08:00", end: "09:00", isBreak: false },
        { id: "b", label: "P2", start: "08:30", end: "09:30", isBreak: false },
        { id: "c", label: "P3", start: "11:30", end: "12:30", isBreak: false },
      ],
    };
    const e = validateStep("timings", d);
    expect(e["ob-per-b"]).toBe("Overlaps with P1.");
    expect(e["ob-per-c"]).toBe("Keep periods inside school hours.");
  });

  it("needs school to end after it starts and at least one teaching period", () => {
    const d = clone();
    d.timings = { start: "14:00", end: "08:00", periods: [{ id: "a", label: "Break", start: "14:00", end: "14:10", isBreak: true }] };
    const e = validateStep("timings", d);
    expect(e["ob-start"]).toBeDefined();
    expect(e["ob-periods"]).toBeDefined();
  });

  it("needs at least one grade turned on", () => {
    const d = clone();
    d.grades = d.grades.map((g) => ({ ...g, on: false }));
    expect(validateStep("classes", d)).toHaveProperty("ob-grade-1");
  });

  it("catches duplicate subjects (case-insensitive) and subjects in no grade", () => {
    const d = clone();
    d.grades = [{ grade: 1, on: true, sections: 1 }];
    d.subjects = [
      { id: "m", name: "Maths", skip: [] },
      { id: "m2", name: " maths ", skip: [] },
      { id: "art", name: "Art", skip: [1] },
    ];
    const e = validateStep("subjects", d);
    expect(e["ob-sub-m"]).toBeUndefined();
    expect(e["ob-sub-m2"]).toBe("This subject is listed twice.");
    expect(e["ob-sub-art"]).toBe("Keep this subject in at least one grade, or remove it.");
  });
});
