create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 80),
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.analysis_records (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null,
  source_text text not null check (char_length(source_text) between 5 and 10000),
  result jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists analysis_records_visitor_created_idx
  on public.analysis_records (visitor_id, created_at desc);

create table if not exists public.editorial_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 5 and 180),
  summary text not null check (char_length(summary) between 1 and 2000),
  category text not null,
  image_url text,
  source_url text not null,
  source_name text not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  featured boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or published_at is not null)
);

create index if not exists editorial_posts_publication_idx
  on public.editorial_posts (status, featured desc, published_at desc);

alter table public.profiles enable row level security;
alter table public.analysis_records enable row level security;
alter table public.editorial_posts enable row level security;

revoke all on public.profiles, public.analysis_records, public.editorial_posts from anon, authenticated;
grant all on public.profiles, public.analysis_records, public.editorial_posts to service_role;
