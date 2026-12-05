create table if not exists user_state (
  user_id text not null references "user"(id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table if not exists usage (
  user_id text not null references "user"(id) on delete cascade,
  day date not null,
  kind text not null,
  count integer not null default 0,
  primary key (user_id, day, kind)
);

create table if not exists classes (
  id text primary key,
  teacher_id text not null references "user"(id) on delete cascade,
  name text not null,
  grade integer not null check (grade between 6 and 12),
  subject text,
  code text not null unique check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  created_at timestamptz not null default now(),
  archived boolean not null default false
);
create index if not exists classes_teacher_idx on classes (teacher_id);

create table if not exists class_members (
  class_id text not null references classes(id) on delete cascade,
  user_id text not null references "user"(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index if not exists class_members_user_idx on class_members (user_id);

create table if not exists assignments (
  id text primary key,
  class_id text not null references classes(id) on delete cascade,
  book_id text not null,
  lesson integer not null check (lesson >= 0),
  kind text not null check (kind in ('read', 'teach', 'quiz')),
  unit_id text,
  title text not null,
  due_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists assignments_class_idx on assignments (class_id, created_at);

create table if not exists class_notes (
  id text primary key,
  class_id text not null references classes(id) on delete cascade,
  book_id text not null,
  lesson integer not null check (lesson >= 0),
  text text not null check (length(text) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists class_notes_lesson_idx on class_notes (class_id, book_id, lesson);

-- Failed class-code joins only; ip is a salted hash. Rows older than a day are pruned on insert.
create table if not exists join_attempts (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  ip text,
  at timestamptz not null default now()
);
create index if not exists join_attempts_at_idx on join_attempts (at);
create index if not exists join_attempts_user_idx on join_attempts (user_id, at);
create index if not exists join_attempts_ip_idx on join_attempts (ip, at) where ip is not null;

-- Students control their own user_state values; one malformed row must not break their teacher's progress page.
create or replace function try_jsonb(t text) returns jsonb language plpgsql immutable as $$
begin
  return t::jsonb;
exception when others then
  return null;
end;
$$;

-- v6: separate student and teacher apps.
create or replace function add_check(tbl text, name text, expr text) returns void language plpgsql as $$
begin
  if not exists (select 1 from pg_constraint where conname = name) then
    execute format('alter table %s add constraint %I check (%s)', tbl, name, expr);
  end if;
end;
$$;

select add_check('"user"', 'user_role_check', $c$role is null or role in ('student', 'teacher')$c$);
select add_check('"user"', 'user_teacher_status_check', $c$teacher_status is null or teacher_status in ('active', 'blocked')$c$);
select add_check('"user"', 'user_school_check', $c$school is null or length(school) <= 120$c$);
select add_check('"user"', 'user_subjects_check', $c$subjects is null or length(subjects) <= 200$c$);
create index if not exists user_teacher_idx on "user" (role, "createdAt") where role = 'teacher';

alter table classes add column if not exists book_ids text[] not null default '{}';
select add_check('classes', 'classes_book_ids_check', 'cardinality(book_ids) <= 3');

create table if not exists announcements (
  id text primary key,
  class_id text not null references classes(id) on delete cascade,
  text text not null check (length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists announcements_class_idx on announcements (class_id, created_at desc);

create table if not exists progress (
  user_id text not null references "user"(id) on delete cascade,
  book_id text not null check (length(book_id) <= 120),
  chapter integer not null check (chapter between 0 and 999),
  furthest integer not null default 0 check (furthest between 0 and 100000),
  finished boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id, chapter)
);

create table if not exists test_attempts (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  book_id text not null check (length(book_id) <= 120),
  chapter integer check (chapter between 0 and 999),
  kind text not null check (kind in ('quiz', 'test')),
  status text not null default 'in_progress' check (status in ('in_progress', 'done')),
  items jsonb not null,
  answers jsonb not null default '[]',
  score integer check (score >= 0),
  total integer check (total between 0 and 1000),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check (score is null or total is null or score <= total)
);
alter table test_attempts drop constraint if exists test_attempts_status_check;
alter table test_attempts add constraint test_attempts_status_check check (status in ('in_progress', 'done', 'abandoned'));
create index if not exists test_attempts_user_idx on test_attempts (user_id, book_id, started_at desc);

create table if not exists doubts (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  book_id text not null check (length(book_id) <= 120),
  chapter integer not null check (chapter between 0 and 999),
  source text not null check (source in ('lesson', 'test')),
  question text not null check (length(question) between 1 and 1000),
  answer text check (length(answer) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists doubts_user_idx on doubts (user_id, book_id, created_at desc);

create table if not exists teach_done (
  user_id text not null references "user"(id) on delete cascade,
  book_id text not null check (length(book_id) <= 120),
  chapter integer not null check (chapter between 0 and 999),
  unit_id text not null check (length(unit_id) between 1 and 80),
  done_at timestamptz not null default now(),
  primary key (user_id, book_id, chapter, unit_id)
);

-- No foreign keys: the record of who reset or blocked whom must outlive deleted accounts.
create table if not exists audit_log (
  id bigserial primary key,
  actor_id text not null,
  action text not null,
  target_id text,
  detail jsonb,
  at timestamptz not null default now()
);
create index if not exists audit_log_target_idx on audit_log (target_id, at);

-- v9: scope teacher reads by when a book joined the class; personal notes; login lockout.
alter table progress add column if not exists created_at timestamptz;
update progress set created_at = updated_at where created_at is null;
alter table progress alter column created_at set default now();
alter table progress alter column created_at set not null;

create table if not exists class_books (
  class_id text not null references classes(id) on delete cascade,
  book_id text not null check (length(book_id) between 1 and 120),
  added_at timestamptz not null default now(),
  primary key (class_id, book_id)
);
insert into class_books (class_id, book_id, added_at)
  select c.id, b, c.created_at from classes c cross join unnest(c.book_ids) as b
  on conflict do nothing;

create table if not exists notes (
  id uuid primary key,
  user_id text not null references "user"(id) on delete cascade,
  book_id text not null check (length(book_id) between 1 and 120),
  lesson integer not null check (lesson between 0 and 999),
  page integer check (page between 0 and 100000),
  quote text check (length(quote) between 1 and 1000),
  text text not null check (length(text) <= 4000),
  type text not null default 'note' check (type in ('important', 'formula', 'doubt', 'exam', 'note')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(text) > 0 or quote is not null)
);
create index if not exists notes_user_book_idx on notes (user_id, book_id, created_at desc);

-- key is an HMAC of the username or email, never the plain value.
create table if not exists login_failures (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists login_failures_key_idx on login_failures (key, at);
create index if not exists login_failures_at_idx on login_failures (at);

-- v10: a class can end on a date; ended classes stay readable to members.
alter table classes add column if not exists ends_on date;

-- v11: last charged voice session per user; resumed sessions within 30 minutes are free.
create table if not exists voice_charges (
  user_id text primary key references "user"(id) on delete cascade,
  charged_at timestamptz not null
);
