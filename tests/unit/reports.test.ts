import { describe, expect, it } from "vitest";
import { gpaOf, letterGrade, statusOf, totals, trendOf, type Report } from "@/lib/reports";

const report = (marks: [number, number | null][], over: Partial<Report> = {}) =>
  ({ studentId: "s1", marks: marks.map(([max, obtained], i) => ({ subject: `S${i}`, max, obtained })), previous: 0, remark: "", ...over }) as unknown as Report;

describe("grades", () => {
  it("maps percentages to letters on the boundaries", () => {
    expect([100, 90, 89.9, 80, 70, 60, 50, 49.9, 0].map(letterGrade)).toEqual(["A+", "A+", "A", "A", "B", "C", "D", "F", "F"]);
  });

  it("maps percentages to the 4.0 scale", () => {
    expect([95, 85, 75, 65, 55, 10].map(gpaOf)).toEqual([4, 3.7, 3.3, 3, 2, 1]);
  });
});

describe("report totals", () => {
  it("adds marks and rounds the percentage to one decimal", () => {
    const t = totals(report([[100, 90], [100, 77], [50, 33]]));
    expect(t).toMatchObject({ max: 250, got: 200, pct: 80, missing: 0, grade: "A" });
  });

  it("leaves missing marks out of the percentage but counts them", () => {
    const t = totals(report([[100, 50], [100, null]]));
    expect(t.pct).toBe(50);
    expect(t.missing).toBe(1);
  });

  it("is 0% with no marks entered", () => {
    expect(totals(report([[100, null]])).pct).toBe(0);
  });
});

describe("report status and trend", () => {
  it("is a draft while marks or the remark are missing", () => {
    expect(statusOf(report([[100, null]], { remark: "Good" }))).toBe("draft");
    expect(statusOf(report([[100, 80]], { remark: "  " }))).toBe("draft");
  });

  it("is ready with every mark and a remark, and sent once sent", () => {
    expect(statusOf(report([[100, 80]], { remark: "Good" }))).toBe("ready");
    expect(statusOf(report([[100, 80]], { remark: "Good", sentAt: "2026-12-01" }))).toBe("sent");
  });

  it("flags improvement, decline and low scores", () => {
    expect(trendOf(report([[100, 80]], { previous: 75 }))).toBe("improving");
    expect(trendOf(report([[100, 80]], { previous: 85 }))).toBe("attention");
    expect(trendOf(report([[100, 55]], { previous: 55 }))).toBe("attention");
    expect(trendOf(report([[100, 80]], { previous: 79 }))).toBe("consistent");
  });
});
