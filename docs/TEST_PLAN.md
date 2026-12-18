# Platform test plan

As of 2026-12-18

## Progress

Run everything with `npm run test:all`, or one layer at a time:

| Command | Layer | Tests | Result (2026-12-18) |
| --- | --- | --- | --- |
| `npm run typecheck`, `npm run lint` | Static | whole repo | Passing |
| `npm run test:rules` | Design rules: no em-dash, no money amounts | 198 source files | Passing |
| `npm test` | Unit (Vitest), `tests/unit/` | 41 | Passing |
| `npm run test:e2e` | Browser (Playwright), `tests/e2e/` (run `npm run build` first) | 85 | Passing |

What the 85 browser tests cover today:

- Public pages (/, /about, /contact, /login, /signup): load with no errors, no money or em-dash in rendered text, axe accessibility, no sideways scroll at 375/768/1440 px, at most 2 background images, transparent header with a single Login
- Auth: logged-out visits to 10 portal URLs go to /login; wrong password and empty fields show errors
- API: `/api/people` (POST, PATCH, DELETE) and `/api/reminders` return 403 with no token or a fake token
- RLS (read-only probe): an anonymous visitor reads zero rows from 27 tables

Bugs the tests found and fixed: low colour contrast on /about (4 labels) and on the /contact role dropdown.

Still blocked, needs a separate test Supabase project (never production):

- pgTAP RLS matrix per role and per school (section 4)
- Logged-in role journeys (section 5, rows 1, 3 to 20) and seed data (section 3)
- Lighthouse budgets on portal homes

