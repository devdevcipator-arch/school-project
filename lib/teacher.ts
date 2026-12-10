// Teacher portal: navigation, titles, and the signed-in teacher's identity and overview (loaded from Supabase).

import type { Tone } from "@/components/dashboard/ui";
import { mySections, rosterOf } from "./classAttendance";
import { me } from "./myAttendance";
import { todayIso } from "./session";
import { attendanceLogs, TERM_START } from "./students";
import { supabase } from "./supabase";
import { isWorkday } from "./teachers";

export const teacherNav = [
  { href: "/teacher", label: "Overview", icon: "M4 4h7v7H4z M13 4h7v4h-7z M13 10h7v10h-7z M4 13h7v7H4z" },
  { href: "/teacher/my-attendance", label: "My Attendance", icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2" },
  { href: "/teacher/leave", label: "Leave", icon: "M8 3v3 M16 3v3 M4 7h16v13H4z M9 14l2 2 4-4" },
  { href: "/teacher/class-attendance", label: "Class Attendance", icon: "M8 3v3 M16 3v3 M4 7h16v13H4z M8 14l2.5 2.5L16 11" },
  { href: "/teacher/class-fees", label: "Class Fees", icon: "M3 7h18v12H3z M3 11h18 M7 15h3 M16 4H6" },
  { href: "/teacher/talents", label: "Talents", icon: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" },
  { href: "/teacher/assessments", label: "Assessments", icon: "M9 4h6 M8 4H6v17h12V4h-2 M9 10h6 M9 14h6 M9 18h3" },
  { href: "/teacher/reports", label: "Reports", icon: "M4 19V5 M4 19h16 M8 15l3-4 3 2 5-6" },
  { href: "/teacher/resources", label: "Resources", icon: "M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 1-2-2z M11 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7 M14 8h3 M14 12h3" },
  { href: "/teacher/ai", label: "AI Assistant", icon: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5 18 18 M6 18l2.5-2.5 M15.5 8.5 18 6" },
];

/** Title block shown in the portal top bar, opposite the profile card. */
export const teacherTitles: Record<string, { eyebrow: string; title: string; description: string }> = {
  "/teacher": {
    eyebrow: "Overview",
    title: "Teacher Overview",
    description: "Your daily command center for attendance, progress and assessments.",
  },
  "/teacher/my-attendance": {
    eyebrow: "My Attendance",
    title: "My Attendance Record",
    description: "Your check-ins and late arrivals.",
  },
  "/teacher/leave": {
    eyebrow: "Leave",
    title: "Leave Requests",
    description: "Apply for leave and see whether the principal approved or declined each request.",
  },
  "/teacher/class-attendance": {
    eyebrow: "Class Attendance",
    title: "Class Attendance",
    description: "Take daily roll call. All students are marked Present by default, toggle only Absent or Leave.",
  },
  "/teacher/class-fees": {
    eyebrow: "Class Fees",
    title: "Class Fee Register",
    description: "Mark each month which students have paid their fee and which have not. Submit to update the principal's fee records.",
  },
  "/teacher/talents": {
    eyebrow: "Talents",
    title: "Talent & Co-Curricular Directory",
    description: "Spot, endorse and shortlist talented students in your classes.",
  },
  "/teacher/assessments": {
    eyebrow: "Assessments",
    title: "Assessments & Tasks Hub",
    description: "Create AI-powered tests, assign homework/tasks, monitor student submissions, and record marks.",
  },
  "/teacher/reports": {
    eyebrow: "Reports",
    title: "Student Progress Reports",
    description: "Pick a student, set the time frame and describe their performance. Every report you write is listed here.",
  },
  "/teacher/resources": {
    eyebrow: "Resources",
    title: "Resource Hub & Helping Books",
    description: "Universal academic vault. Browse, organize, and retrieve curriculum guides, textbooks, and class materials.",
  },
  "/teacher/account": {
    eyebrow: "My Profile",
    title: "My Profile",
    description: "Your sign-in email, password and the classes the principal assigned you.",
  },
  "/teacher/ai": {
    eyebrow: "AI Assistant",
    title: "Teacher AI Teaching Copilot",
    description: "Your classroom intelligence partner for class queries, AI quizzes, report remarks and curriculum answers.",
  },
};

/** The signed-in teacher; filled by loadTeacherIdentity() before the portal renders. */
export const teacher = {
  name: "",
  firstName: "",
  initials: "",
  role: "Class Teacher",
  session: "",
};

/** Fills `teacher` from the signed-in teacher's own record. */
export function loadTeacherIdentity(me: { name: string; classTeacher: string | null }, sessionLabel: string) {
  Object.assign(teacher, {
    name: me.name,
    firstName: me.name.split(" ")[0],
    initials: me.name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join(""),
    role: me.classTeacher ? "Class Teacher" : "Subject Teacher",
    session: `Session ${sessionLabel}`,
  });
}

/** Today for the signed-in teacher. Classes remaining needs a timetable, which the platform does not store. */
export const teacherToday = {
  checkIn: "",
  classesRemaining: 0,
  classesTotal: 0,
};

export const teacherNotifications: { text: string; tone: "warn" | "danger"; when: string }[] = [];

// ---------- Overview: the teacher's own class ----------

export type ClassOverview = {
  id: string;
  label: string;
  curriculum: number; // % of syllabus covered
  performanceIndex: number; // 0-100
  attendance: { present: number; absent: number; leave: number; updatedAt: string };
  absentees: { name: string; roll: string; note: string; tone: Tone }[];
  resources: { books: number; guides: number; materials: number };
};

export const classOverviews: ClassOverview[] = [];

const ampm = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return `${String(((h + 11) % 12) + 1).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Today's register, absentees and class resources for the teacher's class (class-teacher section first). */
export async function loadClassOverview() {
  const section = mySections[0];
  classOverviews.splice(0, classOverviews.length);
  teacherToday.checkIn = me.checkIn.time ? ampm(me.checkIn.time) : "";
  if (!section) return;
  const roster = rosterOf(section.section);
  const today = todayIso();
  let present = 0,
    absent = 0,
    leave = 0,
    at = "";
  const absentees: ClassOverview["absentees"] = [];
  for (const s of roster) {
    const logs = attendanceLogs(s, TERM_START, today);
    const log = logs.find((l) => l.date === today);
    if (!log) continue;
    if (log.at && log.at > at) at = log.at;
    if (log.status === "present") present++;
    else if (log.status === "leave") {
      leave++;
      absentees.push({ name: s.name, roll: `Roll ${String(s.rollNo).padStart(2, "0")}`, note: log.remark ? `On leave (${log.remark})` : "On leave", tone: "neutral" });
    } else {
      absent++;
      let run = 0;
      for (const l of [...logs].sort((x, y) => y.date.localeCompare(x.date))) {
        if (l.status !== "absent") break;
        run++;
      }
      absentees.push({ name: s.name, roll: `Roll ${String(s.rollNo).padStart(2, "0")}`, note: run > 1 ? `${run} days in a row` : log.remark || "No reason given", tone: run > 1 ? "danger" : "warn" });
    }
  }
  const { data } = await supabase.from("resources").select("category").eq("grade", parseInt(section.section));
  const cats = (data ?? []) as { category: string }[];
  classOverviews.push({
    id: section.section,
    label: section.label,
    curriculum: 0,
    performanceIndex: 0,
    attendance: { present, absent, leave, updatedAt: at ? ampm(at) : "not yet" },
    absentees,
    resources: {
      books: cats.filter((c) => c.category === "textbook").length,
      guides: cats.filter((c) => c.category === "helping").length,
      materials: cats.filter((c) => c.category !== "textbook" && c.category !== "helping").length,
    },
  });

  // Bell: today's register still open, and students absent several days running.
  teacherNotifications.splice(0, teacherNotifications.length);
  if (isWorkday(today) && present + absent + leave === 0) teacherNotifications.push({ text: `${section.label} attendance for today is not marked yet`, tone: "warn", when: "Today" });
  for (const x of absentees) if (x.tone === "danger") teacherNotifications.push({ text: `${x.name} (${section.label}) has been absent ${x.note}`, tone: "danger", when: "Today" });
}
