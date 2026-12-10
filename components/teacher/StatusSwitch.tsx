"use client";

import { useSyncExternalStore } from "react";
import { me } from "@/lib/myAttendance";
import { session, todayIso } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { checkInRow, putCheckIn } from "@/lib/teacherAttendance";

export type TeacherStatus = "in" | "out";

const statuses: { key: TeacherStatus; label: string }[] = [
  { key: "in", label: "Checked in" },
  { key: "out", label: "Checked out" },
];

// One status for the whole teacher portal, so Overview and My Attendance always agree.
// It is today's row in teacher_attendance: checked in = a check-in time and no check-out yet.
const listeners = new Set<() => void>();
let version = 0;

const read = (): TeacherStatus => {
  const r = checkInRow(session.personId, todayIso());
  return r?.check_in && !r.check_out ? "in" : "out";
};

const now = () => new Date().toTimeString().slice(0, 8);

export const setTeacherStatus = async (s: TeacherStatus) => {
  const date = todayIso();
  const row = checkInRow(session.personId, date);
  if ((s === "in") === (read() === "in")) return;
  // Checking in again after checking out reopens the day; the first check-in time stays.
  const patch = s === "in" ? { check_in: row?.check_in ?? now(), check_out: null } : { check_out: now() };
  const { error } = await supabase.from("teacher_attendance").upsert({ teacher: session.personId, date, ...patch });
  if (error) {
    console.error(error);
    return;
  }
  putCheckIn(session.personId, date, patch);
  if (s === "in" && !row?.check_in) {
    const t = patch.check_in!.slice(0, 5);
    me.checkIn = { state: t > (session.school?.start_time ?? "08:00").slice(0, 5) ? "late" : "present", time: t };
  }
  version++;
  listeners.forEach((l) => l());
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useTeacherStatus = () => useSyncExternalStore(subscribe, read, () => "out" as TeacherStatus);
/** Changes whenever the check-in log changes, for pages that rebuild the history. */
export const useCheckInVersion = () => useSyncExternalStore(subscribe, () => version, () => 0);

/** Checked in / Checked out segmented switch for the dark hero bars. */
export default function StatusSwitch({ className = "" }: { className?: string }) {
  const status = useTeacherStatus();
  return (
    <div role="radiogroup" aria-label="Today's status" className={`grid w-full grid-cols-2 gap-1 rounded-xl border border-surface/20 bg-surface/10 p-1 sm:w-[280px] ${className}`}>
      {statuses.map((x) => (
        <button
          key={x.key}
          type="button"
          role="radio"
          aria-checked={status === x.key}
          onClick={() => setTeacherStatus(x.key)}
          className={`cursor-pointer whitespace-nowrap rounded-lg px-2 py-2 text-[.86rem] font-bold transition-colors sm:px-4 ${status === x.key ? "bg-surface text-ink" : "text-surface/75 hover:bg-surface/10 hover:text-surface"}`}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
}
