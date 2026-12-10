// Fee reminders from the principal's Fees page: "Send to Portal" stores the reminder for the
// student's portal (fee_reminders); "Email" emails it to the student (/api/reminders).

import { supabase } from "./supabase";

export type ReminderItem = { student: string; message: string };

/** Shows each reminder in the student's portal. */
export async function sendPortalReminders(items: ReminderItem[]) {
  const { error } = await supabase.from("fee_reminders").insert(items.map((i) => ({ student: i.student, message: i.message })));
  if (error) throw new Error("Could not send the portal reminders. Please try again.");
}

/** Emails each reminder to the student's email. Returns how many were sent. */
export async function sendEmailReminders(items: ReminderItem[]): Promise<{ sent: number; skipped: string[] }> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/reminders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ items }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Could not send the emails. Please try again.");
  return json;
}

/** The signed-in student's reminders from the last 30 days, newest first. */
export async function loadMyReminders() {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data } = await supabase.from("fee_reminders").select("message, created_at").gte("created_at", since).order("created_at", { ascending: false });
  return (data ?? []) as { message: string; created_at: string }[];
}
