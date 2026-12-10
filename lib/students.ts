// Student directory: types, the school's roster and attendance records, loaded from Supabase by <DataGate>.

import { session, todayIso } from "./session";
import { supabase } from "./supabase";
import { isWorkday, teachers } from "./teachers";

export type DayStatus = "present" | "absent" | "leave";

export type DayLog = {
  /** ISO date, e.g. "2026-10-13". */
  date: string;
  status: DayStatus;
  remark?: string;
  /** Local time the register was submitted, "08:12". */
  at?: string;
};

export type Student = {
  id: string;
  name: string;
  gender: "Male" | "Female";
  /** Class/section, e.g. "10-A". */
  section: string;
  rollNo: number;
  regId: string;
  guardian: string;
  guardianRelation: "Father" | "Mother" | "Guardian";
  phone: string;
  email: string;
  dob: string;
  address: string;
  enrolled: string;
  today: DayStatus;
  /** Current-term attendance, 0-100 with one decimal. */
  termRate: number;
  term: Record<DayStatus, number>;
  /** Stable number from the id, for even spreads in lists. */
  seed: number;
};

/** Today: rosters and logs run up to this day. */
export const AS_OF = todayIso();
/** First day of the current academic year (from the school's start month). */
export let TERM_START = AS_OF;
export let TERM_LABEL = "This academic year";
/** Students under this attendance % are flagged (school policy). */
export let DEFAULTER_BELOW = 75;

/** Every class/section of the school, e.g. "1-A" ... "10-C". */
export const sections: string[] = [];

export const classTeacherOf = (section: string) => teachers.find((t) => t.classTeacher === section)?.name ?? "Not assigned";
export const gradeNum = (section: string) => parseInt(section);

/** Subjects of the student's grade, as set in onboarding. */
export function subjectsFor(s: Pick<Student, "section">) {
  return session.classes.find((c) => c.grade === gradeNum(s.section))?.subjects ?? [];
}

/** Stateless hash to [0, 1). */
export function hash(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** One of the school's school days and not a holiday. */
export const isSchoolDay = (iso: string) => isWorkday(iso);

/** Marked attendance by student id, oldest first. */
const logsByStudent = new Map<string, DayLog[]>();

/** Marked school days between two dates (inclusive), oldest first. */
export function attendanceLogs(s: Pick<Student, "id">, from: string, to = AS_OF): DayLog[] {
  return (logsByStudent.get(s.id) ?? []).filter((l) => l.date >= from && l.date <= to);
}

/** Replaces the stored logs of these students for one day (after a register is submitted). */
export function putDayLogs(date: string, marks: Record<string, { status: DayStatus; remark: string }>, at?: string) {
  for (const [id, m] of Object.entries(marks)) {
    const list = (logsByStudent.get(id) ?? []).filter((l) => l.date !== date);
    list.push({ date, status: m.status, ...(m.remark && { remark: m.remark }), ...(at && { at }) });
    list.sort((x, y) => x.date.localeCompare(y.date));
    logsByStudent.set(id, list);
  }
  for (const st of students) if (marks[st.id]) Object.assign(st, termOf(st.id));
}

export function tally(logs: DayLog[]) {
  const t: Record<DayStatus, number> = { present: 0, absent: 0, leave: 0 };
  for (const l of logs) t[l.status]++;
  const total = logs.length;
  return { ...t, total, rate: total ? Math.round((t.present / total) * 1000) / 10 : 0 };
}

function termOf(id: string) {
  const logs = attendanceLogs({ id }, TERM_START);
  const term = tally(logs);
  const today = logs.at(-1)?.date === AS_OF ? logs.at(-1)!.status : "present";
  return { today, termRate: term.rate, term: { present: term.present, absent: term.absent, leave: term.leave } };
}

export const students: Student[] = [];

export type StudentRow = {
  id: string;
  auth_user: string | null;
  name: string;
  email: string;
  gender: "Male" | "Female" | null;
  section: string | null;
  roll_no: number | null;
  reg_id: string;
  dob: string | null;
  guardian: string | null;
  guardian_relation: "Father" | "Mother" | "Guardian";
  phone: string | null;
  address: string | null;
  pending: boolean;
  enrolled: string;
};
export const STUDENT_COLUMNS = "id, auth_user, name, email, gender, section, roll_no, reg_id, dob, guardian, guardian_relation, phone, address, pending, enrolled";

const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 99991, 7);

