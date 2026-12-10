-- =====================================================================
-- School platform: applies supabase/design/platform.sql to the live
-- project (AI knowledge vault left out on purpose).
-- Run once, after users.sql. Safe to read top to bottom:
--   0. option sets   1. school columns   2. tables   3. helpers
--   4. triggers      5. indexes          6. row level security
--   7. storage buckets
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Option sets (enums). KEEP: month, school_day
-- ---------------------------------------------------------------------
create type public.gender            as enum ('Male', 'Female');
create type public.guardian_relation as enum ('Father', 'Mother', 'Guardian');
create type public.teacher_status    as enum ('active', 'inactive');
create type public.attendance_status as enum ('present', 'absent', 'leave');
create type public.leave_status      as enum ('Pending', 'Approved', 'Declined');
create type public.fee_plan          as enum ('monthly', 'biannual', 'annual');
create type public.payment_kind      as enum ('part', 'final');
create type public.assessment_kind   as enum ('Quiz', 'Test', 'Homework');
create type public.notice_audience   as enum ('school', 'staff', 'students', 'classes');
create type public.notice_category   as enum ('Emergency Alert', 'Holiday / Closure', 'Exam / Academic', 'Administrative / HR', 'Event / Sports', 'General Notice');
create type public.notice_priority   as enum ('normal', 'important', 'urgent');
create type public.notice_status     as enum ('published', 'scheduled', 'draft');
create type public.notice_channel    as enum ('feed', 'banner', 'sms');
create type public.talent_level      as enum ('beginner', 'intermediate', 'team', 'interschool', 'champion');
create type public.event_scope       as enum ('School', 'District', 'Regional', 'National');
create type public.resource_category as enum ('textbook', 'helping', 'past-paper', 'presentation', 'worksheet');
create type public.resource_ext      as enum ('pdf', 'docx', 'pptx', 'epub');
create type public.contact_role      as enum ('Principal', 'Administrator', 'Trustee', 'School Owner', 'Other');

-- ---------------------------------------------------------------------
-- 1. School (public.users): emergency banner
-- ---------------------------------------------------------------------
alter table public.users
  add column emergency_message text check (char_length(emergency_message) <= 140),
  add column emergency_presets text[] not null default '{}';

-- ---------------------------------------------------------------------
-- 3a. Helper: the school of whoever is logged in (needed for defaults)
-- ---------------------------------------------------------------------
-- Defined before the tables so "school" columns can default to it; the
-- teacher/student lookups are added once those tables exist.
create or replace function public.my_school() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.users where id = auth.uid()
$$;

-- ---------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------
create table public.teachers (
  id                    uuid primary key default gen_random_uuid(),
  school                uuid not null default public.my_school() references public.users(id) on delete cascade,
  auth_user             uuid unique references auth.users(id) on delete set null,
  name                  text not null check (char_length(trim(name)) >= 2),
  emp_id                text not null,
  email                 text not null,
  phone                 text,
  class_teacher_of      uuid references public.classes(id) on delete set null,
  class_teacher_section text,
  classes               smallint[] not null default '{}',
  subjects              text[]     not null default '{}',
  status                public.teacher_status not null default 'active',
  pending               boolean not null default false,
  joined                date not null default current_date,
  created_at            timestamptz not null default now(),
  unique (school, emp_id),
  unique (school, email)
);

create table public.students (
  id                uuid primary key default gen_random_uuid(),
  school            uuid not null default public.my_school() references public.users(id) on delete cascade,
  auth_user         uuid unique references auth.users(id) on delete set null,
  name              text not null check (char_length(trim(name)) >= 2),
  email             text not null,
  gender            public.gender,
  class             uuid references public.classes(id) on delete restrict,
  section           text,
  roll_no           smallint,
  reg_id            text not null,
  dob               date,
  guardian          text,
  guardian_relation public.guardian_relation not null default 'Father',
  phone             text,
  address           text,
  pending           boolean not null default false,
  enrolled          date not null default current_date,
  created_at        timestamptz not null default now(),
  unique (school, reg_id),
  unique (class, section, roll_no)
);

