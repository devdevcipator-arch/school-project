// Change password for the signed-in Supabase user (any role).
// Supabase's updateUser does not check the old password, so we confirm it first
// by signing in again with it; that keeps the same user and refreshes the session.

import { supabase } from "./supabase";

export type PasswordResult = { ok: true } | { ok: false; field?: "current" | "next"; message: string };

export async function changePassword(current: string, next: string): Promise<PasswordResult> {
  const { data: auth } = await supabase.auth.getUser();
  const email = auth.user?.email;
  if (!email) return { ok: false, message: "Your session has expired. Please log in again." };

  const check = await supabase.auth.signInWithPassword({ email, password: current });
  if (check.error) {
    return check.error.code === "invalid_credentials"
      ? { ok: false, field: "current", message: "Current password is incorrect." }
      : { ok: false, message: "Could not verify your password. Please try again." };
  }

  const { error } = await supabase.auth.updateUser({ password: next });
  if (!error) return { ok: true };
  if (error.code === "same_password") return { ok: false, field: "next", message: "Choose a password different from the current one." };
  if (error.code === "weak_password") return { ok: false, field: "next", message: error.message || "This password is too weak. Try a longer one." };
  return { ok: false, message: "Could not change your password. Please try again." };
}
