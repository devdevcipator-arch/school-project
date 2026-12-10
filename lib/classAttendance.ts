// Teacher portal, Class Attendance: assigned sections, rosters and submitted registers (Supabase).

import { session } from "./session";
import { attendanceLogs, isSchoolDay, putDayLogs, students, type DayStatus, type Student } from "./students";
import { supabase } from "./supabase";
import { teachers } from "./teachers";

/** Sections this teacher teaches: their class-teacher section first, then every section of the grades they teach. */
export const mySections: { section: string; label: string }[] = [];

export function loadMySections() {
  const t = teachers.find((x) => x.id === session.personId);
  if (!t) return;
  const grades = t.classes.map((g) => Number(g.replace("Grade ", "")));
  const list = [
    ...(t.classTeacher ? [t.classTeacher] : []),
    ...session.classes.filter((c) => grades.includes(c.grade)).flatMap((c) => c.sections),
  ];
  const unique = [...new Set(list)];
  mySections.splice(0, mySections.length, ...unique.map((s) => ({ section: s, label: `Grade ${parseInt(s)} - Section ${s.split("-")[1] ?? s}` })));
}

export const rosterOf = (section: string): Student[] => students.filter((s) => s.section === section).sort((a, b) => a.rollNo - b.rollNo);

export type Mark = { status: DayStatus; remark: string };
export type Marks = Record<string, Mark>;

/** Exception-based default: everyone starts Present. */
export const allPresent = (roster: Student[]): Marks => Object.fromEntries(roster.map((s) => [s.id, { status: "present", remark: "" }]));

/** The register submitted for a day, or null when none was submitted. Students added later count as Present. */
export function pastRegister(roster: Student[], date: string): Marks | null {
  const logs = roster.map((s) => attendanceLogs(s, date, date)[0]);
  if (!logs.some(Boolean)) return null;
  return Object.fromEntries(roster.map((s, i) => [s.id, { status: logs[i]?.status ?? "present", remark: logs[i]?.remark ?? "" }]));
}

/** Time a day's register was submitted, e.g. "08:12". */
export const pastSubmitTime = (roster: Student[], date: string) =>
  roster.map((s) => attendanceLogs(s, date, date)[0]?.at ?? "").sort().at(-1) || undefined;

/** Saves a day's register for the whole roster. */
export async function submitRegister(date: string, marks: Marks) {
  const rows = Object.entries(marks).map(([student, m]) => ({ student, date, status: m.status, remark: m.status === "present" ? "" : m.remark.trim(), marked_by: session.personId || null, marked_at: new Date().toISOString() }));
  const { error } = await supabase.from("student_attendance").upsert(rows);
  if (error) throw new Error(error.message);
  putDayLogs(date, marks, new Date().toTimeString().slice(0, 5));
}

export const remarkPresets: Record<Exclude<DayStatus, "present">, string[]> = {
  absent: ["Informed via parent call", "No information from parents", "Sick, guardian informed"],
  leave: ["Medical certificate submitted", "Approved leave application", "Family event"],
};

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Nearest school day before (dir -1) or after (dir 1) a date. */
export function nextSchoolDay(iso: string, dir: 1 | -1) {
  let d = shift(iso, dir);
  for (let i = 0; i < 90 && !isSchoolDay(d); i++) d = shift(d, dir);
  return d;
}

/** School days from `from` to `to`, inclusive. */
export function schoolDaysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = shift(d, 1)) if (isSchoolDay(d)) out.push(d);
  return out;
}
