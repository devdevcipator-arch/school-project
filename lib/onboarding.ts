// School onboarding: the one-time setup a principal completes before the portals go live.
// Collects exactly the school-level settings the platform reads today, nothing more:
// school identity, calendar, timings, classes, subjects, fee rules (status only, no amounts)
// and attendance / grading thresholds. Teachers and students are added later from their own boards.
// Defaults are the starting values of a new school; each step is saved to Supabase.

import { supabase } from "./supabase";
import { refreshPrincipalAccount } from "./principalAccount";
import { teachers } from "./teachers";

/* ---------------- Supabase: public.users (one row per auth user, same id, created on Sign Up) ---------------- */

/** Step 1 values already stored for the signed-in principal, or null if none. */
export async function loadSchoolStep(): Promise<Onboarding["school"] | null> {
  const { data, error } = await supabase.from("users").select("name, principal_name").maybeSingle();
  if (error || !data) return null;
  return { name: data.name ?? "", principal: data.principal_name ?? "" };
}

/** Saves step 1 (School) into the signed-in user's row. Returns an error message, or null on success. */
export async function saveSchoolStep(s: Onboarding["school"]): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const { data, error } = await supabase
    .from("users")
    .update({ name: s.name.trim(), principal_name: s.principal.trim() })
    .eq("id", auth.user.id)
    .select("id");
  if (error) return "Could not save your school details. Please try again.";
  if (!data?.length) return "No school is linked to this account yet. Please contact support.";
  refreshPrincipalAccount();
  return null;
}

/** Step 2 values stored for the signed-in principal (option sets + holidays table), or null if none. */
export async function loadCalendarStep(): Promise<Onboarding["calendar"] | null> {
  const { data, error } = await supabase.from("users").select("id, year_start_month, exam_terms, school_days").maybeSingle();
  if (error || !data) return null;
  const { data: hols } = await supabase.from("holidays").select("id, name, start_date, end_date").eq("user", data.id).order("start_date");
  return {
    yearStartMonth: monthNames.indexOf(data.year_start_month) + 1 || 4,
    examTerms: data.exam_terms?.length ? data.exam_terms : [""],
    schoolDays: weekdays.filter((w) => (data.school_days ?? []).includes(w.short)).map((w) => w.n),
    holidays: (hols ?? []).map((h) => ({ id: h.id, name: h.name, from: h.start_date, to: h.end_date })),
  };
}

/**
 * Saves step 2 (Calendar) in one transaction (public.save_calendar):
 * year_start_month (month option set), exam_terms (exam_terms option set, new names created first),
 * school_days (school_day option set) and the user's rows in the holidays table.
 * Returns an error message, or null on success.
 */
export async function saveCalendarStep(c: Onboarding["calendar"]): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const { error } = await supabase.rpc("save_calendar", {
    p_year_start_month: monthNames[c.yearStartMonth - 1],
    p_exam_terms: c.examTerms.map((t) => t.trim()).filter(Boolean),
    p_school_days: weekdays.filter((w) => c.schoolDays.includes(w.n)).map((w) => w.short),
    p_holidays: c.holidays.map((h) => ({ name: h.name.trim(), start_date: h.from, end_date: h.to })),
  });
  if (error?.code === "P0002") return "No school is linked to this account yet. Please contact support.";
  if (error) return "Could not save your calendar. Please try again.";
  return null;
}

/** Step 3 values stored for the signed-in principal (school hours + periods table), or null if none saved yet. */
export async function loadTimingsStep(): Promise<Onboarding["timings"] | null> {
  const { data, error } = await supabase.from("users").select("id, start_time, end_time, periods").maybeSingle();
  if (error || !data || !data.periods?.length) return null;
  const { data: rows } = await supabase.from("periods").select("id, title, start_time, end_time").eq("user", data.id).order("start_time");
  const hm = (t: string) => t.slice(0, 5);
  return {
    start: hm(data.start_time),
    end: hm(data.end_time),
    periods: (rows ?? []).map((p) => ({ id: p.id, label: p.title, start: hm(p.start_time), end: hm(p.end_time), isBreak: /break/i.test(p.title) })),
  };
}

/**
 * Saves step 3 (Timings) in one transaction (public.save_timings):
 * users.start_time, users.end_time, the user's rows in the periods table,
 * and users.periods (the list of those period rows).
 * Returns an error message, or null on success.
 */
export async function saveTimingsStep(t: Onboarding["timings"]): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const { error } = await supabase.rpc("save_timings", {
    p_start_time: t.start,
    p_end_time: t.end,
    p_periods: t.periods.map((p) => ({ title: p.label.trim(), start_time: p.start, end_time: p.end })),
  });
  if (error?.code === "P0002") return "No school is linked to this account yet. Please contact support.";
  if (error) return "Could not save your timings. Please try again.";
  return null;
}

