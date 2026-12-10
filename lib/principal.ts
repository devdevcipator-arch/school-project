// Principal portal: navigation, page titles and the Overview figures (computed from Supabase data).

import { readNotices } from "@/components/announcements/store";
import { formatDate, plainText } from "./announcements";
import { accounts, CURRENT_PERIOD, monthLabel, recordFor, unpaidMonths } from "./fees";
import { session } from "./session";
import { AS_OF, attendanceLogs, gradeNum, students } from "./students";
import { clock, teachers } from "./teachers";

export const principalNav = [
  { href: "/principal", label: "Overview", icon: "M4 4h7v7H4z M13 4h7v4h-7z M13 10h7v10h-7z M4 13h7v7H4z" },
  { href: "/principal/announcements", label: "Announcements", icon: "M3 11l15-6v14L3 13z M7 13v5h3v-4" },
  { href: "/principal/teachers", label: "Teachers", icon: "M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8z M2 21c0-3.9 3.1-7 7-7s7 3.1 7 7 M19 8v6 M16 11h6" },
  { href: "/principal/leave", label: "Leave Requests", icon: "M8 3v3 M16 3v3 M4 7h16v13H4z M9 14l2 2 4-4" },
  { href: "/principal/students", label: "Students", icon: "M2 9l9-5 9 5-9 5z M6 11.5V16c0 1.5 2.2 3 5 3 M19 14v6 M16 17h6" },
  { href: "/principal/talents", label: "Talents", icon: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" },
  { href: "/principal/fees", label: "Student Fees", icon: "M3 6h18v12H3z M3 10h18 M7 15h3" },
  { href: "/principal/profile", label: "School Profile", icon: "M4 21V8l8-5 8 5v13z M9 21v-6h6v6 M12 8.5a1.5 1.5 0 1 0 0 .01" },
  { href: "/principal/ai", label: "AI Assistant", icon: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5 18 18 M6 18l2.5-2.5 M15.5 8.5 18 6" },
];

/** Title block shown in the portal top bar, opposite the profile card. Unlisted routes fall back to the nav label. */
export const principalTitles: Record<string, { eyebrow: string; title: string; description: string }> = {
  "/principal": {
    eyebrow: "Overview",
    title: "Principal Overview",
    description: "Here is what is happening across your school today.",
  },
  "/principal/announcements": {
    eyebrow: "Announcements",
    title: "Institutional Announcements & Circulars",
    description: "Create, manage, and dispatch broadcasts across the whole school, staff, students, and classes.",
  },
  "/principal/teachers": {
    eyebrow: "Faculty",
    title: "Faculty & Teachers Management",
    description: "Onboard new teachers, assign academic classes, and manage faculty records.",
  },
  "/principal/leave": {
    eyebrow: "Leave Requests",
    title: "Teacher Leave Requests",
    description: "Read when and why teachers need leave and approve or decline each request.",
  },
  "/principal/students": {
    eyebrow: "Students",
    title: "Student Management & Class Directory",
    description: "Inspect student profiles, monitor class rosters, and review student attendance trends.",
  },
  "/principal/fees": {
    eyebrow: "Student Fees",
    title: "Student Fee Management & Defaulter Tracking",
    description: "Track collections, monitor overdue installments, and follow up with defaulters across every class.",
  },
  "/principal/ai": {
    eyebrow: "AI Assistant",
    title: "Principal AI Executive Copilot",
    description: "Your institutional intelligence partner for live school queries, curriculum analysis, and automated admin workflows.",
  },
  "/principal/profile": {
    eyebrow: "School Profile",
    title: "School Profile & Settings",
    description: "Edit the details you set during onboarding: school, calendar, timings, classes, subjects, fees and policies.",
  },
  "/principal/account": {
    eyebrow: "My Profile",
    title: "My Profile",
    description: "Your name, sign-in email and password.",
  },
  "/principal/talents": {
    eyebrow: "Talents",
    title: "Talent & Co-Curricular Directory",
    description: "Discover, filter, and track talented students across athletics, arts, and competitive skills.",
  },
};

/** The signed-in principal and their school; filled by computePrincipal(). */
export const principal = { name: "", initials: "", email: "", school: "" };

export const kpis = {
  teachers: { total: 0, onDuty: 0, trend: 0 },
  students: { total: 0, boys: 0, girls: 0, grades: 0, trend: 0 },
  attendance: { percent: 0, present: 0, total: 0, trend: 0 },
  fees: { total: 0, paid: 0, pending: 0, overdue: 0, trend: 0 },
};

export const teacherCheckins = {
  present: 0,
  late: 0,
  absent: 0,
  total: 0,
  feed: [] as { name: string; subject: string; time: string; status: "On time" | "Late" }[],
};

/** Today's attendance per grade, for grades whose register is in. */
export const classAttendance: { grade: string; percent: number }[] = [];

/** Classes under this % are flagged (school policy). */
export let LOW_ATTENDANCE = 80;

// Unpaid students grouped by how many months of fees are past due (same rule as the Fees page).
const lateBuckets = [
  { bucket: "1 month", match: (m: number) => m === 1, tone: "warn" as const },
  { bucket: "2 months", match: (m: number) => m === 2, tone: "serious" as const },
  { bucket: "3 months", match: (m: number) => m >= 3, tone: "danger" as const },
];
let overdueCount = 0;
let severeCount = 0;

// Fee status is tracked by student count only (paid vs not paid), never by amount.
export const feeOverview = {
  monthTotal: 0,
  monthPaid: 0,
  aging: [] as { bucket: string; count: number; tone: "warn" | "serious" | "danger" }[],
  topPending: [] as { grade: string; unpaid: number; total: number }[],
};

export type Audience = "Teachers Only" | "Students Only" | "School-Wide";

/** Latest notices for the Overview; filled from the Announcements data. */
export const announcements: { title: string; text: string; audience: Audience; when: string }[] = [];

export const notifications: { text: string; tone: "danger" | "warn"; when: string }[] = [];

/** Works out every Overview figure from the loaded roster, attendance and fee ledger. */
export function computePrincipal() {
  const sc = session.school;
  const name = sc?.principal_name ?? "";
  Object.assign(principal, {
    name,
    initials: name.split(/\s+/).filter((w) => !/^(dr|mr|mrs|ms|prof)\.?$/i.test(w)).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join(""),
    email: session.email,
    school: sc?.name ?? "",
  });
  LOW_ATTENDANCE = sc?.class_attendance_below ?? 80;

  const staff = teachers.filter((t) => !t.pending && t.status === "active");
  const inToday = staff.filter((t) => t.checkIn.state === "present" || t.checkIn.state === "late");
  kpis.teachers = { total: staff.length, onDuty: inToday.length, trend: 0 };
  kpis.students = {
    total: students.length,
    boys: students.filter((s) => s.gender === "Male").length,
    girls: students.filter((s) => s.gender === "Female").length,
    grades: Math.max(0, ...session.classes.map((c) => c.grade)),
    trend: 0,
  };
  const today = students.map((s) => attendanceLogs(s, AS_OF, AS_OF)[0]).filter(Boolean);
  const presentToday = today.filter((l) => l.status === "present").length;
  kpis.attendance = { percent: students.length ? Math.round((presentToday / students.length) * 1000) / 10 : 0, present: presentToday, total: students.length, trend: 0 };

  teacherCheckins.present = inToday.filter((t) => t.checkIn.state === "present").length;
  teacherCheckins.late = inToday.filter((t) => t.checkIn.state === "late").length;
  teacherCheckins.absent = staff.filter((t) => t.checkIn.state === "absent").length;
  teacherCheckins.total = staff.length;
  teacherCheckins.feed = [...inToday]
    .sort((x, y) => (y.checkIn.time ?? "").localeCompare(x.checkIn.time ?? ""))
    .slice(0, 5)
    .map((t) => ({ name: t.name, subject: t.subjects.join(", "), time: clock(t.checkIn.time!), status: t.checkIn.state === "late" ? "Late" : "On time" }));

  classAttendance.splice(0, classAttendance.length);
  for (const c of session.classes) {
    const logs = students.filter((s) => gradeNum(s.section) === c.grade).map((s) => attendanceLogs(s, AS_OF, AS_OF)[0]).filter(Boolean);
    if (logs.length) classAttendance.push({ grade: `Grade ${c.grade}`, percent: Math.round((logs.filter((l) => l.status === "present").length / logs.length) * 100) });
  }

  const period = { key: CURRENT_PERIOD, label: monthLabel(CURRENT_PERIOD), months: [CURRENT_PERIOD] };
  const recs = accounts.map((a) => recordFor(a, period));
  const lateMonths = accounts.map((a) => unpaidMonths(a));
  overdueCount = lateMonths.filter((m) => m >= 1).length;
  severeCount = lateMonths.filter((m) => m >= 3).length;
  const paid = recs.filter((r) => r.status === "paid").length;
  const overdue = recs.filter((r) => r.overdueDays > 0).length;
  kpis.fees = { total: recs.length, paid, pending: recs.length - paid - overdue, overdue, trend: 0 };
  feeOverview.monthTotal = recs.length;
  feeOverview.monthPaid = paid;
  feeOverview.aging = lateBuckets.map(({ bucket, match, tone }) => ({ bucket, count: lateMonths.filter(match).length, tone }));
  feeOverview.topPending = session.classes
    .map((c) => {
      const mine = recs.filter((r) => gradeNum(r.account.student.section) === c.grade);
      return { grade: `Grade ${c.grade}`, unpaid: mine.filter((r) => r.status !== "paid").length, total: mine.length };
    })
    .filter((g) => g.unpaid > 0)
    .sort((x, y) => y.unpaid - x.unpaid)
    .slice(0, 4);

  const audienceOf = (a: string): Audience => (a === "staff" ? "Teachers Only" : a === "school" ? "School-Wide" : "Students Only");
  announcements.splice(
    0,
    announcements.length,
    ...readNotices()
      .filter((n) => n.status === "published" || (n.status === "scheduled" && Date.parse(n.date) <= Date.now()))
      .sort((x, y) => y.date.localeCompare(x.date))
      .slice(0, 4)
      .map((n) => ({ title: n.title, text: plainText(n.body), audience: audienceOf(n.audience), when: formatDate(n.date) })),
  );

  notifications.splice(0, notifications.length);
  if (severeCount) notifications.push({ text: `${severeCount} students are 3 or more months overdue on fees`, tone: "danger", when: "Today" });
  for (const c of classAttendance.filter((x) => x.percent < LOW_ATTENDANCE)) notifications.push({ text: `${c.grade} attendance fell below ${LOW_ATTENDANCE}% today`, tone: "warn", when: "Today" });
  if (teacherCheckins.late) notifications.push({ text: `${teacherCheckins.late} teacher${teacherCheckins.late > 1 ? "s" : ""} checked in late this morning`, tone: "warn", when: "Today" });
}

export const aiSuggestions = ["Who delayed fees this month?", "Show attendance summary for Grade 10", "Register a new teacher"];

// Canned answers for the front-end preview of the AI copilot.
export const aiMockAnswers: Record<string, string> = {
  "Who delayed fees this month?":
    `124 of 642 students have not paid this month. ${overdueCount} are overdue, and ${severeCount} of them are 3 or more months late. Grade 9 has the most unpaid students (9 of 66).`,
  "Show attendance summary for Grade 10":
    "Grade 10 attendance today is 91% (58 of 64 present). This week's average is 92.4%, slightly above the school average.",
  "Register a new teacher":
    "Sure. Tell me the teacher's full name, email, and subject, and I will create the account after your confirmation.",
};