export const toStudent = (r: StudentRow): Student => ({
  id: r.id,
  name: r.name,
  gender: r.gender ?? "Male",
  section: r.section ?? "",
  rollNo: r.roll_no ?? 0,
  regId: r.reg_id,
  guardian: r.guardian ?? "",
  guardianRelation: r.guardian_relation,
  phone: r.phone ?? "",
  email: r.email,
  dob: r.dob ?? "",
  address: r.address ?? "",
  enrolled: r.enrolled,
  seed: seedOf(r.id),
  ...termOf(r.id),
});

/** Student fields as stored. */
export const studentRow = (s: EnrollInput) => ({
  name: s.name.trim(),
  gender: s.gender,
  class: session.classes.find((c) => c.grade === gradeNum(s.section))?.id ?? null,
  section: s.section,
  guardian: s.guardian.trim(),
  guardian_relation: s.guardianRelation,
  phone: s.phone.trim() || null,
  email: s.email.trim().toLowerCase(),
  dob: s.dob || null,
  address: s.address.trim() || null,
});

/** Reads every row of a query in pages of 1000 (the API's cap). */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Students who joined through an invite and still need a class assigned. */
export const pendingStudents: PendingStudent[] = [];

/** Loads the roster this user may see, and this academic year's attendance. */
export async function loadStudents() {
  const sc = session.school!;
  const startMonth = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].indexOf(sc.year_start_month) + 1;
  const y = Number(AS_OF.slice(0, 4)) - (Number(AS_OF.slice(5, 7)) < startMonth ? 1 : 0);
  TERM_START = `${y}-${String(startMonth).padStart(2, "0")}-01`;
  TERM_LABEL = `Academic year ${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  DEFAULTER_BELOW = sc.student_attendance_below;
  sections.splice(0, sections.length, ...session.classes.flatMap((c) => c.sections).sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b)));

  const [rows, logs] = await Promise.all([
    fetchAll<StudentRow>((f, t) => supabase.from("students").select(STUDENT_COLUMNS).order("name").range(f, t)),
    fetchAll<{ student: string; date: string; status: DayStatus; remark: string; marked_at: string }>((f, t) =>
      supabase.from("student_attendance").select("student, date, status, remark, marked_at").gte("date", TERM_START).order("date").range(f, t),
    ),
  ]);
  logsByStudent.clear();
  for (const l of logs) {
    const list = logsByStudent.get(l.student) ?? [];
    const at = new Date(l.marked_at).toTimeString().slice(0, 5);
    list.push({ date: l.date, status: l.status, ...(l.remark && { remark: l.remark }), at });
    logsByStudent.set(l.student, list);
  }
  const enrolled = rows.filter((r) => !r.pending);
  students.splice(0, students.length, ...enrolled.map(toStudent));
  pendingStudents.splice(0, pendingStudents.length, ...rows.filter((r) => r.pending).map((r) => ({ id: r.id, name: r.name, email: r.email, joined: r.enrolled })));
}

/** Accepted an invite link but has no class, guardian or other details assigned yet. */
export type PendingStudent = { id: string; name: string; email: string; joined: string };

export type EnrollInput = Pick<Student, "name" | "gender" | "section" | "guardian" | "guardianRelation" | "phone" | "email" | "dob" | "address">;

/** "10-A" to "Grade 10-A". */
export const sectionLabel = (section: string) => `Grade ${section}`;
