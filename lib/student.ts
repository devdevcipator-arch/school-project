// Student portal: navigation, page titles, and the signed-in student's own data (loaded from Supabase).

import { rosterOf } from "./classAttendance";
import { session } from "./session";
import { AS_OF, attendanceLogs, students, TERM_LABEL, TERM_START, type Student } from "./students";
import { supabase } from "./supabase";
import { teachers } from "./teachers";

export const studentNav = [
  { href: "/student", label: "Overview", icon: "M4 4h7v7H4z M13 4h7v4h-7z M13 10h7v10h-7z M4 13h7v7H4z" },
  { href: "/student/attendance", label: "My Attendance", icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2" },
  { href: "/student/assessments", label: "Assessments", icon: "M9 4h6 M8 4H6v17h12V4h-2 M9 10h6 M9 14h6 M9 18h3" },
  { href: "/student/reports", label: "Reports", icon: "M4 19V5 M4 19h16 M8 15l3-4 3 2 5-6" },
  { href: "/student/resources", label: "Resources", icon: "M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 1-2-2z M11 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7 M14 8h3 M14 12h3" },
  { href: "/student/notices", label: "Notices", icon: "M3 11l15-6v14L3 13z M7 13v5h3v-4" },
  { href: "/student/ai", label: "Student AI", icon: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5 18 18 M6 18l2.5-2.5 M15.5 8.5 18 6" },
];

/** Title block shown in the portal top bar, opposite the profile card. */
export const studentTitles: Record<string, { eyebrow: string; title: string; description: string }> = {
  "/student": {
    eyebrow: "Overview",
    title: "My Day",
    description: "Your daily hub: attendance, pending quizzes and homework, and your latest result.",
  },
  "/student/attendance": {
    eyebrow: "My Attendance",
    title: "My Attendance Record",
    description: "See which days you were present, absent or on leave this term. Read-only.",
  },
  "/student/assessments": {
    eyebrow: "Assessments",
    title: "Tests, Quizzes & Homework",
    description: "Your quizzes, tests and homework with their due dates. View-only reminders.",
  },
  "/student/reports": {
    eyebrow: "Reports",
    title: "My Progress Reports",
    description: "Performance reports written by your teachers for each time frame. Read-only.",
  },
  "/student/resources": {
    eyebrow: "Resources",
    title: "Subject Folders & Library",
    description: "Textbooks, helping materials and lecture slides shared by your teachers.",
  },
  "/student/notices": {
    eyebrow: "Notices",
    title: "Notices & Circulars",
    description: "Announcements from the Principal Office for the whole school, students and your grade. Read-only.",
  },
  "/student/ai": {
    eyebrow: "Student AI",
    title: "Student AI Study Copilot",
    description: "Ask about any concept, get questions explained and study along your curriculum.",
  },
  "/student/account": {
    eyebrow: "My Profile",
    title: "My Profile",
    description: "Your name, sign-in email and password.",
  },
};

/** The signed-in student's roster record, and their class roster. Filled by loadStudentPortal(). */
export let STUDENT_SECTION = "";
export const classRoster: Student[] = [];
export const studentRecord: Student = { id: "", name: "", gender: "Male", section: "", rollNo: 0, regId: "", guardian: "", guardianRelation: "Father", phone: "", email: "", dob: "", address: "", enrolled: "", today: "present", termRate: 0, term: { present: 0, absent: 0, leave: 0 }, seed: 0 };

export const student = {
  name: "",
  firstName: "",
  initials: "",
  classLabel: "",
  roll: "",
  session: "",
};

export const studentNotifications: { text: string; tone: "warn" | "danger"; when: string }[] = [];

// ---------- Attendance ----------

/** P = present, A = absent, L = on leave, H = school holiday. */
export type DayStatus = "P" | "A" | "L" | "H";
export type AttendanceDay = { date: string; status: DayStatus; note?: string };

/** This academic year, up to today. */
export const attendanceTerm = { name: "", start: "", asOf: "" };

const DAY_MS = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const utcMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "6 Oct": fixed 3-letter months so labels never vary by locale. */
export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Every marked school day and holiday of the year so far, oldest first. */
export const attendanceLog: AttendanceDay[] = [];

const count = (days: AttendanceDay[], s: DayStatus) => days.filter((d) => d.status === s).length;

/** Year totals; the streak counts present days back from today, skipping holidays. */
export const studentAttendance = { present: 0, absent: 0, leave: 0, streak: 0 };

export type AttendanceGroup = { key: string; label: string; present: number; absent: number; leave: number; holidays: number; days: AttendanceDay[] };

function groupBy(keyOf: (d: AttendanceDay) => string, labelOf: (key: string) => string): AttendanceGroup[] {
  const groups = new Map<string, AttendanceDay[]>();
  for (const d of attendanceLog) groups.set(keyOf(d), [...(groups.get(keyOf(d)) ?? []), d]);
  return [...groups].map(([key, days]) => ({
    key,
    label: labelOf(key),
    present: count(days, "P"),
    absent: count(days, "A"),
    leave: count(days, "L"),
    holidays: count(days, "H"),
    days,
  }));
}

/** Month groups keyed "YYYY-MM". */
export const attendanceByMonth: AttendanceGroup[] = [];

// ---------- Assessments (view-only reminders) ----------

export type AssessmentKind = "Quiz" | "Test" | "Homework";

/** One piece of set work. Teachers may push `due` back by up to a week; `extendedFrom` keeps the original date. */
export type Assessment = {
  id: string;
  title: string;
  subject: string;
  kind: AssessmentKind;
  teacher: string;
  assigned: string;
  due: string;
  extendedFrom?: string;
  details: string;
};

/** Today, shared by attendance and assessments. */
export const schoolToday = AS_OF;

export const studentAssessments: Assessment[] = [];

export type AssessmentRow = { id: string; teacher: string; class: string; section: string; subject: string; kind: AssessmentKind; title: string; details: string; assigned: string; due: string; extended_from: string | null };
export const ASSESSMENT_COLUMNS = "id, teacher, class, section, subject, kind, title, details, assigned, due, extended_from";

/** A stored assessment as the boards show it ("Mr. Ali Raza" style teacher names are stored names). */
export const toAssessment = (r: AssessmentRow): Assessment => ({
  id: r.id,
  title: r.title,
  subject: r.subject,
  kind: r.kind,
  teacher: teachers.find((t) => t.id === r.teacher)?.name ?? "",
  assigned: r.assigned,
  due: r.due,
  ...(r.extended_from && { extendedFrom: r.extended_from }),
  details: r.details,
});

export type PendingState = "Closes today" | "Open";

/** Work still open today, used by the Overview counters. */
export const pendingWork: (Assessment & { state: PendingState })[] = [];

/** Fills everything above for the signed-in student. */
export async function loadStudentPortal() {
  const me = students.find((x) => x.id === session.personId);
  if (!me) return;
  Object.assign(studentRecord, me);
  STUDENT_SECTION = me.section;
  classRoster.splice(0, classRoster.length, ...rosterOf(me.section));
  const [g, sec] = me.section.split("-");
  Object.assign(student, {
    name: me.name,
    firstName: me.name.split(" ")[0],
    initials: me.name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join(""),
    classLabel: `Grade ${g} - Section ${sec ?? ""}`,
    roll: `Roll ${String(me.rollNo).padStart(2, "0")}`,
    session: `Session ${TERM_LABEL.replace("Academic year ", "")}`,
  });

  // Attendance: marked days plus holidays, this academic year.
  Object.assign(attendanceTerm, { name: TERM_LABEL, start: TERM_START, asOf: AS_OF });
  const logs = new Map(attendanceLogs(me, TERM_START).map((l) => [l.date, l]));
  const days: AttendanceDay[] = [];
  for (let t = utcMs(TERM_START); t <= utcMs(AS_OF); t += DAY_MS) {
    const date = isoDay(t);
    const hol = session.holidays.find((h) => h.start_date <= date && date <= h.end_date);
    const log = logs.get(date);
    if (log) days.push({ date, status: log.status === "present" ? "P" : log.status === "absent" ? "A" : "L", ...(log.remark && { note: log.remark }) });
    else if (hol && (session.school?.school_days ?? []).includes(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(t).getUTCDay()])) days.push({ date, status: "H", note: hol.name });
  }
  attendanceLog.splice(0, attendanceLog.length, ...days);
  let streak = 0;
  for (const d of [...attendanceLog].reverse()) {
    if (d.status === "H") continue;
    if (d.status !== "P") break;
    streak++;
  }
  Object.assign(studentAttendance, { present: count(attendanceLog, "P"), absent: count(attendanceLog, "A"), leave: count(attendanceLog, "L"), streak });
  attendanceByMonth.splice(
    0,
    attendanceByMonth.length,
    ...groupBy(
      (d) => d.date.slice(0, 7),
      (key) => new Date(utcMs(`${key}-01`)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
    ),
  );

  // Assessments for the student's class and section.
  const { data } = await supabase.from("assessments").select(ASSESSMENT_COLUMNS).order("due", { ascending: false });
  studentAssessments.splice(0, studentAssessments.length, ...((data ?? []) as AssessmentRow[]).map(toAssessment));
  pendingWork.splice(
    0,
    pendingWork.length,
    ...studentAssessments.filter((a) => a.due >= schoolToday).map((a) => ({ ...a, state: (a.due === schoolToday ? "Closes today" : "Open") as PendingState })),
  );

  // Bell: work closing today (recent progress reports are added by the loader).
  studentNotifications.splice(
    0,
    studentNotifications.length,
    ...pendingWork.filter((w) => w.state === "Closes today").map((w) => ({ text: `${w.title} closes today`, tone: "warn" as const, when: "Today" })),
  );
}



export const latestResult = {
  title: "Physics Unit Test 2",
  subject: "Physics",
  score: 42,
  total: 50,
  classAverage: 71,
  gradedOn: "18 Oct",
};

export type Period = { start: string; end: string; subject: string; teacher: string; room: string; isBreak?: boolean };

/** Today's timetable. Times are 24h "HH:MM" so the current period can be found from the clock. */
export const todaySchedule: Period[] = [
  { start: "08:00", end: "08:45", subject: "Mathematics", teacher: "Mr. Ali Raza", room: "Room 10A" },
  { start: "08:45", end: "09:30", subject: "Physics", teacher: "Ms. Sana Iqbal", room: "Physics Lab" },
  { start: "09:30", end: "10:15", subject: "English", teacher: "Mrs. Hina Shah", room: "Room 10A" },
  { start: "10:15", end: "10:35", subject: "Break", teacher: "", room: "", isBreak: true },
  { start: "10:35", end: "11:20", subject: "Chemistry", teacher: "Mr. Bilal Ahmed", room: "Chemistry Lab" },
  { start: "11:20", end: "12:05", subject: "Biology", teacher: "Dr. Farah Naz", room: "Biology Lab" },
  { start: "12:05", end: "12:50", subject: "Urdu", teacher: "Mr. Kamran Raza", room: "Room 10A" },
  { start: "12:50", end: "13:30", subject: "Computer Science", teacher: "Ms. Ayesha Malik", room: "Computer Lab" },
];

// ---------- Page blueprints: the planned sections of each page ----------

/** One planned section on a page. `span` is its width on the 12-column desktop grid. */
export type BlueprintSection = { title: string; note: string; icon: string; span: 4 | 6 | 8 | 12; tall?: boolean };

const i = {
  alert: "M12 4l9 16H3z M12 10v4 M12 17v.5",
  ring: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 3a9 9 0 0 1 9 9",
  quiz: "M9 4h6 M8 4H6v17h12V4h-2 M9 10h6 M9 14h6 M9 18h3",
  calendar: "M8 3v3 M16 3v3 M4 7h16v13H4z M4 11h16",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2",
  pie: "M12 3v9h9 M12 3a9 9 0 1 0 9 9",
  timer: "M12 8a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M12 11v4 M10 3h4 M12 3v2",
  upload: "M12 20V9 M7 14l5-5 5 5 M5 4h14",
  chart: "M4 19V5 M4 19h16 M8 15l3-4 3 2 5-6",
  vault: "M4 4h16v16H4z M12 12a2 2 0 1 0 0-.01 M12 8v2 M12 14v2",
  ledger: "M5 4h14v16H5z M9 8h6 M9 12h6 M9 16h3",
  chat: "M4 5h16v11H9l-5 4z",
  download: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  book: "M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 1-2-2z M11 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7",
  slides: "M3 4h18v12H3z M12 16v4 M8 20h8",
  megaphone: "M3 11l15-6v14L3 13z M7 13v5h3v-4",
  users: "M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8z M2 21c0-3.9 3.1-7 7-7s7 3.1 7 7",
  filter: "M4 5h16l-6 8v6l-4-2v-4z",
  spark: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5 18 18 M6 18l2.5-2.5 M15.5 8.5 18 6",
  bulb: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z",
  history: "M4 12a8 8 0 1 0 2.3-5.7 M4 4v4h4 M12 8v4l3 2",
};

export const studentBlueprints: Record<string, BlueprintSection[]> = {
  "/student": [
    { title: "Urgent notice banner", note: "Pinned alerts from the Principal and class teacher", icon: i.alert, span: 12 },
    { title: "Attendance ring", note: "Term attendance percentage at a glance", icon: i.ring, span: 4 },
    { title: "Pending quizzes", note: "Counter of open tests and homework due", icon: i.quiz, span: 4 },
    { title: "Latest result", note: "Most recent graded assessment", icon: i.chart, span: 4 },
    { title: "Daily schedule", note: "Today's periods, subjects and teachers", icon: i.clock, span: 8, tall: true },
    { title: "Due soon", note: "Upcoming deadlines this week", icon: i.calendar, span: 4, tall: true },
  ],
  "/student/attendance": [
    { title: "Term percentage dial", note: "Attendance for the current term", icon: i.ring, span: 4 },
    { title: "Present / Absent / Leave", note: "Day counts this term", icon: i.pie, span: 8 },
    { title: "Monthly calendar log", note: "Color-coded days: P, A, L", icon: i.calendar, span: 8, tall: true },
    { title: "Absence breakdown", note: "Absences by month and reason", icon: i.chart, span: 4, tall: true },
  ],
  "/student/assessments": [
    { title: "Filters & tabs", note: "Active, Due, Submitted, Graded", icon: i.filter, span: 12 },
    { title: "Active tests & quizzes", note: "AI-generated and teacher tests open now", icon: i.quiz, span: 8, tall: true },
    { title: "Homework tasks", note: "Assignments with deadlines", icon: i.calendar, span: 4, tall: true },
    { title: "Timed quiz runner", note: "Full-screen test with countdown timer", icon: i.timer, span: 6 },
    { title: "Submission portal", note: "Upload files and answers for tasks", icon: i.upload, span: 6 },
    { title: "Score breakdown", note: "Per-question and per-topic results", icon: i.chart, span: 12 },
  ],
  "/student/reports": [
    { title: "Term-wise report vault", note: "Published report cards by term", icon: i.vault, span: 4, tall: true },
    { title: "GPA & grades ledger", note: "Subject grades across terms", icon: i.ledger, span: 8, tall: true },
    { title: "Teacher remarks", note: "Qualitative comments from teachers", icon: i.chat, span: 8 },
    { title: "PDF download", note: "Download the official report card", icon: i.download, span: 4 },
  ],
  "/student/resources": [
    { title: "Search & filters", note: "Find by subject, type or title", icon: i.filter, span: 12 },
    { title: "Subject folders", note: "One folder per subject", icon: i.folder, span: 12 },
    { title: "Textbooks", note: "Official course books (read-only)", icon: i.book, span: 4 },
    { title: "Helping materials", note: "Notes, worksheets and guides", icon: i.ledger, span: 4 },
    { title: "Lecture slides", note: "Slides uploaded by teachers", icon: i.slides, span: 4 },
  ],
  "/student/notices": [
    { title: "Source filters", note: "All, Principal, Class teacher", icon: i.filter, span: 12 },
    { title: "School-wide alerts", note: "Announcements from the Principal", icon: i.megaphone, span: 6, tall: true },
    { title: "Class circulars", note: "Notices from your teachers", icon: i.users, span: 6, tall: true },
  ],
  "/student/ai": [
    { title: "Conversation history", note: "Past study sessions", icon: i.history, span: 4, tall: true },
    { title: "Chat workspace", note: "Concept tutoring and question explanations", icon: i.chat, span: 8, tall: true },
    { title: "Suggested prompts", note: "Curriculum-aligned study starters", icon: i.bulb, span: 6 },
    { title: "Explain my mistakes", note: "Walk through wrong answers from quizzes", icon: i.spark, span: 6 },
  ],
};
