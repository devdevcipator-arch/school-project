// Teacher leave requests: sent from the teacher Leave page, reviewed on the principal's Leave Requests page.
// Stored in Supabase (leave_requests).

import { useSyncExternalStore } from "react";
import { stamp } from "./fees";
import { session } from "./session";
import { supabase } from "./supabase";
import { teachers } from "./teachers";

export type LeaveStatus = "Pending" | "Approved" | "Declined";

export type LeaveRequest = {
  id: string;
  teacher: string;
  /** ISO date the request was sent. */
  sent: string;
  reason: string;
  /** Leave period, local date-time "2026-10-29T08:00". */
  from: string;
  to: string;
  status: LeaveStatus;
};

let list: LeaveRequest[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

type Row = { id: string; teacher: string; reason: string; from_at: string; to_at: string; status: LeaveStatus; sent_at: string };
const toRequest = (r: Row): LeaveRequest => ({
  id: r.id,
  teacher: teachers.find((t) => t.id === r.teacher)?.name ?? "",
  sent: new Date(r.sent_at).toLocaleDateString("en-CA"),
  reason: r.reason,
  from: r.from_at.slice(0, 16),
  to: r.to_at.slice(0, 16),
  status: r.status,
});

/** Loads the requests this user may see (principal: all teachers; teacher: their own). */
export async function loadLeaveRequests() {
  const { data, error } = await supabase.from("leave_requests").select("id, teacher, reason, from_at, to_at, status, sent_at").order("sent_at", { ascending: false });
  if (error) throw new Error(error.message);
  list = (data as Row[]).map(toRequest);
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const empty: LeaveRequest[] = [];
export const useLeaveRequests = () => useSyncExternalStore(subscribe, () => list, () => empty);

/** Sends a request for the signed-in teacher. */
export async function sendLeaveRequest(teacher: string, reason: string, from: string, to: string) {
  void teacher;
  const { data, error } = await supabase
    .from("leave_requests")
    .insert({ teacher: session.personId, reason: reason.trim(), from_at: from, to_at: to })
    .select("id, teacher, reason, from_at, to_at, status, sent_at")
    .single();
  if (error) throw new Error(error.message);
  list = [toRequest(data as Row), ...list];
  emit();
}

/** "29 Oct 2026, 8:00 AM to 30 Oct 2026, 2:00 PM" */
export const periodLabel = (r: Pick<LeaveRequest, "from" | "to">) => `${stamp(r.from)} to ${stamp(r.to)}`;

export async function setLeaveStatus(id: string, status: LeaveStatus) {
  const { error } = await supabase.from("leave_requests").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
  list = list.map((r) => (r.id === id ? { ...r, status } : r));
  emit();
}
