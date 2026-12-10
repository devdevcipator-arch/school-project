// Student fee tracking: installment plans, due dates, payment records and each student's
// installment behavior from the day they enrolled, loaded from Supabase.
// Platform rule: fees are tracked by status, dates and behavior only. No amounts or currency.

import { session } from "./session";
import { AS_OF, fetchAll, students, type Student } from "./students";
import { supabase } from "./supabase";

/* ---------------- Calendar ---------------- */

/** Fees fall due on this day of the month (school setting). */
export let DUE_DAY = 15;
/** This many unpaid months makes a critical defaulter (school setting). */
export let DEFAULTER_MONTHS = 2;
/** First month of the academic year, 0 = January (school setting). */
let START_IDX = 3;

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Academic years start in the school's start month, e.g. 2026 gives "2026-27". */
export const yearLabel = (start: number) => `${start}-${pad((start + 1) % 100)}`;
/** The twelve months (yyyy-mm) of the academic year starting in `start`. */
export const academicMonths = (start: number) => Array.from({ length: 12 }, (_, k) => `${start + (START_IDX + k >= 12 ? 1 : 0)}-${pad(((START_IDX + k) % 12) + 1)}`);

const startOf = (iso: string) => Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) - 1 < START_IDX ? 1 : 0);
let CURRENT_START = startOf(AS_OF);
export let ACADEMIC_YEAR = yearLabel(CURRENT_START);
/** Months of the current academic year. */
export const MONTHS: string[] = academicMonths(CURRENT_START);

/** Academic year a date falls in, e.g. "2026-02-10" gives "2025-26". */
export const academicYearOf = (iso: string) => yearLabel(startOf(iso));

/** Month names in academic order (start month first), as "04" ... "03" with labels. */
export const academicMonthNames: { mm: string; name: string }[] = [];