/** Step 4 values stored for the signed-in principal (classes table, one row per grade), or null if none saved yet. */
export async function loadClassesStep(): Promise<Onboarding["grades"] | null> {
  const { data, error } = await supabase.from("users").select("grades").maybeSingle();
  if (error || !data?.grades?.length) return null;
  const { data: rows } = await supabase.from("classes").select("grade, sections").in("id", data.grades);
  if (!rows?.length) return null;
  return Array.from({ length: 10 }, (_, i) => {
    const sections: string[] = rows.find((r) => r.grade === i + 1)?.sections ?? [];
    return { grade: i + 1, on: sections.length > 0, sections: Math.max(1, sections.length) };
  });
}

/**
 * Saves step 4 (Classes) in one call (public.save_classes): one classes row per grade (1 to 10) with
 * its sections, e.g. ["1-A", "1-B"] (empty = not offered; subjects already on a row are kept),
 * and users.grades as the list of those rows. Returns an error message, or null on success.
 */
export async function saveClassesStep(grades: Onboarding["grades"]): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const p_grades = Object.fromEntries(grades.map((g) => [String(g.grade), g.on ? sectionLetters(g.sections).map((l) => `${g.grade}-${l}`) : []]));
  const { error } = await supabase.rpc("save_classes", { p_grades });
  if (error?.code === "P0002") return "No school is linked to this account yet. Please contact support.";
  if (error) return "Could not save your classes. Please try again.";
  return null;
}

/** Step 5 subjects rebuilt from the classes table (classes.subjects per grade), or null if none saved yet. */
export async function loadSubjectsStep(): Promise<Onboarding["subjects"] | null> {
  const { data, error } = await supabase.from("users").select("grades").maybeSingle();
  if (error || !data?.grades?.length) return null;
  const { data: rows } = await supabase.from("classes").select("grade, subjects").in("id", data.grades).order("grade");
  const names = [...new Set((rows ?? []).flatMap((r) => (r.subjects ?? []) as string[]))];
  if (!names.length) return null;
  return names.map((name) => ({
    id: uid("sub"),
    name,
    skip: (rows ?? []).filter((r) => !(r.subjects ?? []).includes(name)).map((r) => r.grade as number),
  }));
}

/**
 * Saves step 5 (Subjects) in one call (public.save_subjects): each grade's row in the classes table
 * gets the list of subjects taught in that grade (grades that are turned off get none).
 * Returns an error message, or null on success.
 */
export async function saveSubjectsStep(d: Onboarding): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const p_subjects = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [String(i + 1), d.subjects.filter((s) => subjectGrades(d, s).includes(i + 1)).map((s) => s.name.trim())]),
  );
  const { error } = await supabase.rpc("save_subjects", { p_subjects });
  if (error?.code === "P0002") return "No school is linked to this account yet. Please contact support.";
  if (error) return "Could not save your subjects. Please try again.";
  return null;
}

/**
 * Step 6 values stored for the signed-in principal, or null if none: fee rules
 * (users.fee_due_day, users.defaulter_months) and attendance thresholds
 * (users.student_attendance_below, users.class_attendance_below).
 */
export async function loadPoliciesStep(): Promise<{ fees: Pick<Onboarding["fees"], "dueDay" | "defaulterMonths">; policies: Onboarding["policies"] } | null> {
  const { data, error } = await supabase.from("users").select("fee_due_day, defaulter_months, student_attendance_below, class_attendance_below").maybeSingle();
  if (error || !data) return null;
  return {
    fees: { dueDay: data.fee_due_day, defaulterMonths: data.defaulter_months },
    policies: { studentAttendanceBelow: data.student_attendance_below, classAttendanceBelow: data.class_attendance_below },
  };
}

/** Saves step 6 (Policies: fee rules + attendance thresholds) into the signed-in user's row. Returns an error message, or null on success. */
export async function savePoliciesStep(f: Onboarding["fees"], p: Onboarding["policies"]): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const { data, error } = await supabase
    .from("users")
    .update({
      fee_due_day: f.dueDay,
      defaulter_months: f.defaulterMonths,
      student_attendance_below: p.studentAttendanceBelow,
      class_attendance_below: p.classAttendanceBelow,
    })
    .eq("id", auth.user.id)
    .select("id");
  if (error) return "Could not save your policies. Please try again.";
  if (!data?.length) return "No school is linked to this account yet. Please contact support.";
  return null;
}

