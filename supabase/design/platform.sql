-- =====================================================================
-- School platform: full database DESIGN (not applied yet)
-- =====================================================================
-- Built from every page and form in the front-end as of 2026-12-10.
-- Rule used: a table or column exists only if a page creates it, edits it
-- or shows it. Values a page only calculates (attendance %, fee status,
-- days late, read %, trends, KPI tiles, notifications) are NOT stored.
-- No money anywhere: fees are plans, installments, due dates and payment
-- timing only.
--
-- Already live and kept as they are (shown here for completeness, marked KEEP):
--   users (one row per school, id = principal's auth.users.id),
--   periods, holidays, classes, exam_terms, enums month + school_day,
--   RPCs save_calendar / save_timings / save_classes / save_subjects.
--
-- Naming follows the live tables: a school is public.users.id, and
-- child rows point at it through a column called "school".
-- =====================================================================

create extension if not exists vector;   -- AI knowledge vault search

-- ---------------------------------------------------------------------
-- 0. Option sets (enums)
-- ---------------------------------------------------------------------
-- KEEP: month, school_day
create type gender            as enum ('Male', 'Female');
create type guardian_relation as enum ('Father', 'Mother', 'Guardian');
create type teacher_status    as enum ('active', 'inactive');
create type attendance_status as enum ('present', 'absent', 'leave');
create type leave_status      as enum ('Pending', 'Approved', 'Declined');
create type fee_plan          as enum ('monthly', 'biannual', 'annual');
create type payment_kind      as enum ('part', 'final');
create type assessment_kind   as enum ('Quiz', 'Test', 'Homework');
create type notice_audience   as enum ('school', 'staff', 'students', 'classes');
create type notice_category   as enum ('Emergency Alert', 'Holiday / Closure', 'Exam / Academic', 'Administrative / HR', 'Event / Sports', 'General Notice');
create type notice_priority   as enum ('normal', 'important', 'urgent');
create type notice_status     as enum ('published', 'scheduled', 'draft');
create type notice_channel    as enum ('feed', 'banner', 'sms');
create type talent_level      as enum ('beginner', 'intermediate', 'team', 'interschool', 'champion');
create type event_scope       as enum ('School', 'District', 'Regional', 'National');
create type resource_category as enum ('textbook', 'helping', 'past-paper', 'presentation', 'worksheet');
create type resource_ext      as enum ('pdf', 'docx', 'pptx', 'epub');
create type vault_category    as enum ('Textbook', 'Syllabus', 'Handbook', 'Policy');
create type vault_status      as enum ('uploading', 'parsing', 'embedding', 'indexed', 'failed');
create type contact_role      as enum ('Principal', 'Administrator', 'Trustee', 'School Owner', 'Other');

-- ---------------------------------------------------------------------
-- 1. School (KEEP public.users) + two new columns
-- ---------------------------------------------------------------------
-- Live columns: name, principal_name, year_start_month, exam_terms,
-- school_days, start_time, end_time, periods, grades, fee_plans,
-- fee_due_day, defaulter_months, student_attendance_below,
-- class_attendance_below, created_at, updated_at.
-- New: the emergency banner on the Announcements page (now localStorage).
alter table public.users
  add column emergency_message text check (char_length(emergency_message) <= 140),
  add column emergency_presets text[] not null default '{}';

-- KEEP: periods (title, start_time, end_time, user)
-- KEEP: holidays (name, start_date, end_date, user)
-- KEEP: classes (grade, sections text[], subjects text[], user)
-- KEEP: exam_terms (name)

-- ---------------------------------------------------------------------
-- 2. People
-- ---------------------------------------------------------------------
-- Teachers page: Add Teacher form (invite link or full profile).
-- "auth_user" is empty until the teacher accepts the invite / logs in.
-- pending = joined by invite, principal has not assigned classes yet.
create table public.teachers (
  id              uuid primary key default gen_random_uuid(),
  school          uuid not null references public.users(id) on delete cascade,
  auth_user       uuid unique references auth.users(id) on delete set null,
  name            text not null check (char_length(trim(name)) >= 2),
  emp_id          text not null,
  email           text not null,
  phone           text,
  class_teacher_of uuid references public.classes(id) on delete set null,  -- grade
  class_teacher_section text,                                               -- e.g. 'A'
  classes         smallint[] not null default '{}',  -- grades taught as subject teacher
  subjects        text[]     not null default '{}',
  status          teacher_status not null default 'active',
  pending         boolean not null default false,
  joined          date not null default current_date,
  created_at      timestamptz not null default now(),
  unique (school, emp_id),
  unique (school, email)
);

-- Students page: Add Student form (invite link or full profile).
-- roll_no and reg_id are given by the platform, not typed.
create table public.students (
  id                uuid primary key default gen_random_uuid(),
  school            uuid not null references public.users(id) on delete cascade,
  auth_user         uuid unique references auth.users(id) on delete set null,
  name              text not null check (char_length(trim(name)) >= 2),
  email             text not null,
  gender            gender,
  class             uuid references public.classes(id) on delete restrict,  -- grade
  section           text,                                                    -- e.g. 'A'
  roll_no           smallint,
  reg_id            text not null,
  dob               date,
  guardian          text,
  guardian_relation guardian_relation not null default 'Father',
  phone             text,
  address           text,
  pending           boolean not null default false,
  enrolled          date not null default current_date,
  created_at        timestamptz not null default now(),
  unique (school, reg_id),
  unique (class, section, roll_no)
);

-- ---------------------------------------------------------------------
-- 3. Attendance
-- ---------------------------------------------------------------------
-- Teacher: Class Attendance register (Present by default, mark exceptions
-- with a remark). Principal and student read it. Submission time = marked_at.
create table public.student_attendance (
  student    uuid not null references public.students(id) on delete cascade,
  date       date not null,
  status     attendance_status not null,
  remark     text not null default '',
  marked_by  uuid references public.teachers(id) on delete set null,
  marked_at  timestamptz not null default now(),
  primary key (student, date)
);

-- Teacher: My Attendance / Checked in-Checked out switch.
-- Late, absent and minutes late are worked out from check_in vs the school
-- start_time, approved leave and holidays, so they are not stored.
create table public.teacher_attendance (
  teacher    uuid not null references public.teachers(id) on delete cascade,
  date       date not null,
  check_in   time,
  check_out  time,
  note       text,
  primary key (teacher, date),
  check (check_out is null or check_in is null or check_out > check_in)
);

-- Teacher: Leave page sends; principal: Leave Requests approves/declines.
create table public.leave_requests (
  id         uuid primary key default gen_random_uuid(),
  teacher    uuid not null references public.teachers(id) on delete cascade,
  reason     text not null check (char_length(trim(reason)) >= 3),
  from_at    timestamp not null,
  to_at      timestamp not null check (to_at > from_at),
  status     leave_status not null default 'Pending',
  sent_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. Fees (status, dates and timing only; never amounts)
-- ---------------------------------------------------------------------
-- The plan a student is on in each academic year (e.g. '2026-27').
create table public.student_fee_plans (
  student       uuid not null references public.students(id) on delete cascade,
  academic_year text not null check (academic_year ~ '^\d{4}-\d{2}$'),
  plan          fee_plan not null,
  primary key (student, academic_year)
);

-- One installment per month / half-year / year, depending on the plan.
-- remark = the note a teacher leaves on the Class Fees register.
create table public.fee_installments (
  id            uuid primary key default gen_random_uuid(),
  student       uuid not null references public.students(id) on delete cascade,
  academic_year text not null,
  label         text not null,             -- 'October', 'First half', 'Full year'
  months        date[] not null,           -- first day of each month covered
  due           date not null,
  remark        text not null default '',
  unique (student, academic_year, label)
);

-- Each payment event. 'part' keeps the installment open, 'final' clears it.
-- A teacher marking "Paid" on Class Fees records a 'final' payment.
create table public.fee_payments (
  id           uuid primary key default gen_random_uuid(),
  installment  uuid not null references public.fee_installments(id) on delete cascade,
  paid_at      timestamptz not null,
  kind         payment_kind not null,
  recorded_by  uuid references auth.users(id) on delete set null
);

-- ---------------------------------------------------------------------
-- 5. Announcements
-- ---------------------------------------------------------------------
-- Principal composer; students/teachers read in their Notices feed.
-- Teachers send class notices (AI page) only to the students of their own
-- class: audience = 'classes', targets = their section, e.g. '10-A'.
-- targets = grades ('Grade 9') or sections ('10-A'), only when audience = 'classes'.
-- date = publish time, scheduled time, or last edit for drafts.
create table public.notices (
  id          uuid primary key default gen_random_uuid(),
  school      uuid not null references public.users(id) on delete cascade,
  author      uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(trim(title)) >= 4),
  body        text not null,                -- rich-text HTML
  audience    notice_audience not null,
  targets     text[] not null default '{}',
  category    notice_category not null,
  priority    notice_priority not null default 'normal',
  status      notice_status not null default 'draft',
  date        timestamptz not null default now(),
  channels    notice_channel[] not null default '{feed}',
  pinned      boolean not null default false,
  check (audience <> 'classes' or cardinality(targets) >= 1)
);

create table public.notice_attachments (
  id      uuid primary key default gen_random_uuid(),
  notice  uuid not null references public.notices(id) on delete cascade,
  name    text not null,
  size    integer not null,
  path    text not null                    -- storage: notice-files/<school>/<notice>/<name>
);

-- Powers "12/30 Teachers read" and "% students viewed".
create table public.notice_reads (
  notice   uuid not null references public.notices(id) on delete cascade,
  reader   uuid not null references auth.users(id) on delete cascade,
  read_at  timestamptz not null default now(),
  primary key (notice, reader)
);

-- ---------------------------------------------------------------------
-- 6. Teaching: assessments and progress reports
-- ---------------------------------------------------------------------
-- Teacher Create Assessment form = exactly these fields; students see the same.
-- extended_from keeps the first due date when the teacher pushes it later.
create table public.assessments (
  id            uuid primary key default gen_random_uuid(),
  school        uuid not null references public.users(id) on delete cascade,
  teacher       uuid not null references public.teachers(id) on delete cascade,
  class         uuid not null references public.classes(id) on delete cascade,
  section       text not null,
  subject       text not null,
  kind          assessment_kind not null,
  title         text not null check (char_length(trim(title)) >= 1),
  details       text not null,              -- "What to prepare"
  assigned      date not null,
  due           date not null check (due >= assigned),
  extended_from date
);

-- Teacher Reports page; students read their own on Reports.
create table public.progress_reports (
  id          uuid primary key default gen_random_uuid(),
  student     uuid not null references public.students(id) on delete cascade,
  author      uuid not null references public.teachers(id) on delete cascade,
  time_frame  text not null,
  description text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 7. Talents (principal + teacher Endorse form)
-- ---------------------------------------------------------------------
-- One talent record per student; each endorsement adds skills,
-- achievements and a remark, and can raise the level.
create table public.talents (
  id            uuid primary key default gen_random_uuid(),
  student       uuid not null unique references public.students(id) on delete cascade,
  level         talent_level not null,
  primary_skill    text not null,
  primary_category text not null,           -- shown with the skill on talent cards
  primary_role     text not null default ''
);

create table public.talent_skills (
  talent    uuid not null references public.talents(id) on delete cascade,
  skill     text not null,
  category  text not null,
  primary key (talent, skill)
);

-- Achievements typed on the Endorse form; they also make the history timeline.
create table public.talent_achievements (
  id        uuid primary key default gen_random_uuid(),
  talent    uuid not null references public.talents(id) on delete cascade,
  title     text not null,
  date      date not null default current_date,
  scope     event_scope not null default 'School',
  result    text not null,                -- level at the time, e.g. 'Team'
  skill     text not null,
  category  text not null
);

create table public.talent_remarks (
  id        uuid primary key default gen_random_uuid(),
  talent    uuid not null references public.talents(id) on delete cascade,
  by_name   text not null,
  by_role   text not null,
  date      date not null default current_date,
  text      text not null
);

-- ---------------------------------------------------------------------
-- 8. Resources (teacher Resource Hub, student read-only)
-- ---------------------------------------------------------------------
create table public.resource_folders (
  id         uuid primary key default gen_random_uuid(),
  school     uuid not null references public.users(id) on delete cascade,
  parent     uuid references public.resource_folders(id) on delete cascade,
  name       text not null,
  grade      smallint check (grade between 1 and 10),
  subject    text,
  updated_at timestamptz not null default now()
);

create table public.resources (
  id          uuid primary key default gen_random_uuid(),
  school      uuid not null references public.users(id) on delete cascade,
  folder      uuid not null references public.resource_folders(id) on delete cascade,
  title       text not null,
  description text not null default '',
  ext         resource_ext not null,
  size        bigint not null,
  grade       smallint not null check (grade between 1 and 10),
  subject     text not null,
  category    resource_category not null,
  path        text not null,              -- storage: resources/<school>/<id>.<ext>
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 9. AI copilot knowledge vault (principal/teacher AI pages)
-- ---------------------------------------------------------------------
-- Chats are not saved by the UI, so there is no chat table.
create table public.vault_documents (
  id          uuid primary key default gen_random_uuid(),
  school      uuid not null references public.users(id) on delete cascade,
  title       text not null,
  path        text not null,              -- storage: vault/<school>/<id>
  category    vault_category not null,
  subject     text,                       -- null = any subject
  grade       smallint,                   -- null = all grades
  pages       integer not null default 0,
  size        bigint not null,
  status      vault_status not null default 'uploading',
  progress    smallint not null default 0 check (progress between 0 and 100),
  keywords    text[] not null default '{}',
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now()
);

-- Passages the copilot searches and cites (page numbers in the answer).
create table public.vault_passages (
  id        bigserial primary key,
  document  uuid not null references public.vault_documents(id) on delete cascade,
  page      integer not null,
  text      text not null,
  embedding vector(1024)                 -- size depends on the embedding model chosen
);

-- ---------------------------------------------------------------------
-- 10. Public site: Contact Us form (not tied to a school)
-- ---------------------------------------------------------------------
create table public.contact_messages (
  id         uuid primary key default gen_random_uuid(),
  school     text not null,               -- school name as typed
  name       text not null,
  role       contact_role not null,
  email      text not null,
  phone      text not null,
  message    text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 11. Indexes for the lists the pages filter by
-- ---------------------------------------------------------------------
create index on public.teachers (school);
create index on public.students (school, class, section);
create index on public.student_attendance (date);
create index on public.teacher_attendance (date);
create index on public.leave_requests (teacher, status);
create index on public.fee_installments (student, due);
create index on public.fee_payments (installment);
create index on public.notices (school, status, date desc);
create index on public.assessments (class, section, due);
create index on public.progress_reports (student, created_at desc);
create index on public.resources (school, folder);
create index on public.vault_passages using hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------------
-- 12. Who can see what (RLS)
-- ---------------------------------------------------------------------
-- my_school(): the school of whoever is logged in (principal, teacher or student).
create or replace function public.my_school() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select id     from public.users    where id = auth.uid()),
    (select school from public.teachers where auth_user = auth.uid()),
    (select school from public.students where auth_user = auth.uid()))
$$;
create or replace function public.is_principal() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid())
$$;
create or replace function public.my_teacher_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.teachers where auth_user = auth.uid()
$$;
create or replace function public.my_student_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.students where auth_user = auth.uid()
$$;

-- Summary of the policies (written out in full when applied):
--   principal  : full access to every row where school = my_school()
--   teacher    : read school rows; write attendance, class fees, assessments,
--                reports, talents, resources for own classes; own leave and
--                own check-in/out; class notices (audience 'classes') to the
--                students of their own class only, never parents
--   student    : read own row, own attendance, own fee status, own reports,
--                own talent, assessments + notices for own class, resources
--   anonymous  : insert into contact_messages only
-- Storage buckets (private): notice-files, resources, vault.