create table public.student_attendance (
  student    uuid not null references public.students(id) on delete cascade,
  date       date not null,
  status     public.attendance_status not null,
  remark     text not null default '',
  marked_by  uuid references public.teachers(id) on delete set null,
  marked_at  timestamptz not null default now(),
  primary key (student, date)
);

create table public.teacher_attendance (
  teacher    uuid not null references public.teachers(id) on delete cascade,
  date       date not null,
  check_in   time,
  check_out  time,
  note       text,
  primary key (teacher, date),
  check (check_out is null or check_in is null or check_out > check_in)
);

create table public.leave_requests (
  id       uuid primary key default gen_random_uuid(),
  teacher  uuid not null references public.teachers(id) on delete cascade,
  reason   text not null check (char_length(trim(reason)) >= 3),
  from_at  timestamp not null,
  to_at    timestamp not null check (to_at > from_at),
  status   public.leave_status not null default 'Pending',
  sent_at  timestamptz not null default now()
);

create table public.student_fee_plans (
  student       uuid not null references public.students(id) on delete cascade,
  academic_year text not null check (academic_year ~ '^\d{4}-\d{2}$'),
  plan          public.fee_plan not null,
  primary key (student, academic_year)
);

create table public.fee_installments (
  id            uuid primary key default gen_random_uuid(),
  student       uuid not null references public.students(id) on delete cascade,
  academic_year text not null,
  label         text not null,
  months        date[] not null,
  due           date not null,
  remark        text not null default '',
  unique (student, academic_year, label)
);

create table public.fee_payments (
  id           uuid primary key default gen_random_uuid(),
  installment  uuid not null references public.fee_installments(id) on delete cascade,
  paid_at      timestamptz not null,
  kind         public.payment_kind not null,
  recorded_by  uuid default auth.uid() references auth.users(id) on delete set null
);

create table public.notices (
  id        uuid primary key default gen_random_uuid(),
  school    uuid not null default public.my_school() references public.users(id) on delete cascade,
  author    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title     text not null check (char_length(trim(title)) >= 4),
  body      text not null,
  audience  public.notice_audience not null,
  targets   text[] not null default '{}',
  category  public.notice_category not null,
  priority  public.notice_priority not null default 'normal',
  status    public.notice_status not null default 'draft',
  date      timestamptz not null default now(),
  channels  public.notice_channel[] not null default '{feed}',
  pinned    boolean not null default false,
  check (audience <> 'classes' or cardinality(targets) >= 1)
);

create table public.notice_attachments (
  id      uuid primary key default gen_random_uuid(),
  notice  uuid not null references public.notices(id) on delete cascade,
  name    text not null,
  size    integer not null,
  path    text not null
);

create table public.notice_reads (
  notice   uuid not null references public.notices(id) on delete cascade,
  reader   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  read_at  timestamptz not null default now(),
  primary key (notice, reader)
);

create table public.assessments (
  id            uuid primary key default gen_random_uuid(),
  school        uuid not null default public.my_school() references public.users(id) on delete cascade,
  teacher       uuid not null references public.teachers(id) on delete cascade,
  class         uuid not null references public.classes(id) on delete cascade,
  section       text not null,
  subject       text not null,
  kind          public.assessment_kind not null,
  title         text not null check (char_length(trim(title)) >= 1),
  details       text not null,
  assigned      date not null,
  due           date not null check (due >= assigned),
  extended_from date
);

create table public.progress_reports (
  id          uuid primary key default gen_random_uuid(),
  student     uuid not null references public.students(id) on delete cascade,
  author      uuid not null references public.teachers(id) on delete cascade,
  time_frame  text not null,
  description text not null,
  created_at  timestamptz not null default now()
);

create table public.talents (
  id               uuid primary key default gen_random_uuid(),
  student          uuid not null unique references public.students(id) on delete cascade,
  level            public.talent_level not null,
  primary_skill    text not null,
  primary_category text not null,
  primary_role     text not null default ''
);