export type Holiday ={ id: string; name: string; from: string; to: string };
export type BellPeriod = { id: string; label: string; start: string; end: string; isBreak: boolean };
export type GradeSetup = { grade: number; on: boolean; sections: number };
export type SubjectSetup = { id: string; name: string; skip: number[] };
export type FeePlan = "monthly" | "biannual" | "annual";

export type Onboarding = {
  school: { name: string; principal: string };
  calendar: { yearStartMonth: number; examTerms: string[]; schoolDays: number[]; holidays: Holiday[] };
  timings: { start: string; end: string; periods: BellPeriod[] };
  grades: GradeSetup[];  subjects: SubjectSetup[];
  fees: { plans: FeePlan[]; dueDay: number; defaulterMonths: number };
  policies: { studentAttendanceBelow: number; classAttendanceBelow: number };
};

export const steps = [
  { key: "school", label: "School", hint: "Name and principal" },
  { key: "calendar", label: "Calendar", hint: "Year, terms, holidays" },
  { key: "timings", label: "Timings", hint: "School hours and periods" },
  { key: "classes", label: "Classes", hint: "Grades and sections" },
  { key: "subjects", label: "Subjects", hint: "Subjects and grades" },
  { key: "policies", label: "Policies", hint: "Fee rules and attendance" },
  { key: "review", label: "Review", hint: "Check and finish" },
] as const;
export type StepKey = (typeof steps)[number]["key"];

export const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const weekdays = [
  { n: 1, short: "Mon" },
  { n: 2, short: "Tue" },
  { n: 3, short: "Wed" },
  { n: 4, short: "Thu" },
  { n: 5, short: "Fri" },
  { n: 6, short: "Sat" },
  { n: 0, short: "Sun" },
];
export const feePlans: { key: FeePlan; label: string; hint: string }[] = [
  { key: "monthly", label: "Monthly", hint: "One installment every month" },
  { key: "biannual", label: "Bi-annual", hint: "Installment 1 and 2" },
  { key: "annual", label: "Annual", hint: "One installment for the year" },
];
export const sectionLetters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));

let n = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

/** Sections per grade as the current class-teacher roster has them, e.g. Grade 10 has A, B, C. */
const sectionCount = (g: number) => teachers.filter((t) => t.classTeacher && parseInt(t.classTeacher) === g).length;

/** Every subject starts in every grade; `skip` lists the grades that do not study it. */
const subject = (name: string): SubjectSetup => ({ id: `sub-${name}`, name, skip: [] });

/** Grades (turned on in the Classes step) that study this subject. */
export const subjectGrades = (d: Onboarding, s: SubjectSetup) => d.grades.filter((g) => g.on && !s.skip.includes(g.grade)).map((g) => g.grade);

export const defaults: Onboarding = {
  school: { name: "", principal: "" },
  calendar: {
    yearStartMonth: 4,
    examTerms: ["First Term Exam", "Mid-Term Review", "Final Semester"],
    schoolDays: [1, 2, 3, 4, 5],
    holidays: [
      { id: "h1", name: "Independence Day", from: "2026-08-14", to: "2026-08-14" },
      { id: "h2", name: "Eid Milad-un-Nabi", from: "2026-08-26", to: "2026-08-26" },
      { id: "h3", name: "Winter break", from: "2026-12-22", to: "2026-12-31" },
      { id: "h4", name: "Summer break", from: "2027-06-01", to: "2027-07-31" },
    ],
  },
  timings: {
    start: "08:00",
    end: "14:30",
    periods: [
      { id: "p1", label: "Period 1", start: "08:00", end: "08:45", isBreak: false },
      { id: "p2", label: "Period 2", start: "08:45", end: "09:30", isBreak: false },
      { id: "p3", label: "Period 3", start: "09:30", end: "10:15", isBreak: false },
      { id: "p4", label: "Break", start: "10:15", end: "10:35", isBreak: true },
      { id: "p5", label: "Period 4", start: "10:35", end: "11:20", isBreak: false },
      { id: "p6", label: "Period 5", start: "11:20", end: "12:05", isBreak: false },
      { id: "p7", label: "Period 6", start: "12:05", end: "12:50", isBreak: false },
      { id: "p8", label: "Period 7", start: "12:50", end: "13:30", isBreak: false },
    ],
  },
  grades: Array.from({ length: 10 }, (_, i) => ({ grade: i + 1, on: true, sections: Math.max(1, sectionCount(i + 1)) })),
  subjects: [
    "English",
    "Urdu",
    "Mathematics",
    "Islamiyat",
    "General Science",
    "Art",
    "Social Studies",
    "Computer Science",
    "Physics",
    "Chemistry",
    "Biology",
    "Pakistan Studies",
    "Physical Education",
  ].map(subject),
  fees: { plans: ["monthly", "biannual", "annual"], dueDay: 15, defaulterMonths: 2 },
  policies: {
    studentAttendanceBelow: 75,
    classAttendanceBelow: 80,
  },
};

