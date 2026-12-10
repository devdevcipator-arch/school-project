// Teacher portal, Class Fees: a monthly Paid / Unpaid fee register for each assigned section.
// Platform rule: status, dates and remarks only, never amounts. Reads and writes the fee ledger in Supabase.

import { accounts, DUE_DAY, DEFAULTER_MONTHS, loadFees, MONTHS, settle, shortDate, unpaidMonths, type FeeAccount } from "./fees";
import type { Student } from "./students";
import { supabase } from "./supabase";

export type FeeMarkStatus = "paid" | "unpaid";
export type FeeMark = { status: FeeMarkStatus; remark: string; paidOn?: string };
export type FeeMarks = Record<string, FeeMark>;

const blank = (s: Student): FeeAccount => ({ student: s, plan: "monthly", plans: {}, years: [], installments: [] });
export const accountOf = (s: Student): FeeAccount => accounts.find((a) => a.student.id === s.id) ?? blank(s);

/** Fee months the register covers: the academic year up to the viewer's current month. */
export function feeMonthsUpTo(todayIso: string) {
  const upTo = MONTHS.filter((m) => m <= todayIso.slice(0, 7));
  return upTo.length ? upTo : MONTHS.slice(0, 1);
}

/** "2026-10" to "15 Oct 2026". */
export const dueDateOf = (ym: string) => shortDate(`${ym}-${DUE_DAY}`);

/** Date a past month's register was last paid into, e.g. "25 Sep 2026" (none when nobody paid). */
export const pastSubmitDate = (roster: Student[], ym: string) => {
  const last = roster
    .flatMap((s) => accountOf(s).installments.filter((i) => i.months.includes(ym)).flatMap((i) => i.payments.map((p) => p.at)))
    .sort()
    .at(-1);
  return last ? shortDate(last) : undefined;
};

/** The month's register as the fee office ledger has it: cleared installments are Paid. */
export function ledgerRegister(roster: Student[], ym: string): FeeMarks {
  return Object.fromEntries(
    roster.map((s) => {
      const inst = accountOf(s).installments.find((i) => i.months.includes(ym));
      if (!inst) return [s.id, { status: "paid", remark: "" }];
      const st = settle(inst);
      if (st.cleared) return [s.id, { status: "paid", remark: "", paidOn: st.clearedAt!.slice(0, 10) }];
      const remark = inst.remark || (inst.payments.length ? "Part payment made, balance pending" : "");
      return [s.id, { status: "unpaid", remark }];
    }),
  );
}

export const allMarked = (roster: Student[], status: FeeMarkStatus, prev: FeeMarks, todayIso: string): FeeMarks =>
  Object.fromEntries(
    roster.map((s) => [s.id, status === "paid" ? { status, remark: "", paidOn: prev[s.id]?.paidOn ?? todayIso } : { status, remark: prev[s.id]?.remark ?? "" }]),
  );

/** Unpaid months on the fee ledger, with its tone for the roster badge. */
export function feeStanding(s: Student) {
  const months = unpaidMonths(accountOf(s));
  return { months, defaulter: months >= DEFAULTER_MONTHS };
}

export const feeRemarkPresets = ["Reminder sent to parents", "Parent promised to pay this week", "Concession request pending", "Part payment made, balance pending"];

/** Saves a month's register: Paid clears the installment covering that month, Unpaid reopens it. */
export async function submitFeeRegister(roster: Student[], ym: string, marks: FeeMarks) {
  for (const s of roster) {
    const m = marks[s.id];
    const inst = accountOf(s).installments.find((i) => i.months.includes(ym));
    if (!m || !inst) continue;
    const cleared = settle(inst).cleared;
    if (m.status === "paid" && !cleared) {
      const day = m.paidOn ?? new Date().toLocaleDateString("en-CA");
      const { error } = await supabase.from("fee_payments").insert({ installment: inst.id, kind: "final", paid_at: new Date(`${day}T${new Date().toTimeString().slice(0, 8)}`).toISOString() });
      if (error) throw new Error(error.message);
    } else if (m.status === "unpaid" && cleared) {
      const { error } = await supabase.from("fee_payments").delete().eq("installment", inst.id).eq("kind", "final");
      if (error) throw new Error(error.message);
    }
  }
  await loadFees();
}
