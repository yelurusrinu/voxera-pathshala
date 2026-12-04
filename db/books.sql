create table if not exists books (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id) <= 60),
  ncert_code text check (ncert_code ~ '^[a-z0-9]+$'),
  title text not null check (length(title) between 1 and 300),
  title_hi text check (length(title_hi) <= 300),
  author text not null default '' check (length(author) <= 300),
  subject text check (length(subject) <= 100),
  grade int check (grade between 1 and 12),
  medium text not null check (length(medium) between 1 and 60),
  lang text check (lang ~ '^[a-z]{2,3}$'),
  kind text not null default 'story' check (kind in ('story', 'textbook')),
  owner text references "user"(id) on delete cascade,
  chapters int not null default 0 check (chapters >= 0),
  complete boolean not null default true,
  chapter_files int[] check (chapter_files is null or (cardinality(chapter_files) = chapters and 0 < all(chapter_files))),
  source text not null check (source in ('ncert', 'upload')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ncert_code is null or id = 'ncert-' || ncert_code),
  check ((source = 'ncert') = (ncert_code is not null)),
  check ((ncert_code is null) <> (owner is null))
);

create index if not exists books_grade_idx on books (grade);
create index if not exists books_subject_idx on books (subject);
create index if not exists books_medium_idx on books (medium);
create index if not exists books_owner_idx on books (owner) where owner is not null;

create table if not exists chapters (
  book_id text not null references books(id) on delete cascade,
  n int not null check (n >= 0),
  number int not null check (number >= 1),
  title text,
  text text not null,
  primary key (book_id, n),
  unique (book_id, number)
);