/** "2026-10" to "October 2026". */
export const monthLabel = (ym: string) => `${monthNames[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** "2026-10" to "Oct". */
export const monthShort = (ym: string) => shortMonths[Number(ym.slice(5, 7)) - 1];
/** "2026-10-15" to "15 Oct 2026". */
export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${shortMonths[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
/** "2026-10-05T10:24" to "5 Oct 2026, 10:24 AM". */
export function stamp(iso: string) {
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  return `${shortDate(iso)}, ${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

const DAY = 86_400_000;
const toDay = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY;
export const daysBetween = (from: string, to: string) => toDay(to) - toDay(from);

export type Period = { key: string; label: string; months: string[] };

/** Month and term choices for the period selector (current year), newest first; months stop at the current one. */
export const periods: Period[] = [];

/** Recomputes the calendar from the school's settings. */
function setCalendar() {
  const sc = session.school;
  if (sc) {
    DUE_DAY = sc.fee_due_day;
    DEFAULTER_MONTHS = sc.defaulter_months;
    START_IDX = Math.max(0, monthNames.indexOf(sc.year_start_month));
  }
  CURRENT_START = startOf(AS_OF);
  ACADEMIC_YEAR = yearLabel(CURRENT_START);
  MONTHS.splice(0, 12, ...academicMonths(CURRENT_START));
  academicMonthNames.splice(0, 12, ...academicMonths(2000).map((m) => ({ mm: m.slice(5, 7), name: monthNames[Number(m.slice(5, 7)) - 1] })));
  const span = (ms: string[]) => `${monthShort(ms[0])} ${ms[0].slice(0, 4)} - ${monthShort(ms[5])} ${ms[5].slice(0, 4)}`;
  periods.splice(
    0,
    periods.length,
    ...MONTHS.filter((m) => m <= AS_OF.slice(0, 7))
      .reverse()
      .map((m) => ({ key: m, label: monthLabel(m), months: [m] })),
    { key: "term1", label: `First Term (${span(MONTHS.slice(0, 6))})`, months: MONTHS.slice(0, 6) },
    { key: "term2", label: `Second Term (${span(MONTHS.slice(6))})`, months: MONTHS.slice(6) },
  );
}
setCalendar();
export const CURRENT_PERIOD = AS_OF.slice(0, 7);

/* ---------------- Plans & payments ---------------- */

export type Plan = "monthly" | "biannual" | "annual";

export const plans: { key: Plan; label: string; short: string }[] = [
  { key: "monthly", label: "Monthly Installments", short: "Monthly" },
  { key: "biannual", label: "Installment 1 & 2 (Bi-annual)", short: "Bi-annual" },
  { key: "annual", label: "Full Annual", short: "Annual" },
];
export const planOf = (p: Plan) => plans.find((x) => x.key === p)!;

export type Payment = {
  /** Internal key only; never shown. */
  id: string;
  /** ISO date-time, e.g. "2026-10-05T10:24". */
  at: string;
  /** "part" leaves the installment open; "final" clears it. */
  kind: "part" | "final";
};

export type Installment = {
  id: string;
  /** Academic year, e.g. "2026-27". */
  year: string;
  label: string;
  /** Months (yyyy-mm) this installment covers. */
  months: string[];
  due: string;
  payments: Payment[];
  /** Note the class teacher left on the Class Fees register. */
  remark?: string;
};

export type FeeAccount = {
  student: Student;
  /** Plan for the current academic year. */
  plan: Plan;
  /** Plan chosen in each academic year since enrollment. */
  plans: Record<string, Plan>;
  /** Academic years on record, oldest first. */
  years: string[];
  installments: Installment[];
};

export type InstallmentStatus = "ontime" | "late" | "partial" | "overdue" | "due" | "upcoming";

export const installmentLabel: Record<InstallmentStatus, string> = {
  ontime: "Paid on time",
  late: "Paid late",
  partial: "Partially paid",
  overdue: "Overdue",
  due: "Due",
  upcoming: "Upcoming",
};

/** Where one installment stands as of a date. */
export function settle(i: Installment, on = AS_OF) {
  const final = i.payments.find((p) => p.kind === "final");
  const late = daysBetween(i.due, on);
  const clearedAt = final?.at;
  const delay = clearedAt ? Math.max(0, daysBetween(i.due, clearedAt)) : Math.max(0, late);
  const status: InstallmentStatus = clearedAt
    ? delay > 0
      ? "late"
      : "ontime"
    : i.payments.length
      ? "partial"
      : late > 0
        ? "overdue"
        : late >= -15
          ? "due"
          : "upcoming";
  return { cleared: !!clearedAt, clearedAt, late, delay, status };
}

/* ---------------- Student status for a period ---------------- */

export type FeeStatus = "paid" | "partial" | "delayed" | "defaulter" | "pending";

export const statusMeta: Record<FeeStatus, { label: string }> = {
  paid: { label: "Paid" },
  partial: { label: "Partial" },
  delayed: { label: "Delayed" },
  defaulter: { label: "Defaulter" },
  pending: { label: "Not yet due" },
};

/** Months of fees left unpaid past their due date (bi-annual / annual count each 30 days late as a month). */
export function unpaidMonths(a: FeeAccount, on = AS_OF) {
  let n = 0;
  for (const i of a.installments) {
    const s = settle(i, on);
    if (!s.cleared && s.late > 0) n += i.months.length === 1 ? 1 : Math.min(i.months.length, 1 + Math.floor(s.late / 30));
  }
  return n;
}

export type FeeRecord = {
  account: FeeAccount;
  /** Installments covering the selected period. */
  current: Installment[];
  /** Earlier installments still unpaid (carried forward). */
  arrears: Installment[];
  /** Days since the oldest unpaid due date (0 if nothing is overdue). */
  overdueDays: number;
  /** Next due date when nothing is overdue yet. */
  nextDue?: string;
  /** Date shown in the directory: oldest unpaid overdue date, else the next or current due date. */
  dueDate: string;
  paidOn?: string;
  months: number;
  status: FeeStatus;
};

export function recordFor(a: FeeAccount, period: Period, on = AS_OF): FeeRecord {
  const start = `${period.months[0]}-01`;
  const current = a.installments.filter((i) => i.months.some((m) => period.months.includes(m)));
  const arrears = a.installments.filter((i) => !current.includes(i) && i.due < start && !settle(i, on).cleared);
  const cur = current.map((i) => ({ i, s: settle(i, on) }));
  const open = [...arrears.map((i) => ({ i, s: settle(i, on) })), ...cur].filter((x) => !x.s.cleared);
  const overdueRows = open.filter((x) => x.s.late > 0);
  const overdueDays = overdueRows.length ? Math.max(...overdueRows.map((x) => x.s.late)) : 0;
  const months = unpaidMonths(a, on);
  const partPaid = open.some((x) => x.i.payments.length > 0);
  const status: FeeStatus = !open.length ? "paid" : months >= DEFAULTER_MONTHS ? "defaulter" : overdueDays > 0 ? (partPaid ? "partial" : "delayed") : partPaid ? "partial" : "pending";
  const nextDue = open.filter((x) => x.s.late <= 0).map((x) => x.i.due).sort()[0];
  return {
    account: a,
    current,
    arrears,
    overdueDays,
    nextDue,
    dueDate: overdueRows.map((x) => x.i.due).sort()[0] ?? nextDue ?? current[0]?.due ?? "",
    paidOn: open.length ? undefined : cur.map((x) => x.s.clearedAt).filter(Boolean).sort().at(-1),
    months,
    status,
  };
}

/* ---------------- Installment behavior ---------------- */

export type BehaviorKey = "punctual" | "mostly" | "late" | "parts" | "defaulter";

export const behaviors: { key: BehaviorKey; label: string; hint: string }[] = [
  { key: "punctual", label: "Always on time", hint: "Every installment cleared by the due date" },
  { key: "mostly", label: "Mostly on time", hint: "75% or more cleared by the due date" },
  { key: "late", label: "Frequently late", hint: "Under 75% cleared by the due date" },
  { key: "parts", label: "Pays in parts", hint: "Paid one installment in five or more in parts" },
  { key: "defaulter", label: "Chronic defaulter", hint: `${DEFAULTER_MONTHS}+ months unpaid right now` },
];
export const behaviorOf = (k: BehaviorKey) => behaviors.find((b) => b.key === k)!;

export type MonthState = InstallmentStatus | "covered";

/**
 * A student's installment behavior record. With no `year` it covers every year since enrollment;
 * the month strip always shows one academic year (the given one, or the current one).
 */
export function behaviorFor(a: FeeAccount, year?: string, on = AS_OF) {
  const pool = year ? a.installments.filter((i) => i.year === year) : a.installments;
  const billed = pool.filter((i) => i.due <= on || i.payments.length > 0).map((i) => ({ i, s: settle(i, on) }));
  const onTime = billed.filter((x) => x.s.status === "ontime").length;
  const late = billed.filter((x) => x.s.status === "late");
  const partials = billed.filter((x) => x.i.payments.some((p) => p.kind === "part")).length;
  const unpaid = billed.filter((x) => !x.s.cleared && x.s.late > 0).length;
  const delays = late.map((x) => x.s.delay);
  const months = unpaidMonths(a, on);
  const due = billed.filter((x) => x.s.late > 0 || x.s.cleared).length;
  const rate = due ? Math.round((onTime / due) * 100) : 100;
  // Current streak of installments cleared on time, newest first.
  let streak = 0;
  for (const x of [...billed].reverse()) {
    if (x.s.status === "ontime") streak++;
    else if (x.s.late > 0 || x.s.cleared) break;
  }
  const key: BehaviorKey = months >= DEFAULTER_MONTHS ? "defaulter" : due && partials / due >= 0.2 ? "parts" : rate >= 95 && !unpaid ? "punctual" : rate >= 75 ? "mostly" : "late";
  // Month-by-month record; months inside an upfront installment share its state.
  const stripYear = year ?? ACADEMIC_YEAR;
  const timeline = academicMonths(Number(stripYear.slice(0, 4))).map((m) => {
    const i = a.installments.find((x) => x.months.includes(m));
    if (!i) return { month: m, state: null, delay: 0 };
    const s = settle(i, on);
    const state: MonthState = i.months[0] !== m && s.cleared ? "covered" : s.status;
    return { month: m, state, delay: s.delay };
  });
  return {
    key,
    rate,
    onTime,
    late: late.length,
    partials,
    unpaid,
    months,
    avgDelay: delays.length ? Math.round(delays.reduce((n, d) => n + d, 0) / delays.length) : 0,
    maxDelay: Math.max(0, ...delays, ...billed.filter((x) => !x.s.cleared && x.s.late > 0).map((x) => x.s.late)),
    streak,
    due,
    timeline,
    stripYear,
  };
}

export type Behavior = ReturnType<typeof behaviorFor>;


export type PaymentTiming = "ontime" | "late" | "part";

export const timings: { key: PaymentTiming; label: string; hint: string }[] = [
  { key: "ontime", label: "On time", hint: "Full payment by the due date" },
  { key: "late", label: "Late", hint: "Full payment after the due date" },
  { key: "part", label: "Part payment", hint: "Installment paid in parts" },
];

export type PaymentEntry = { a: FeeAccount; i: Installment; p: Payment; late: number; timing: PaymentTiming };

const entry = (a: FeeAccount, i: Installment, p: Payment): PaymentEntry => {
  const late = Math.max(0, daysBetween(i.due, p.at));
  return { a, i, p, late, timing: p.kind === "part" ? "part" : late > 0 ? "late" : "ontime" };
};

/** Every payment the student has made since enrollment, newest first, with its installment and timing. */
export function paymentRecords(a: FeeAccount) {
  return a.installments.flatMap((i) => i.payments.map((p) => entry(a, i, p))).sort((x, y) => y.p.at.localeCompare(x.p.at));
}

/** Every payment by every student since they joined, newest first. */
export const allPayments = (list: FeeAccount[]) => list.flatMap((a) => a.installments.flatMap((i) => i.payments.map((p) => entry(a, i, p)))).sort((x, y) => y.p.at.localeCompare(x.p.at));

/* ---------------- Ledger (Supabase) ---------------- */

export const accounts: FeeAccount[] = [];

const localStamp = (ts: string) => {
  const d = new Date(ts);
  return `${d.toLocaleDateString("en-CA")}T${d.toTimeString().slice(0, 5)}`;
};

/** Loads every plan, installment and payment this user may see, and builds one account per student. */
export async function loadFees() {
  setCalendar();
  if (session.role !== "student") await supabase.rpc("ensure_fee_year");
  const [plans, inst, pays] = await Promise.all([
    fetchAll<{ student: string; academic_year: string; plan: Plan }>((f, t) => supabase.from("student_fee_plans").select("student, academic_year, plan").range(f, t)),
    fetchAll<{ id: string; student: string; academic_year: string; label: string; months: string[]; due: string; remark: string }>((f, t) =>
      supabase.from("fee_installments").select("id, student, academic_year, label, months, due, remark").order("due").range(f, t),
    ),
    fetchAll<{ id: string; installment: string; paid_at: string; kind: Payment["kind"] }>((f, t) =>
      supabase.from("fee_payments").select("id, installment, paid_at, kind").order("paid_at").range(f, t),
    ),
  ]);
  const payBy = new Map<string, Payment[]>();
  for (const p of pays) payBy.set(p.installment, [...(payBy.get(p.installment) ?? []), { id: p.id, at: localStamp(p.paid_at), kind: p.kind }]);
  const instBy = new Map<string, Installment[]>();
  for (const i of inst) {
    instBy.set(i.student, [
      ...(instBy.get(i.student) ?? []),
      { id: i.id, year: i.academic_year, label: i.label, months: i.months.map((m) => m.slice(0, 7)), due: i.due, payments: payBy.get(i.id) ?? [], remark: i.remark },
    ]);
  }
  const planBy = new Map<string, Record<string, Plan>>();
  for (const p of plans) planBy.set(p.student, { ...planBy.get(p.student), [p.academic_year]: p.plan });
  accounts.splice(
    0,
    accounts.length,
    ...students.map((st) => {
      const byYear = planBy.get(st.id) ?? {};
      const years = Object.keys(byYear).sort();
      return { student: st, plan: byYear[ACADEMIC_YEAR] ?? "monthly", plans: byYear, years: years.length ? years : [ACADEMIC_YEAR], installments: instBy.get(st.id) ?? [] };
    }),
  );
}

/**
 * Whether a payment date falls in the chosen academic year and month.
 * `month` is "all", a calendar month "yyyy-mm" (when a year is chosen) or "mm" (that month in any year).
 */
export const paidIn = (at: string, year: string, month: string) =>
  (year === "all" || academicYearOf(at) === year) && (month === "all" || (month.length === 2 ? at.slice(5, 7) === month : at.startsWith(month)));