create table public.talent_skills (
  talent    uuid not null references public.talents(id) on delete cascade,
  skill     text not null,
  category  text not null,
  primary key (talent, skill)
);

create table public.talent_achievements (
  id        uuid primary key default gen_random_uuid(),
  talent    uuid not null references public.talents(id) on delete cascade,
  title     text not null,
  date      date not null default current_date,
  scope     public.event_scope not null default 'School',
  result    text not null,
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

create table public.resource_folders (
  id         uuid primary key default gen_random_uuid(),
  school     uuid not null default public.my_school() references public.users(id) on delete cascade,
  parent     uuid references public.resource_folders(id) on delete cascade,
  name       text not null,
  grade      smallint check (grade between 1 and 10),
  subject    text,
  updated_at timestamptz not null default now()
);

create table public.resources (
  id          uuid primary key default gen_random_uuid(),
  school      uuid not null default public.my_school() references public.users(id) on delete cascade,
  folder      uuid not null references public.resource_folders(id) on delete cascade,
  title       text not null,
  description text not null default '',
  ext         public.resource_ext not null,
  size        bigint not null,
  grade       smallint not null check (grade between 1 and 10),
  subject     text not null,
  category    public.resource_category not null,
  path        text not null,
  uploaded_by uuid default auth.uid() references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now()
);

create table public.contact_messages (
  id         uuid primary key default gen_random_uuid(),
  school     text not null,
  name       text not null,
  role       public.contact_role not null,
  email      text not null,
  phone      text not null,
  message    text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3b. Helpers: who is logged in, and what they may touch
-- ---------------------------------------------------------------------
create or replace function public.my_school() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select id     from public.users    where id = auth.uid()),
    (select school from public.teachers where auth_user = auth.uid()),
    (select school from public.students where auth_user = auth.uid()))
$$;

create or replace function public.is_principal() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = auth.uid())
$$;

create or replace function public.my_teacher_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.teachers where auth_user = auth.uid()
$$;

create or replace function public.my_student_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.students where auth_user = auth.uid()
$$;

-- Sections a teacher teaches, as '10-A' (sections are stored as full labels): their class-teacher section plus
-- every section of the grades they teach as subject teacher.
create or replace function public.my_sections() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select t.class_teacher_section as x
      from public.teachers t
     where t.auth_user = auth.uid() and t.class_teacher_section is not null
    union
    select s as x
      from public.teachers t
      join public.classes c on c."user" = t.school and c.grade = any (t.classes)
      cross join unnest(c.sections) s
     where t.auth_user = auth.uid()
  ) q
$$;

-- Does the logged-in teacher teach this student?
create or replace function public.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.students s
     where s.id = p_student and s.school = public.my_school()
       and s.section = any (public.my_sections()))
$$;

-- Labels a notice can target that reach the logged-in student: 'Grade 9', '9-B'.
create or replace function public.my_class_labels() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((select array['Grade ' || c.grade, s.section]
                     from public.students s join public.classes c on c.id = s.class
                    where s.auth_user = auth.uid()), '{}')
$$;

-- Academic year label for a date, using the school's start month: '2026-27'.
create or replace function public.academic_year_of(p_school uuid, p_day date) returns text
language sql stable security definer set search_path = '' as $$
  select (y) || '-' || lpad(((y + 1) % 100)::text, 2, '0')
    from (select extract(year from p_day)::int
                 - case when extract(month from p_day) < (
                     select array_position(enum_range(null::public.month), u.year_start_month)
                       from public.users u where u.id = p_school) then 1 else 0 end as y) q
$$;

-- Creates the plan and installments of the current academic year for every
-- student of the logged-in user's school who does not have them yet.
-- The plan carries over from last year; a new student starts on monthly,
-- billed from the month they enrolled.
create or replace function public.ensure_fee_year() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.my_school();
  v_year   text;
  v_start  int;
  v_first  date;
  v_due    smallint;
  r        record;
  v_plan   public.fee_plan;
  g        int;
  v_months date[];
