// Student's own account: the name on their student record (shown across the student portal)
// and the sign-in email.

import { useSyncExternalStore } from "react";
import { session } from "./session";
import { student, studentRecord } from "./student";
import { supabase } from "./supabase";

const listeners = new Set<() => void>();

/** Sign-in email (read only for the student). */
export const studentEmail = () => session.email;

/** Saves the student's name to their record. */
export async function saveStudentName(name: string) {
  const { error } = await supabase.rpc("set_my_student_name", { p_name: name });
  if (error) throw new Error(error.message);
  studentRecord.name = name;
  Object.assign(student, { name, firstName: name.split(" ")[0] });
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** The student's current display name, kept in sync everywhere it is shown. */
export function useStudentName() {
  return useSyncExternalStore(subscribe, () => student.name, () => student.name);
}
