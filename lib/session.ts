// Who is signed in and which school they belong to. Loaded once per portal by <DataGate>,
// before any page renders, so the data modules in lib/ can be read synchronously.

import { supabase } from "./supabase";

export type Role = "principal" | "teacher" | "student";

export type SchoolRow = {
  id: string;
  name: string | null;
  principal_name: string;
  year_start_month: string;
  exam_terms: string[];
  school_days: string[];
  start_time: string;
  end_time: string;
  fee_plans: string[];
  fee_due_day: number;
  defaulter_months: number;
  student_attendance_below: number;
  class_attendance_below: number;
  emergency_message: string | null;
  emergency_presets: string[];
};
export type ClassRow = { id: string; grade: number; sections: string[]; subjects: string[] };
export type HolidayRow = { id: string; name: string; start_date: string; end_date: string };
export type PeriodRow = { id: string; title: string; start_time: string; end_time: string };

export const session = {
  role: null as Role | null,
  userId: "",
  email: "",
  school: null as SchoolRow | null,
  classes: [] as ClassRow[],
  holidays: [] as HolidayRow[],
  periods: [] as PeriodRow[],
  /** teachers.id or students.id of the signed-in teacher or student. */
  personId: "",
};

/** The portal a role belongs to. */
export const homeOf = (role: Role) => (role === "principal" ? "/principal" : role === "teacher" ? "/teacher" : "/student");

/** Works out the role of a signed-in user from the rows they own. */
export async function roleOf(userId: string): Promise<{ role: Role; personId: string; onboarded: boolean } | null> {
  const [{ data: p }, { data: t }, { data: s }] = await Promise.all([
    supabase.from("users").select("id, name").eq("id", userId).maybeSingle(),
    supabase.from("teachers").select("id").eq("auth_user", userId).maybeSingle(),
    supabase.from("students").select("id").eq("auth_user", userId).maybeSingle(),
  ]);
  if (p) return { role: "principal", personId: "", onboarded: !!p.name };
  if (t) return { role: "teacher", personId: t.id, onboarded: true };
  if (s) return { role: "student", personId: s.id, onboarded: true };
  return null;
}

/** Loads the session and the school's settings. Returns the role, or null when signed out. */
export async function loadSession(): Promise<Role | null> {
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return null;
  const who = await roleOf(user.id);
  if (!who) return null;
  const schoolId = who.role === "principal" ? user.id : undefined;
  const { data: school } = await (schoolId
    ? supabase.from("users").select("*").eq("id", schoolId).single()
    : supabase.from("users").select("*").limit(1).single());
  if (!school) return null;
  const [{ data: classes }, { data: holidays }, { data: periods }] = await Promise.all([
    supabase.from("classes").select("id, grade, sections, subjects").eq("user", school.id).order("grade"),
    supabase.from("holidays").select("id, name, start_date, end_date").eq("user", school.id).order("start_date"),
    supabase.from("periods").select("id, title, start_time, end_time").eq("user", school.id).order("start_time"),
  ]);
  Object.assign(session, {
    role: who.role,
    userId: user.id,
    email: user.email ?? "",
    school: school as SchoolRow,
    classes: (classes ?? []) as ClassRow[],
    holidays: (holidays ?? []) as HolidayRow[],
    periods: (periods ?? []) as PeriodRow[],
    personId: who.personId,
  });
  return who.role;
}

/** Today in the browser's time zone, "2026-12-10". */
export const todayIso = () => new Date().toLocaleDateString("en-CA");

/** "08:00:00" to "08:00". */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/** Throws a readable error from a Supabase result. */
export function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