begin
  if v_school is null then return; end if;
  v_year  := public.academic_year_of(v_school, current_date);
  v_start := left(v_year, 4)::int;
  select make_date(v_start, array_position(enum_range(null::public.month), year_start_month), 1), fee_due_day
    into v_first, v_due from public.users where id = v_school;

  for r in select s.id, s.enrolled from public.students s
            where s.school = v_school
              and not exists (select 1 from public.student_fee_plans p where p.student = s.id and p.academic_year = v_year)
  loop
    select plan into v_plan from public.student_fee_plans
     where student = r.id order by academic_year desc limit 1;
    v_plan := coalesce(v_plan, 'monthly');
    insert into public.student_fee_plans (student, academic_year, plan) values (r.id, v_year, v_plan);

    for g in 0 .. case v_plan when 'monthly' then 11 when 'biannual' then 1 else 0 end loop
      -- Monthly installments start from the month the student enrolled.
      continue when v_plan = 'monthly'
        and (v_first + make_interval(months => g))::date < date_trunc('month', r.enrolled)::date;
      select array_agg((v_first + make_interval(months => m))::date order by m) into v_months
        from generate_series(case v_plan when 'monthly' then g when 'biannual' then g * 6 else 0 end,
                             case v_plan when 'monthly' then g when 'biannual' then g * 6 + 5 else 11 end) m;
      insert into public.fee_installments (student, academic_year, label, months, due)
      values (
        r.id, v_year,
        case v_plan
          when 'monthly'  then to_char(v_months[1], 'FMMonth YYYY')
          when 'biannual' then 'Installment ' || (g + 1) || ' (' || to_char(v_months[1], 'Mon') || ' - '
                               || to_char(v_months[array_upper(v_months, 1)], 'Mon') || ' ' || v_year || ')'
          else 'Full Annual ' || v_year
        end,
        v_months,
        v_months[1] + (v_due - 1)
      )
      on conflict do nothing;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------
-- Only a self sign-up (Register School) creates a school. Teacher and
-- student accounts are made by the principal with a role in metadata.
create or replace function public.handle_new_principal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'role', 'principal') <> 'principal' then
    return new;
  end if;
  insert into public.users (id, principal_name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), new.email));
  return new;
end $$;

-- Roll number = next in the section; registration ID = school initials,
-- enrolment year and a running number, e.g. GPS-2026-0007.
create or replace function public.students_number() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_initials text;
begin
  if new.roll_no is null and new.class is not null and new.section is not null then
    select coalesce(max(roll_no), 0) + 1 into new.roll_no
      from public.students where class = new.class and section = new.section;
  end if;
  if new.reg_id is null or new.reg_id = '' then
    select coalesce(nullif(upper(string_agg(left(w, 1), '')), ''), 'SCH') into v_initials
      from unnest(regexp_split_to_array(trim(coalesce((select name from public.users where id = new.school), '')), '\s+')) w
     where w <> '';
    new.reg_id := v_initials || '-' || extract(year from new.enrolled) || '-'
                  || lpad(((select count(*) from public.students where school = new.school) + 1)::text, 4, '0');
  end if;
  return new;
end $$;
create trigger students_number before insert on public.students
  for each row execute function public.students_number();

-- A new roll number when a student moves section.
create or replace function public.students_renumber() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.class, new.section) is distinct from (old.class, old.section) and new.roll_no is not distinct from old.roll_no then
    select coalesce(max(roll_no), 0) + 1 into new.roll_no
      from public.students where class = new.class and section = new.section and id <> new.id;
  end if;
  return new;
end $$;
create trigger students_renumber before update on public.students
  for each row execute function public.students_renumber();

create or replace function public.folders_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.resource_folders set updated_at = now() where id = new.folder;
  return new;
end $$;
create trigger resources_touch_folder after insert or update on public.resources
  for each row execute function public.folders_touch();

