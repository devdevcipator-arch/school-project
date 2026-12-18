import { expect, test } from "@playwright/test";

// Security checks that need no login and change no data:
//  1. Server API routes refuse callers who are not a principal.
//  2. Row Level Security returns nothing to an anonymous visitor, on every table.
// The RLS probe only reads (GET) with the public key, so it is safe against any project.

test.describe("API routes refuse non-principals", () => {
  const calls = [
    { method: "POST", url: "/api/people", data: { kind: "teacher", mode: "invite", row: { name: "X", email: "x@example.com" } } },
    { method: "PATCH", url: "/api/people", data: { kind: "teacher", id: "00000000-0000-0000-0000-000000000000", active: false } },
    { method: "DELETE", url: "/api/people", data: { kind: "student", id: "00000000-0000-0000-0000-000000000000" } },
    { method: "POST", url: "/api/reminders", data: { items: [{ student: "x", message: "hi" }] } },
  ] as const;

  for (const c of calls) {
    for (const auth of [undefined, "Bearer not-a-real-token"]) {
      test(`${c.method} ${c.url} ${auth ? "with a fake token" : "with no token"} is 403`, async ({ request }) => {
        const res = await request.fetch(c.url, { method: c.method, data: c.data, headers: auth ? { Authorization: auth } : {} });
        expect(res.status()).toBe(403);
      });
    }
  }
});

const TABLES = [
  "users",
  "school",
  "classes",
  "exam_terms",
  "holidays",
  "periods",
  "teachers",
  "students",
  "student_attendance",
  "teacher_attendance",
  "student_fee_plans",
  "fee_installments",
  "fee_payments",
  "fee_reminders",
  "assessments",
  "progress_reports",
  "notices",
  "notice_reads",
  "notice_attachments",
  "leave_requests",
  "talents",
  "talent_skills",
  "talent_achievements",
  "talent_remarks",
  "resources",
  "resource_folders",
  "contact_messages",
];

test.describe("RLS: anonymous visitors read nothing", () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  test.skip(!url || !key, "Supabase URL and publishable key are not set");

  for (const table of TABLES) {
    test(`anon select on ${table} returns no rows`, async ({ request }) => {
      const res = await request.get(`${url}/rest/v1/${table}?select=*&limit=1`, { headers: { apikey: key!, Authorization: `Bearer ${key}` } });
      // 401/403 = blocked outright; 404 = table not exposed; 200 must be an empty list.
      if (res.status() === 200) expect(await res.json()).toEqual([]);
      else expect([401, 403, 404]).toContain(res.status());
    });
  }
});
