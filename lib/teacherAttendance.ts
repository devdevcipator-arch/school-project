// Teacher attendance history: built from the check-in/check-out log in Supabase.

import { session, hhmm, todayIso } from "./session";
import { fetchAll } from "./students";
import { supabase } from "./supabase";
import { isWorkday, type Teacher } from "./teachers";

export type DayState = "present" | "late" | "absent";

export type DayRecord = {
  /** ISO date, e.g. "2026-10-13". */
  date: string;
  state: DayState;
  checkIn?: string;
  checkOut?: string;
  /** Minutes after the school start time (late days only). */
  minutesLate?: number;
  /** Absence note. */
  note?: string;
};

/** Teachers are marked late after the school start time. */
export const SCHOOL_START = "08:00";

type LogRow = { teacher: string; date: string; check_in: string | null; check_out: string | null; note: string | null };
const logs = new Map<string, Map<string, LogRow>>();
/** Approved leave periods by teacher id. */
const leaves = new Map<string, { from: string; to: string }[]>();

const pad = (n: number) => String(n).padStart(2, "0");
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const shift = (iso: string, d: number) => {
  const x = new Date(`${iso}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + d);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
};

/** Loads every check-in row this user may see (principal: all teachers; teacher: their own) and approved leave. */
export async function loadTeacherAttendance() {
  const [rows, lv] = await Promise.all([
    fetchAll<LogRow>((f, t) => supabase.from("teacher_attendance").select("teacher, date, check_in, check_out, note").order("date").range(f, t)),
    fetchAll<{ teacher: string; from_at: string; to_at: string }>((f, t) =>
      supabase.from("leave_requests").select("teacher, from_at, to_at").eq("status", "Approved").range(f, t),
    ),
  ]);
  logs.clear();
  for (const r of rows) {
    if (!logs.has(r.teacher)) logs.set(r.teacher, new Map());
    logs.get(r.teacher)!.set(r.date, r);
  }
  leaves.clear();
  for (const l of lv) leaves.set(l.teacher, [...(leaves.get(l.teacher) ?? []), { from: l.from_at.slice(0, 10), to: l.to_at.slice(0, 10) }]);
}

/** Stores a check-in/out change made in this session. */
export function putCheckIn(teacherId: string, date: string, row: Partial<LogRow>) {
  if (!logs.has(teacherId)) logs.set(teacherId, new Map());
  const m = logs.get(teacherId)!;
  m.set(date, { teacher: teacherId, date, check_in: null, check_out: null, note: null, ...m.get(date), ...row });
}

export const checkInRow = (teacherId: string, date: string) => logs.get(teacherId)?.get(date);

/** Every working day since the teacher joined, newest first. Today shows only once they checked in. */
export function attendanceHistory(t: Teacher, today = new Date()): DayRecord[] {
  void today;
  const start = hhmm(session.school?.start_time) || SCHOOL_START;
  const mine = logs.get(t.id) ?? new Map<string, LogRow>();
  const onLeave = (d: string) => (leaves.get(t.id) ?? []).some((l) => l.from <= d && d <= l.to);
  const todayStr = todayIso();
  const out: DayRecord[] = [];
  for (let d = t.joined; d <= todayStr; d = shift(d, 1)) {
    const r = mine.get(d);
    if (!r && !isWorkday(d)) continue;
    if (r?.check_in) {
      const inT = hhmm(r.check_in);
      const late = minutes(inT) - minutes(start);
      out.push({ date: d, state: late > 0 ? "late" : "present", checkIn: inT, checkOut: hhmm(r.check_out) || undefined, minutesLate: late > 0 ? late : undefined, ...(r.note && { note: r.note }) });
    } else if (d < todayStr) {
      if (t.status === "inactive" || t.pending) continue;
      out.push({ date: d, state: "absent", note: r?.note ?? (onLeave(d) ? "Approved leave" : "No check-in") });
    }
  }
  return out.reverse();
}

export type AttendanceSummary = Record<DayState, number> & { total: number; rate: number; avgLate: number };

export function summarize(records: DayRecord[]): AttendanceSummary {
  const s = { present: 0, late: 0, absent: 0 };
  let lateMins = 0;
  for (const r of records) {
    s[r.state]++;
    if (r.minutesLate) lateMins += r.minutesLate;
  }
  const total = records.length;
  return {
    ...s,
    total,
    // Attended = on time + late, out of all working days.
    rate: total ? Math.round(((s.present + s.late) / total) * 1000) / 10 : 0,
    avgLate: s.late ? Math.round(lateMins / s.late) : 0,
  };
}
