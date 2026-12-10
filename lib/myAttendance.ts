// Teacher portal, My Attendance: the signed-in teacher's own record, from Supabase.

import { session, hhmm } from "./session";
import { attendanceHistory, type DayRecord } from "./teacherAttendance";
import { teachers, type Teacher } from "./teachers";

/** The signed-in teacher; filled by loadMe() before the portal renders. */
export const me: Teacher = { id: "", name: "", empId: "", email: "", phone: "", classTeacher: null, classes: [], subjects: [], status: "active", checkIn: { state: "none" }, joined: "" };

/** School hours (from onboarding). */
export const SHIFT = { start: "08:00", end: "14:30" };
/** Academic session start. */
export const SESSION_START = "2026-08-01";

export function loadMe() {
  const t = teachers.find((x) => x.id === session.personId);
  if (t) Object.assign(me, t);
  SHIFT.start = hhmm(session.school?.start_time) || SHIFT.start;
  SHIFT.end = hhmm(session.school?.end_time) || SHIFT.end;
}

export const myHistory = (today = new Date()) => attendanceHistory(me, today);

/** Consecutive on-time working days, counting back from the latest record. */
export function onTimeStreak(records: DayRecord[]) {
  let n = 0;
  for (const r of records) {
    if (r.state !== "present") break;
    n++;
  }
  return n;
}
