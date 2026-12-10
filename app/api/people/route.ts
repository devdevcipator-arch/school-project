import { createClient } from "@supabase/supabase-js";

// Teacher and student logins, made by the principal from the Teachers and Students pages.
// Runs on the server only: it needs the Supabase secret key, which never reaches the browser.
//   POST   { kind, mode: "password" | "invite", password?, row }  creates the login and the profile row
//   PATCH  { kind, id, email?, active? }                          keeps the login email in step; suspends or restores the login
//   DELETE { kind, id }                                           removes the profile row and its login

type Kind = "teacher" | "student";
const table = (k: Kind) => (k === "teacher" ? "teachers" : "students");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

/** The principal making the request (their id is the school id), or null. */
async function principal(req: Request, db: ReturnType<typeof admin>) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: school } = await db.from("users").select("id").eq("id", data.user.id).maybeSingle();
  return school ? data.user.id : null;
}

const isKind = (k: unknown): k is Kind => k === "teacher" || k === "student";

export async function POST(req: Request) {
  const db = admin();
  const school = await principal(req, db);
  if (!school) return fail("Only the principal can add people.", 403);
  const body = await req.json().catch(() => null);
  const { kind, mode, password, row } = body ?? {};
  if (!isKind(kind) || (mode !== "password" && mode !== "invite") || !row || typeof row !== "object") return fail("Bad request.");
  const email = String(row.email ?? "").trim().toLowerCase();
  const name = String(row.name ?? "").trim();
  if (!email || !name) return fail("Name and email are required.");
  if (mode === "password" && (typeof password !== "string" || password.length < 8)) return fail("The password must be at least 8 characters.");

  const meta = { role: kind, full_name: name };
  const created =
    mode === "password"
      ? await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: meta })
      : await db.auth.admin.inviteUserByEmail(email, { data: meta, redirectTo: `${new URL(req.url).origin}/welcome` });
  if (created.error || !created.data.user) {
    const msg = created.error?.message ?? "Could not create the login.";
    return fail(/already been registered|already exists/i.test(msg) ? "An account with this email already exists." : msg);
  }
  const authUser = created.data.user.id;

  const { data, error } = await db
    .from(table(kind))
    .insert({ ...row, email, name, school, auth_user: authUser })
    .select()
    .single();
  if (error) {
    await db.auth.admin.deleteUser(authUser);
    return fail(error.code === "23505" ? "That email or ID is already used at your school." : error.message);
  }
  return Response.json({ row: data });
}

export async function PATCH(req: Request) {
  const db = admin();
  const school = await principal(req, db);
  if (!school) return fail("Only the principal can change logins.", 403);
  const { kind, id, email, active } = (await req.json().catch(() => null)) ?? {};
  if (!isKind(kind) || typeof id !== "string" || (email !== undefined && typeof email !== "string") || (active !== undefined && typeof active !== "boolean")) return fail("Bad request.");
  const { data: person } = await db.from(table(kind)).select("auth_user").eq("id", id).eq("school", school).maybeSingle();
  if (!person) return fail("Not found.", 404);
  if (person.auth_user) {
    const { error } = await db.auth.admin.updateUserById(person.auth_user, {
      ...(email !== undefined && { email: email.trim().toLowerCase(), email_confirm: true }),
      ...(active !== undefined && { ban_duration: active ? "none" : "876000h" }),
    });
    if (error) return fail(/already/i.test(error.message) ? "An account with this email already exists." : error.message);
  }
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const db = admin();
  const school = await principal(req, db);
  if (!school) return fail("Only the principal can remove people.", 403);
  const { kind, id } = (await req.json().catch(() => null)) ?? {};
  if (!isKind(kind) || typeof id !== "string") return fail("Bad request.");
  const { data: person } = await db.from(table(kind)).select("auth_user").eq("id", id).eq("school", school).maybeSingle();
  if (!person) return fail("Not found.", 404);
  const { error } = await db.from(table(kind)).delete().eq("id", id);
  if (error) return fail(error.code === "23503" ? "This record is still in use and cannot be deleted." : error.message);
  if (person.auth_user) await db.auth.admin.deleteUser(person.auth_user);
  return Response.json({ ok: true });
}
