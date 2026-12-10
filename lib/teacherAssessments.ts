// Teacher portal, Assessments: the signed-in teacher's assessments, stored in Supabase (assessments).

import { me } from "@/lib/myAttendance";
import { session } from "@/lib/session";
import { ASSESSMENT_COLUMNS, toAssessment, type Assessment, type AssessmentRow } from "@/lib/student";
import { supabase } from "@/lib/supabase";

/** The same record the student portal shows, plus the class it was set for. */
export type ClassAssessment = Assessment & { section: string };

/** The signed-in teacher's name, as students see it on each assessment. */
export let teacherName = "";

export const teacherAssessments: ClassAssessment[] = [];

const toClass = (r: AssessmentRow): ClassAssessment => ({ ...toAssessment(r), section: r.section });

export async function loadTeacherAssessments() {
  teacherName = me.name;
  const { data, error } = await supabase.from("assessments").select(ASSESSMENT_COLUMNS).eq("teacher", session.personId).order("due", { ascending: false });
  if (error) throw new Error(error.message);
  teacherAssessments.splice(0, teacherAssessments.length, ...(data as AssessmentRow[]).map(toClass));
}

/** Creates or updates an assessment; returns it as saved. */
export async function saveAssessment(a: ClassAssessment, isNew: boolean): Promise<ClassAssessment> {
  const row = {
    teacher: session.personId,
    class: session.classes.find((c) => c.grade === parseInt(a.section))?.id,
    section: a.section,
    subject: a.subject,
    kind: a.kind,
    title: a.title.trim(),
    details: a.details.trim(),
    assigned: a.assigned,
    due: a.due,
    extended_from: a.extendedFrom ?? null,
  };
  const q = isNew ? supabase.from("assessments").insert(row) : supabase.from("assessments").update(row).eq("id", a.id);
  const { data, error } = await q.select(ASSESSMENT_COLUMNS).single();
  if (error) throw new Error(error.message);
  return toClass(data as AssessmentRow);
}