-- ---------------------------------------------------------------------
-- 5. Indexes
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

-- ---------------------------------------------------------------------
-- 6. Row level security
-- ---------------------------------------------------------------------
alter table public.teachers            enable row level security;
alter table public.students            enable row level security;
alter table public.student_attendance  enable row level security;
alter table public.teacher_attendance  enable row level security;
alter table public.leave_requests      enable row level security;
alter table public.student_fee_plans   enable row level security;
alter table public.fee_installments    enable row level security;
alter table public.fee_payments        enable row level security;
alter table public.notices             enable row level security;
alter table public.notice_attachments  enable row level security;
alter table public.notice_reads        enable row level security;
alter table public.assessments         enable row level security;
alter table public.progress_reports    enable row level security;
alter table public.talents             enable row level security;
alter table public.talent_skills       enable row level security;
alter table public.talent_achievements enable row level security;
alter table public.talent_remarks      enable row level security;
alter table public.resource_folders    enable row level security;
alter table public.resources           enable row level security;
alter table public.contact_messages    enable row level security;

-- Live tables: teachers and students read their school's settings.
create policy users_member_read    on public.users    for select to authenticated using (id = (select public.my_school()));
create policy classes_member_read  on public.classes  for select to authenticated using ("user" = (select public.my_school()));
create policy periods_member_read  on public.periods  for select to authenticated using ("user" = (select public.my_school()));
create policy holidays_member_read on public.holidays for select to authenticated using ("user" = (select public.my_school()));

-- People
create policy teachers_principal on public.teachers for all to authenticated
  using (school = auth.uid()) with check (school = auth.uid());
create policy teachers_member_read on public.teachers for select to authenticated
  using (school = (select public.my_school()));

create policy students_principal on public.students for all to authenticated
  using (school = auth.uid()) with check (school = auth.uid());
create policy students_teacher_read on public.students for select to authenticated
  using (school = (select public.my_school()) and (select public.my_teacher_id()) is not null);
create policy students_self_read on public.students for select to authenticated
  using (auth_user = auth.uid());

-- Attendance
create policy sa_principal on public.student_attendance for all to authenticated
  using (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()))
  with check (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()));
create policy sa_teacher on public.student_attendance for all to authenticated
  using (public.teaches_student(student)) with check (public.teaches_student(student));
create policy sa_student on public.student_attendance for select to authenticated
  using (student = (select public.my_student_id()));

create policy ta_principal on public.teacher_attendance for select to authenticated
  using (exists (select 1 from public.teachers t where t.id = teacher and t.school = auth.uid()));
create policy ta_self on public.teacher_attendance for all to authenticated
  using (teacher = (select public.my_teacher_id())) with check (teacher = (select public.my_teacher_id()));

create policy leave_principal on public.leave_requests for all to authenticated
  using (exists (select 1 from public.teachers t where t.id = teacher and t.school = auth.uid()))
  with check (exists (select 1 from public.teachers t where t.id = teacher and t.school = auth.uid()));
create policy leave_self_read on public.leave_requests for select to authenticated
  using (teacher = (select public.my_teacher_id()));
create policy leave_self_send on public.leave_requests for insert to authenticated
  with check (teacher = (select public.my_teacher_id()) and status = 'Pending');

-- Fees
create policy plans_principal on public.student_fee_plans for all to authenticated
  using (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()))
  with check (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()));
create policy plans_teacher on public.student_fee_plans for select to authenticated
  using (public.teaches_student(student));
create policy plans_student on public.student_fee_plans for select to authenticated
  using (student = (select public.my_student_id()));

create policy inst_principal on public.fee_installments for all to authenticated
  using (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()))
  with check (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()));
create policy inst_teacher_read on public.fee_installments for select to authenticated
  using (public.teaches_student(student));
create policy inst_teacher_remark on public.fee_installments for update to authenticated
  using (public.teaches_student(student)) with check (public.teaches_student(student));
create policy inst_student on public.fee_installments for select to authenticated
  using (student = (select public.my_student_id()));

