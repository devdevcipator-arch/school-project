import { describe, expect, it } from "vitest";
import { academicMonths, academicYearOf, daysBetween, monthLabel, settle, shortDate, stamp, unpaidMonths, yearLabel, type FeeAccount, type Installment } from "@/lib/fees";

const inst = (over: Partial<Installment> = {}): Installment => ({
  id: "i1",
  year: "2026-27",
  label: "October",
  months: ["2026-10"],
  due: "2026-10-15",
  payments: [],
  ...over,
});

describe("fee calendar", () => {
  it("labels academic years", () => {
    expect(yearLabel(2026)).toBe("2026-27");
    expect(yearLabel(2099)).toBe("2099-00");
  });

  it("puts a date in the academic year that starts in April", () => {
    expect(academicYearOf("2026-02-10")).toBe("2025-26");
    expect(academicYearOf("2026-04-01")).toBe("2026-27");
    expect(academicYearOf("2026-12-31")).toBe("2026-27");
  });

  it("lists twelve months from April to March", () => {
    const m = academicMonths(2026);
    expect(m).toHaveLength(12);
    expect(m[0]).toBe("2026-04");
    expect(m[8]).toBe("2026-12");
    expect(m[9]).toBe("2027-01");
    expect(m[11]).toBe("2027-03");
  });

  it("formats dates without locale", () => {
    expect(monthLabel("2026-10")).toBe("October 2026");
    expect(shortDate("2026-10-05")).toBe("5 Oct 2026");
    expect(stamp("2026-10-05T00:07")).toBe("5 Oct 2026, 12:07 AM");
    expect(stamp("2026-10-05T12:30")).toBe("5 Oct 2026, 12:30 PM");
    expect(stamp("2026-10-05T23:59")).toBe("5 Oct 2026, 11:59 PM");
  });

  it("counts days between dates, across month ends", () => {
    expect(daysBetween("2026-10-15", "2026-10-15")).toBe(0);
    expect(daysBetween("2026-10-15", "2026-11-14")).toBe(30);
    expect(daysBetween("2026-11-01", "2026-10-31")).toBe(-1);
  });
});

describe("installment status", () => {
  it("is upcoming more than 15 days before the due date", () => {
    expect(settle(inst(), "2026-09-29").status).toBe("upcoming");
  });

  it("is due within 15 days of the due date", () => {
    expect(settle(inst(), "2026-09-30").status).toBe("due");
    expect(settle(inst(), "2026-10-15").status).toBe("due");
  });

  it("is overdue the day after the due date", () => {
    const s = settle(inst(), "2026-10-16");
    expect(s.status).toBe("overdue");
    expect(s.late).toBe(1);
  });

  it("is partial when only a part payment exists", () => {
    expect(settle(inst({ payments: [{ id: "p", at: "2026-10-10T09:00", kind: "part" }] }), "2026-10-20").status).toBe("partial");
  });

  it("is paid on time when cleared on or before the due date", () => {
    const s = settle(inst({ payments: [{ id: "p", at: "2026-10-15T23:00", kind: "final" }] }), "2026-12-01");
    expect(s.status).toBe("ontime");
    expect(s.cleared).toBe(true);
    expect(s.delay).toBe(0);
  });

  it("is paid late when cleared after the due date, and keeps the delay", () => {
    const s = settle(inst({ payments: [{ id: "p", at: "2026-10-25T10:00", kind: "final" }] }), "2026-12-01");
    expect(s.status).toBe("late");
    expect(s.delay).toBe(10);
  });
});

describe("unpaid months (defaulter rule)", () => {
  const account = (installments: Installment[]) => ({ installments }) as unknown as FeeAccount;

  it("counts each overdue monthly installment as one month", () => {
    const a = account([inst({ id: "a", due: "2026-09-15" }), inst({ id: "b", due: "2026-10-15" }), inst({ id: "c", due: "2026-11-15" })]);
    expect(unpaidMonths(a, "2026-11-01")).toBe(2);
  });

  it("ignores cleared installments", () => {
    const a = account([inst({ due: "2026-09-15", payments: [{ id: "p", at: "2026-09-20T09:00", kind: "final" }] })]);
    expect(unpaidMonths(a, "2026-12-01")).toBe(0);
  });

  it("counts a bi-annual installment as one month per 30 days late, capped at its months", () => {
    const six = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];
    const a = (on: string) => unpaidMonths(account([inst({ months: six, due: "2026-04-15" })]), on);
    expect(a("2026-04-16")).toBe(1);
    expect(a("2026-05-15")).toBe(2);
    expect(a("2027-04-15")).toBe(6);
  });
});
