// Calls /api/people (server route with the Supabase secret key) to manage teacher and student logins.

import { supabase } from "./supabase";

async function call<T>(method: "POST" | "PATCH" | "DELETE", body: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/people", {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
  return json as T;
}

export type Kind = "teacher" | "student";

/** Creates the login (password set now, or an emailed invite link) and the profile row. */
export const createPerson = <Row>(kind: Kind, mode: "password" | "invite", row: Record<string, unknown>, password?: string) =>
  call<{ row: Row }>("POST", { kind, mode, row, password }).then((r) => r.row);

/** Moves the login to a new email after the profile email changed. */
export const updateLoginEmail = (kind: Kind, id: string, email: string) => call("PATCH", { kind, id, email });

/** Suspends (inactive) or restores (active) the login. */
export const setLoginActive = (kind: Kind, id: string, active: boolean) => call("PATCH", { kind, id, active });

/** Deletes the profile and its login. */
export const deletePerson = (kind: Kind, id: string) => call("DELETE", { kind, id });