create policy pay_principal on public.fee_payments for all to authenticated
  using (exists (select 1 from public.fee_installments i join public.students s on s.id = i.student
                  where i.id = installment and s.school = auth.uid()))
  with check (exists (select 1 from public.fee_installments i join public.students s on s.id = i.student
                  where i.id = installment and s.school = auth.uid()));
create policy pay_teacher on public.fee_payments for all to authenticated
  using (exists (select 1 from public.fee_installments i where i.id = installment and public.teaches_student(i.student)))
  with check (exists (select 1 from public.fee_installments i where i.id = installment and public.teaches_student(i.student)));
create policy pay_student on public.fee_payments for select to authenticated
  using (exists (select 1 from public.fee_installments i where i.id = installment and i.student = (select public.my_student_id())));

-- Announcements
create policy notices_principal on public.notices for all to authenticated
  using (school = auth.uid()) with check (school = auth.uid());
create policy notices_teacher_class on public.notices for all to authenticated
  using (author = auth.uid() and (select public.my_teacher_id()) is not null)
  with check (author = auth.uid() and school = (select public.my_school())
              and audience = 'classes' and targets <@ (select public.my_sections()));
create policy notices_member_read on public.notices for select to authenticated
  using (school = (select public.my_school())
         and (status = 'published' or (status = 'scheduled' and date <= now()))
         and (((select public.my_teacher_id()) is not null and audience in ('school', 'staff'))
           or ((select public.my_student_id()) is not null
               and (audience in ('school', 'students')
                    or (audience = 'classes' and targets && (select public.my_class_labels()))))));

create policy na_principal on public.notice_attachments for all to authenticated
  using (exists (select 1 from public.notices n where n.id = notice and n.school = auth.uid()))
  with check (exists (select 1 from public.notices n where n.id = notice and n.school = auth.uid()));
create policy na_read on public.notice_attachments for select to authenticated
  using (exists (select 1 from public.notices n where n.id = notice));   -- visible notice => its files

create policy nr_self on public.notice_reads for all to authenticated
  using (reader = auth.uid())
  with check (reader = auth.uid() and exists (select 1 from public.notices n where n.id = notice));
create policy nr_principal on public.notice_reads for select to authenticated
  using (exists (select 1 from public.notices n where n.id = notice and n.school = auth.uid()));

-- Teaching
create policy as_principal_read on public.assessments for select to authenticated
  using (school = auth.uid());
create policy as_teacher on public.assessments for all to authenticated
  using (teacher = (select public.my_teacher_id()))
  with check (teacher = (select public.my_teacher_id()) and school = (select public.my_school()));
create policy as_teacher_read on public.assessments for select to authenticated
  using (school = (select public.my_school()) and (select public.my_teacher_id()) is not null);
create policy as_student on public.assessments for select to authenticated
  using (exists (select 1 from public.students s where s.auth_user = auth.uid()
                  and s.class = assessments.class and s.section = assessments.section));

create policy pr_principal_read on public.progress_reports for select to authenticated
  using (exists (select 1 from public.students s where s.id = student and s.school = auth.uid()));
create policy pr_teacher on public.progress_reports for all to authenticated
  using (author = (select public.my_teacher_id()))
  with check (author = (select public.my_teacher_id()) and public.teaches_student(student));
create policy pr_student on public.progress_reports for select to authenticated
  using (student = (select public.my_student_id()));

-- Talents: principal and teachers of the school (Endorse form)
create policy talents_staff on public.talents for all to authenticated
  using (exists (select 1 from public.students s where s.id = student and s.school = (select public.my_school()))
         and ((select public.is_principal()) or public.teaches_student(student)))
  with check (exists (select 1 from public.students s where s.id = student and s.school = (select public.my_school()))
         and ((select public.is_principal()) or public.teaches_student(student)));
create policy talents_staff_read on public.talents for select to authenticated
  using (exists (select 1 from public.students s where s.id = student and s.school = (select public.my_school()))
         and ((select public.is_principal()) or (select public.my_teacher_id()) is not null));