export type Errors = Record<string, string>;

const timeOk = (s: string, e: string) => !!s && !!e && s < e;

/** Problems on one step, keyed by field id so the first one can be focused. */
export function validateStep(key: StepKey, d: Onboarding): Errors {
  const e: Errors = {};
  if (key === "school") {
    if (d.school.name.trim().length < 3) e["ob-name"] = "Enter the school's full name.";
    if (d.school.principal.trim().length < 3) e["ob-principal"] = "Enter the principal's full name.";
  }
  if (key === "calendar") {
    if (!d.calendar.examTerms.some((t) => t.trim())) e["ob-exam-0"] = "Add at least one exam term.";
    if (!d.calendar.schoolDays.length) e["ob-days"] = "Pick at least one school day.";
    d.calendar.holidays.forEach((h) => {
      if (!h.name.trim()) e[`ob-hol-${h.id}`] = "Name this holiday or remove it.";
      else if (!h.from || !h.to || h.to < h.from) e[`ob-hol-${h.id}`] = "The end date must be on or after the start date.";
    });
  }
  if (key === "timings") {
    if (!timeOk(d.timings.start, d.timings.end)) e["ob-start"] = "School must end after it starts.";
    if (!d.timings.periods.some((p) => !p.isBreak)) e["ob-periods"] = "Add at least one teaching period.";
    d.timings.periods.forEach((p, i) => {
      const prev = d.timings.periods[i - 1];
      if (!p.label.trim()) e[`ob-per-${p.id}`] = "Name this period.";
      else if (!timeOk(p.start, p.end)) e[`ob-per-${p.id}`] = "The period must end after it starts.";
      else if (prev && p.start < prev.end) e[`ob-per-${p.id}`] = `Overlaps with ${prev.label || "the period above"}.`;
      else if (p.start < d.timings.start || p.end > d.timings.end) e[`ob-per-${p.id}`] = "Keep periods inside school hours.";
    });
  }
  if (key === "classes" && !d.grades.some((g) => g.on)) e["ob-grade-1"] = "Turn on at least one grade.";
  if (key === "subjects") {
    if (!d.subjects.length) e["ob-subjects"] = "Add at least one subject.";
    const seen = new Set<string>();
    d.subjects.forEach((s) => {
      const k = s.name.trim().toLowerCase();
      if (!k) e[`ob-sub-${s.id}`] = "Name this subject or remove it.";
      else if (seen.has(k)) e[`ob-sub-${s.id}`] = "This subject is listed twice.";
      else if (!subjectGrades(d, s).length) e[`ob-sub-${s.id}`] = "Keep this subject in at least one grade, or remove it.";
      seen.add(k);
    });
  }
  return e;
}

export const sectionTotal = (d: Onboarding) => d.grades.filter((g) => g.on).reduce((t, g) => t + g.sections, 0);
export const shortDay = (iso: string) => (iso ? `${Number(iso.slice(8, 10))} ${monthNames[Number(iso.slice(5, 7)) - 1].slice(0, 3)} ${iso.slice(0, 4)}` : "");
export const ampm = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

// The finished setup the principal can edit later from Principal > School Profile.

/** Every saved step, on top of `base` for anything not stored yet. */
export async function loadAllSteps(base: Onboarding): Promise<Onboarding> {
  const [school, calendar, timings, grades, subjects, policies] = await Promise.all([loadSchoolStep(), loadCalendarStep(), loadTimingsStep(), loadClassesStep(), loadSubjectsStep(), loadPoliciesStep()]);
  return {
    ...base,
    ...(school && { school }),
    ...(calendar && { calendar }),
    ...(timings && { timings }),
    ...(grades && { grades }),
    ...(subjects && { subjects }),
    ...(policies && { fees: { ...base.fees, ...policies.fees }, policies: policies.policies }),
  };
}

/** Saves every step in order. Returns an error message, or null on success. */
export async function saveAllSteps(d: Onboarding): Promise<string | null> {
  return (
    (await saveSchoolStep(d.school)) ??
    (await saveCalendarStep(d.calendar)) ??
    (await saveTimingsStep(d.timings)) ??
    (await saveClassesStep(d.grades)) ??
    (await saveSubjectsStep(d)) ??
    (await savePoliciesStep(d.fees, d.policies))
  );
}

/** Every editable step (all but Review) with its problems, in step order. */
export const formSteps = steps.filter((s) => s.key !== "review");
