// Progress reports: a teacher picks a student, names the time frame and writes about their performance.
// Shared by the teacher Reports page (write + list) and the student Reports page (read-only).
// Stored in Supabase (progress_reports): teachers see the ones they wrote, students their own.

import { useSyncExternalStore } from "react";
import { session } from "./session";
import { students } from "./students";
import { supabase } from "./supabase";
import { teachers } from "./teachers";
import { afterUndoWindow } from "./undo";

export type ProgressReport = {
  id: string;
  studentId: string;
  studentName: string;
  section: string;
  timeFrame: string;
  description: string;
  author: string;
  createdAt: string;
};

let list: ProgressReport[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

type Row = { id: string; student: string; author: string; time_frame: string; description: string; created_at: string };
const toReport = (r: Row): ProgressReport => {
  const st = students.find((x) => x.id === r.student);
  return {
    id: r.id,
    studentId: r.student,
    studentName: st?.name ?? "",
    section: st?.section ?? "",
    timeFrame: r.time_frame,
    description: r.description,
    author: teachers.find((t) => t.id === r.author)?.name ?? "",
    createdAt: r.created_at,
  };
};

export async function loadReports() {
  const { data, error } = await supabase.from("progress_reports").select("id, student, author, time_frame, description, created_at").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  list = (data as Row[]).map(toReport);
  emit();
}

const empty: ProgressReport[] = [];
/** All reports this user may see, newest first. */
export const useProgressReports = () => useSyncExternalStore(subscribe, () => list, () => empty);

export async function addReport(r: Omit<ProgressReport, "id" | "createdAt" | "author">) {
  const { data, error } = await supabase
    .from("progress_reports")
    .insert({ student: r.studentId, author: session.personId, time_frame: r.timeFrame, description: r.description })
    .select("id, student, author, time_frame, description, created_at")
    .single();
  if (error) throw new Error(error.message);
  const report = toReport(data as Row);
  list = [report, ...list];
  emit();
  return report;
}

/** Takes a report off the list now and deletes it after the Undo window. Returns Undo. */
export function removeReport(id: string, onError?: () => void) {
  const before = list;
  list = list.filter((r) => r.id !== id);
  emit();
  const cancel = afterUndoWindow(
    async () => {
      const { error } = await supabase.from("progress_reports").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    () => {
      list = before;
      emit();
      onError?.();
    },
  );
  return () => {
    cancel();
    list = before;
    emit();
  };
}

export const getReports = () => list;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const reportDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