create policy ts_staff on public.talent_skills for all to authenticated
  using (exists (select 1 from public.talents t where t.id = talent))
  with check (exists (select 1 from public.talents t where t.id = talent
                       and ((select public.is_principal()) or public.teaches_student(t.student))));
create policy tach_staff on public.talent_achievements for all to authenticated
  using (exists (select 1 from public.talents t where t.id = talent))
  with check (exists (select 1 from public.talents t where t.id = talent
                       and ((select public.is_principal()) or public.teaches_student(t.student))));
create policy tr_staff on public.talent_remarks for all to authenticated
  using (exists (select 1 from public.talents t where t.id = talent))
  with check (exists (select 1 from public.talents t where t.id = talent
                       and ((select public.is_principal()) or public.teaches_student(t.student))));

-- Resources: teachers manage, everyone in the school reads
create policy rf_read on public.resource_folders for select to authenticated
  using (school = (select public.my_school()));
create policy rf_teacher on public.resource_folders for all to authenticated
  using (school = (select public.my_school()) and (select public.my_teacher_id()) is not null)
  with check (school = (select public.my_school()) and (select public.my_teacher_id()) is not null);
create policy res_read on public.resources for select to authenticated
  using (school = (select public.my_school()));
create policy res_teacher on public.resources for all to authenticated
  using (school = (select public.my_school()) and (select public.my_teacher_id()) is not null)
  with check (school = (select public.my_school()) and (select public.my_teacher_id()) is not null);

-- Public Contact Us form: send only
create policy contact_send on public.contact_messages for insert to anon, authenticated with check (true);

-- ---------------------------------------------------------------------
-- 7. Storage (private buckets; first folder of every path = school id)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values
  ('notice-files', 'notice-files', false),
  ('resources', 'resources', false);

create policy notice_files_read on storage.objects for select to authenticated
  using (bucket_id = 'notice-files' and (storage.foldername(name))[1] = (select public.my_school())::text);
create policy notice_files_principal on storage.objects for all to authenticated
  using (bucket_id = 'notice-files' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'notice-files' and (storage.foldername(name))[1] = auth.uid()::text);

create policy resources_read on storage.objects for select to authenticated
  using (bucket_id = 'resources' and (storage.foldername(name))[1] = (select public.my_school())::text);
create policy resources_teacher on storage.objects for all to authenticated
  using (bucket_id = 'resources' and (storage.foldername(name))[1] = (select public.my_school())::text
         and (select public.my_teacher_id()) is not null)
  with check (bucket_id = 'resources' and (storage.foldername(name))[1] = (select public.my_school())::text
         and (select public.my_teacher_id()) is not null);

commit;

-- Student > My Profile: a student may change only the name on their own record.
create or replace function public.set_my_student_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(p_name)) < 3 then raise exception 'Enter your full name.'; end if;
  update public.students set name = regexp_replace(trim(p_name), '\s+', ' ', 'g') where auth_user = auth.uid();
end $$;
revoke all on function public.set_my_student_name(text) from public, anon;
grant execute on function public.set_my_student_name(text) to authenticated;

-- Fees > Send Defaulter Reminders > "Send to Portal": the reminder shows in the student's portal.
create table public.fee_reminders (
  id         uuid primary key default gen_random_uuid(),
  school     uuid not null default public.my_school() references public.users(id) on delete cascade,
  student    uuid not null references public.students(id) on delete cascade,
  message    text not null,
  created_at timestamptz not null default now()
);
create index on public.fee_reminders (student, created_at desc);
alter table public.fee_reminders enable row level security;
create policy fee_reminders_principal on public.fee_reminders for all to authenticated
  using (school = auth.uid())
  with check (school = auth.uid() and exists (select 1 from public.students s where s.id = student and s.school = auth.uid()));
create policy fee_reminders_student on public.fee_reminders for select to authenticated
  using (student = (select public.my_student_id()));
