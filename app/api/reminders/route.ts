import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";

// Fees > Send Defaulter Reminders > Email: emails each student their own reminder.
//   POST { items: [{ student, message }] }  (principal only; addresses are read from the school's student records)
// Mail goes out through the school's SMTP account: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM (optional).

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function POST(req: Request) {
  const db = admin();
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const { data: auth } = token ? await db.auth.getUser(token) : { data: { user: null } };
  const { data: school } = auth.user ? await db.from("users").select("id, name").eq("id", auth.user.id).maybeSingle() : { data: null };
  if (!school) return fail("Only the principal can send reminders.", 403);

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return fail("Email sending is not set up yet.", 503);

  const body = await req.json().catch(() => null);
  const items = Array.isArray(body?.items) ? (body.items as { student?: unknown; message?: unknown }[]) : [];
  const clean = items.filter((i): i is { student: string; message: string } => typeof i.student === "string" && typeof i.message === "string" && !!i.message.trim());
  if (!clean.length || clean.length > 2000) return fail("Bad request.");

  const { data: rows, error } = await db.from("students").select("id, email").eq("school", school.id).in("id", clean.map((i) => i.student));
  if (error) return fail(error.message, 500);
  const emailOf = new Map((rows ?? []).map((r) => [r.id as string, (r.email as string | null)?.trim() ?? ""]));

  const port = Number(SMTP_PORT) || 587;
  const mailer = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
  const name = String(school.name ?? "").replace(/[\r\n"]/g, " ").trim() || "School";
  const from = { name, address: SMTP_FROM || SMTP_USER };

  let sent = 0;
  const skipped: string[] = [];
  for (const i of clean) {
    const to = emailOf.get(i.student);
    if (!to) {
      skipped.push(i.student);
      continue;
    }
    try {
      await mailer.sendMail({ from, to, subject: `Fee reminder from ${name}`, text: i.message.trim() });
      sent++;
    } catch {
      skipped.push(i.student);
    }
  }
  return Response.json({ sent, skipped });
}
