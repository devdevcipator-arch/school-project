// Principal's own account, read from Supabase for the signed-in user:
//   name   -> public.users.principal_name  (onboarding step 1, "Principal name")
//   school -> public.users.name            (onboarding step 1, "School name")
//   email  -> auth.users.email             (the sign-in email)
// One shared store, so the top-bar card and My Profile always show the same values.

import { useSyncExternalStore } from "react";
import { supabase } from "./supabase";

export type PrincipalAccount = { name: string; email: string; school: string; loaded: boolean };

const empty: PrincipalAccount = { name: "", email: "", school: "", loaded: false };
let state: PrincipalAccount = empty;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: PrincipalAccount) {
  state = next;
  listeners.forEach((l) => l());
}

async function load() {
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return set({ ...empty, loaded: true });
  const { data } = await supabase.from("users").select("name, principal_name").eq("id", user.id).maybeSingle();
  set({
    name: data?.principal_name?.trim() || (user.user_metadata?.full_name as string | undefined)?.trim() || "",
    email: user.email ?? "",
    school: data?.name?.trim() ?? "",
    loaded: true,
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!state.loaded && !pending) pending = load().finally(() => (pending = null));
  return () => listeners.delete(cb);
}

// A different user signing in (or out) must not see the previous account.
if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
      state = empty;
      if (listeners.size) pending = load().finally(() => (pending = null));
    }
  });
}

/** The signed-in principal's account details, kept in sync everywhere they are shown. */
export function usePrincipalAccount() {
  return useSyncExternalStore(subscribe, () => state, () => empty);
}

/** The principal's current display name. */
export function usePrincipalName() {
  return usePrincipalAccount().name;
}

/** Re-reads the account, e.g. after School Profile changes the principal or school name. */
export function refreshPrincipalAccount() {
  if (listeners.size) pending = load().finally(() => (pending = null));
  else state = empty;
}

/** Saves the principal's name to public.users.principal_name. Returns an error message, or null on success. */
export async function saveName(name: string): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Your session has expired. Please log in again.";
  const { data, error } = await supabase
    .from("users")
    .update({ principal_name: name })
    .eq("id", auth.user.id)
    .select("principal_name");
  if (error) return "Could not save your name. Please try again.";
  if (!data?.length) return "No school is linked to this account yet. Please contact support.";
  set({ ...state, name });
  return null;
}

/** Two-letter initials, ignoring titles like "Dr." or "Mr.". */
export function initialsOf(name: string) {
  const parts = name.split(/\s+/).filter((w) => w && !/^(dr|mr|mrs|ms|prof)\.?$/i.test(w));
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}
