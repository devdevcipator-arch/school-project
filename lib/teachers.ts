// Teachers Management: types + the school's teacher roster, loaded from Supabase by <DataGate>.

import { session, todayIso, hhmm } from "./session";
import { supabase } from "./supabase";

export type TeacherStatus = "active" | "inactive";
export type CheckIn = { state: "present" | "late" | "absent" | "none"; time?: string };

export type Teacher = {
  id: string;
  name: string;
  empId: string;
  email: string;
  phone: string;
  /** Primary class/section this teacher is class teacher of, e.g. "10-A". */
  classTeacher: string | null;
  /** Grades taught as subject teacher. */
  classes: string[];
  subjects: string[];
  status: TeacherStatus;
  checkIn: CheckIn;
  joined: string;
  /** Joined through an invite link and still waiting for the principal to assign classes and subjects. */
  pending?: boolean;
};

/** Subjects taught at the school (from onboarding), grades and section letters. Filled by loadTeachers(). */
export const subjects: string[] = [];
export const grades: string[] = [];
export const sections: string[] = [];

/** No suggested email: schools use their own addresses. */
export function emailFor(name: string) {
  void name;
  return "";
}

export const teachers: Teacher[] = [];

export type TeacherRow = {
  id: string;
  auth_user: string | null;
  name: string;
  emp_id: string;
  email: string;
  phone: string | null;
  class_teacher_section: string | null;
  classes: number[];
  subjects: string[];
  status: TeacherStatus;
  pending: boolean;
  joined: string;
};
export const TEACHER_COLUMNS = "id, auth_user, name, emp_id, email, phone, class_teacher_section, classes, subjects, status, pending, joined";

/** Today's check-in rows, by teacher id. */
const todayCheckIns = new Map<string, string | null>();

/** Teachers are late after the school start time. */
export function checkInOf(r: Pick<TeacherRow, "id" | "status" | "pending">): CheckIn {
  if (r.status === "inactive" || r.pending) return { state: "none" };
  if (!todayCheckIns.has(r.id)) return { state: isWorkday(todayIso()) ? "absent" : "none" };
  const t = hhmm(todayCheckIns.get(r.id));
  if (!t) return { state: "absent" };
  return { state: t > hhmm(session.school?.start_time) ? "late" : "present", time: t };
}

/** Working day for the school: one of its school days and not inside a holiday. */
export function isWorkday(iso: string) {
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${iso}T00:00:00Z`).getUTCDay()];
  if (!(session.school?.school_days ?? []).includes(day)) return false;
  return !session.holidays.some((h) => h.start_date <= iso && iso <= h.end_date);
}

export const toTeacher = (r: TeacherRow): Teacher => ({
  id: r.id,
  name: r.name,
  empId: r.emp_id,
  email: r.email,
  phone: r.phone ?? "",
  classTeacher: r.class_teacher_section,
  classes: [...r.classes].sort((a, b) => a - b).map((g) => `Grade ${g}`),
  subjects: r.subjects,
  status: r.status,
  checkIn: checkInOf(r),
  joined: r.joined,
  ...(r.pending && { pending: true }),
});

/** Teacher fields as stored. */
export const teacherRow = (t: Teacher) => ({
  name: t.name.trim(),
  emp_id: t.empId,
  email: t.email.trim().toLowerCase(),
  phone: t.phone || null,
  class_teacher_section: t.classTeacher,
  class_teacher_of: t.classTeacher ? (session.classes.find((c) => c.grade === parseInt(t.classTeacher!))?.id ?? null) : null,
  classes: t.classes.map((g) => Number(g.replace("Grade ", ""))),
  subjects: t.subjects,
  status: t.status,
  pending: !!t.pending,
});

/** Loads the roster and today's check-ins into `teachers`. */
export async function loadTeachers() {
  const cls = session.classes;
  grades.splice(0, grades.length, ...cls.map((c) => `Grade ${c.grade}`));
  subjects.splice(0, subjects.length, ...[...new Set(cls.flatMap((c) => c.subjects))].sort());
  sections.splice(0, sections.length, ...[...new Set(cls.flatMap((c) => c.sections.map((x) => x.split("-")[1] ?? x)))].sort());
  const [{ data: rows }, { data: today }] = await Promise.all([
    supabase.from("teachers").select(TEACHER_COLUMNS).order("name"),
    supabase.from("teacher_attendance").select("teacher, check_in").eq("date", todayIso()),
  ]);
  todayCheckIns.clear();
  for (const r of today ?? []) todayCheckIns.set(r.teacher, r.check_in);
  teachers.splice(0, teachers.length, ...((rows ?? []) as TeacherRow[]).map(toTeacher));
}

const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-14" to "14 Oct 2026". */
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${shortMonths[m - 1]} ${y}`;
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** "07:42" to "07:42 AM". */
export function clock(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Grade number of a class/section like "10-A". */
export const gradeOf = (section: string) => `Grade ${section.split("-")[0]}`;

export function teachesGrade(t: Teacher, grade: string) {
  return t.classes.includes(grade) || (t.classTeacher !== null && gradeOf(t.classTeacher) === grade);
}

export const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const periods = ["08:00", "08:45", "09:30", "10:30", "11:15", "12:00"];

/** Deterministic weekly timetable from a teacher's subjects and classes (mock until the timetable module exists). */
export function weeklySchedule(t: Teacher): (null | { subject: string; cls: string })[][] {
  const cls = t.classTeacher ? [t.classTeacher, ...t.classes.map((g) => `${g.replace("Grade ", "")}-A`).filter((c) => c !== t.classTeacher)] : t.classes.map((g) => `${g.replace("Grade ", "")}-A`);
  const seed = [...t.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  return days.map((_, d) =>
    periods.map((_, p) => {
      if ((p + d + seed) % 4 === 3 || !cls.length) return null; // free period
      const k = d * periods.length + p + seed;
      return { subject: t.subjects[k % t.subjects.length], cls: cls[k % cls.length] };
    }),
  );
}