CI: `.github/workflows/tests.yml` runs all of the above on every push to main. It needs the repo secrets `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## 1. Goals and scope

The goal is to prove that every school sees only its own data, every role can finish its daily work, and no release reaches Vercel production with a red check. The plan covers the Next.js app (public pages, auth, onboarding, three portals) and the Supabase backend (tables, RLS policies, RPC functions).

**In scope**

- Public site: home, about, contact, login, signup, welcome
- Onboarding wizard: school, classes, subjects, timings, calendar steps
- Principal portal: teachers, students, fees, leave, announcements, talents, profile, account
- Teacher portal: class attendance, my attendance, class fees, assessments, reports, resources, talents, leave, account
- Student portal: attendance, assessments, reports, resources, notices, account
- Supabase: RLS on every table, helper functions (`auth_school_id`, `my_sections`, `teaches_student` and peers), save RPCs
- Email via Brevo (fee reminders, invites), tested against a sandbox sender only

**Out of scope for now**

- AI copilot pages (`/principal/ai`, `/teacher/ai`, `/student/ai`): the backend leaves AI out on purpose; only a smoke check that the pages load
- Load testing beyond a single school of realistic size

## 2. Test layers and tooling

Five layers, cheapest first. The repo has no test runner today, so each tool below is a new dev dependency.

| Layer | Tool | What it covers | Runs on | Target count |
| --- | --- | --- | --- | --- |
| Database and RLS | pgTAP via `supabase test db` | Every policy and helper function, per role and per school | Every push | ~150 assertions |
| Unit | Vitest | Pure logic in `lib/`: attendance percentages, fee status and defaulter months, term labels, academic year, password rules, report math | Every push | ~120 tests |
| Component | Vitest + Testing Library | Forms (onboarding steps, create/detail forms), `DataGate` loading and error states, nav pill | Every push | ~60 tests |
| End to end | Playwright (Chromium, WebKit, mobile viewport) | Full role journeys against a seeded Supabase | Every PR + nightly | ~45 specs |
| Quality | axe-core in Playwright, Lighthouse CI, custom lint scripts | Accessibility, performance budgets, design rules | Every PR | 1 per public page and portal home |

Manual exploratory passes cover what automation misses: look and feel, motion, real phones, and real Brevo emails.

## 3. Environments and seed data

Tests never touch the production Supabase project. Three environments, each with its own keys:

| Environment | Database | Used by | Data |
| --- | --- | --- | --- |
| Local | Supabase CLI in Docker (`supabase start`) | pgTAP, Vitest, Playwright on a laptop | Reset and re-seeded per run |
| CI | Supabase CLI inside GitHub Actions | All automated layers | Reset per job |
| Staging | Separate hosted Supabase project + Vercel preview deploy | Nightly E2E, manual passes, Brevo sandbox | Re-seeded nightly |

**Seed set** (`supabase/seed.sql` plus a TypeScript seeder for auth users):

- Two schools, **Alpha** and **Beta**, so every isolation test has a neighbour to leak into
- Per school: 1 principal, 4 teachers, 3 classes with 2 sections each, 40 students
- One teacher in Alpha with no sections (edge case for empty states)
- One full academic year of attendance, two exam terms of reports, fee plans with on-time, late and defaulter statuses, 2 holidays, a notice per audience, leave requests in each status
- A fresh, un-onboarded principal account for the onboarding journey

Fee records carry status, due dates and payment behaviour only, matching the app.

## 4. Multi-tenant and RLS security matrix

A cross-school leak is the one bug that ends the product, so every table gets a pgTAP test for each cell below, run as each seeded user via `set local role authenticated` plus a JWT claim.

Legend: R = read, W = insert/update/delete, own = only rows tied to that person or their sections, none = zero rows and writes rejected.

> Note: this matrix is the *expected* access per role, inferred from table and function names. Verify each row against the real policies in `supabase/*.sql` before writing the tests.

| Table group | Principal (own school) | Teacher | Student | Anon | Any user, other school |
| --- | --- | --- | --- | --- | --- |
| school, classes, periods, holidays, exam_terms | R W | R | R | none | none |
| teachers, users | R W | R, W own profile | R names only | none | none |
| students | R W | R own sections | R own row | none | none |
| student_attendance | R | R W own sections | R own | none | none |
| teacher_attendance | R W | R W own | none | none | none |
| fee plans, installments, payments, reminders | R W | R own sections | R own | none | none |
| assessments, questions, attachments | R | R W own | R published, own sections | none | none |
| progress_reports | R | R W own sections | R own | none | none |
| notices, reads, attachments | R W | R by audience, W own | R by audience, W own read | none | none |
| leave_requests | R, approve | R W own | none | none | none |
| talents, skills, achievements, remarks | R W | R W own sections | R own | none | none |
| resources, resource_folders | R | R W own | R own sections | none | none |
| contact_messages | R | none | none | W only | none |

Function checks:

- `auth_school_id`, `my_sections`, `teaches_student`, `student_in_my_sections` return nothing for a user with no profile
- `handle_new_principal` creates exactly one school per signup
- `save_classes`, `save_subjects`, `save_timings`, `save_calendar` reject a caller who is not that school's principal
- `students_renumber` never renumbers another school's students
- A student or teacher cannot change their own `role` or `school_id` column

## 5. Role journeys

Each row is one Playwright spec that runs as a seeded user in school Alpha. P0 rows block a release; P1 rows block a release only when newly failing; P2 rows are reported but never block. Update the Status column as you go (Not started / Automated / Passing / Failing).

| # | Area | Journey and what it checks | Priority | Status |
| --- | --- | --- | --- | --- |
| 1 | Auth | Signup creates one principal and one school, then lands on onboarding | P0 | Not started |
| 2 | Auth | Login sends each role to its own portal; a wrong password shows an error; a logged-out visit to any portal URL redirects to /login | P0 | Not started |
| 3 | Auth | A teacher or student opens an invite link, sets a password, lands in their portal | P0 | Not started |
| 4 | Auth | A teacher typing a /principal URL, or a student typing a /teacher URL, is turned away | P0 | Not started |
| 5 | Onboarding | Edits stay on screen until Continue; each step saves to Supabase; the draft survives a reload; finishing lands on /principal | P0 | Not started |
| 6 | Principal | Add a teacher; the detail view shows exactly the create form's fields; edit; remove, then undo | P0 | Not started |
| 7 | Principal | Add a student, assign a section, check numbering, invite sent | P0 | Not started |
| 8 | Principal | Fees: plan per student, status moves to defaulter after the set months, reminder goes by email and to the student bell | P0 | Not started |
| 9 | Principal | Approve and reject leave; the teacher sees the outcome | P1 | Not started |
| 10 | Principal | Announcement to each audience with an attachment; emergency banner shows in every portal | P1 | Not started |
| 11 | Principal | Talents, school profile, account and password change | P2 | Not started |
| 12 | Teacher | Mark class attendance for own sections only; a student below the threshold is flagged | P0 | Not started |
| 13 | Teacher | Create, fill and publish an assessment; the student sees it, a student in another section does not | P0 | Not started |
| 14 | Teacher | Write a term report; only that student sees it | P0 | Not started |
| 15 | Teacher | My attendance and a leave request | P1 | Not started |
| 16 | Teacher | Class fees shows status for own sections only | P1 | Not started |
| 17 | Teacher | Resource folders and uploads; talent remarks | P2 | Not started |
| 18 | Student | Home shows own attendance, notices and fee reminders, nothing from classmates | P0 | Not started |
| 19 | Student | Assessments, reports and resources open for own sections | P1 | Not started |
| 20 | Student | Notices marked read; password change | P2 | Not started |
| 21 | Public | Home, about, contact load; contact form saves a message | P1 | Not started |
| 22 | All | AI pages in each portal load with no console errors (smoke only) | P2 | Not started |

## 6. Cross-cutting checks

The product's own rules are tested like features, so they stop regressing quietly.

| Check | How | Fails when |
| --- | --- | --- |
| No money amounts | Lint script over `app/`, `components/`, `lib/` plus a Playwright text scan of every page | A currency symbol, currency code or price-like number appears |
| No em-dash | Lint script over source and rendered text | The em-dash character appears anywhere |
| Brand palette | Lint script over class names and CSS | A colour outside the four tokens #061E29, #1D546D, #5F9598, #F3F4F4 (and their tints) is used |
| Background images | Playwright count per page | More than 2 background images on a page |
| Public page motion | Playwright on public pages | Nav pill does not slide, sections lack reveal-up, header is not transparent, more than one Login button |
| Dashboards stay still | Playwright on portal pages | Reveal-up animations appear inside a portal |
| Accessibility | axe-core on each public page and portal home | Any serious or critical violation |
| Responsive | Playwright at 375, 768 and 1440 px | Horizontal scroll or overlapping controls |
| Performance | Lighthouse CI on home and each portal home | Performance under 85, LCP over 2.5 s, CLS over 0.1 |
| Errors | Playwright console listener on every spec | Any uncaught error or failed Supabase request |

## 7. CI pipeline and release gate

A GitHub Actions workflow runs on every push and PR; a Vercel production deploy happens only after it is green.

1. **Static** (about 1 min): `tsc --noEmit`, `eslint`, the design-rule lint scripts
2. **Database** (about 2 min): `supabase start`, apply migrations, seed, `supabase test db`
3. **Unit and component** (about 1 min): Vitest with coverage; `lib/` must stay at 80% lines or higher
4. **Build** (about 2 min): `next build`, which also catches route and type errors the dev server forgives
5. **End to end** (about 8 min): Playwright P0 and P1 specs plus axe against the built app and the seeded database, sharded 3 ways
6. **Quality** (about 3 min): Lighthouse CI on the preview deploy
7. **Gate**: all of the above green, then the production deploy may run

Nightly on staging: the full Playwright suite (P2 included) on Chromium, WebKit and a mobile viewport, plus a Brevo sandbox send. Failures post to the team and open an issue with the trace attached.

A failing test is fixed or explicitly quarantined with an issue link within 1 working day; quarantined tests expire after 7 days.

## 8. Rollout phases

Security tests come first; production deploys are gated from the end of week 4.

```
 Week 1              Week 2               Weeks 3 to 4           Weeks 5 to 6
+------------------+  +-------------------+  +--------------------+  +--------------------+
| FOUNDATION       |->| RLS MATRIX        |->| CORE JOURNEYS      |->| BREADTH            |
| Vitest,          |  | pgTAP for every   |  | P0 Playwright specs|  | P1 and P2 specs    |
| Playwright, pgTAP|  | table and role    |  | Vitest for lib/    |  | Design-rule lints  |
| Local Supabase,  |  | Two-school leak   |  | 80% line coverage  |  | axe, Lighthouse    |
| seed, CI skeleton|  | tests, functions  |  | Component tests    |  | Nightly staging run|
+------------------+  +-------------------+  +--------------------+  +--------------------+
 Gate: pipeline       Gate: zero            Gate: all P0 green;     Gate: full suite green
 runs on every push   cross-school leaks    prod deploy now gated   3 nights running
```

RLS tests come before journey tests because a data leak costs more than a broken button.
