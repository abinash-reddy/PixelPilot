-- PixelPilot AI — initial schema
-- Every user-owned table carries user_id and is protected by Row Level Security.
-- Child tables additionally verify that the parent project belongs to the caller.

create extension if not exists "pgcrypto";

-- ── helpers ──────────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ── profiles ─────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── projects ─────────────────────────────────────────────────────────────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  app_type text,
  platform text not null default 'mobile' check (platform in ('mobile', 'tablet', 'desktop')),
  status text not null default 'draft' check (status in ('draft', 'generating', 'ready', 'failed')),
  requirements jsonb,
  critique jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_updated_idx on public.projects (user_id, updated_at desc);
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

-- Ownership check used by child-table policies. SECURITY INVOKER: it runs under
-- the caller's RLS, so it can only ever see the caller's own projects.
create or replace function public.owns_project(p_project_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.user_id = (select auth.uid())
  );
$$;

-- ── prompts ──────────────────────────────────────────────────────────────────
create table public.prompts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('initial', 'refine', 'regenerate', 'add_screen')),
  content text not null check (char_length(content) between 1 and 4000),
  screen_id uuid,
  created_at timestamptz not null default now()
);
create index prompts_project_idx on public.prompts (project_id, created_at desc);
create index prompts_user_idx on public.prompts (user_id);

-- ── ux_plans (one current plan per project; sitemap stored alongside) ─────────
create table public.ux_plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan jsonb not null,
  sitemap jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ux_plans_user_idx on public.ux_plans (user_id);
create trigger ux_plans_updated_at before update on public.ux_plans
  for each row execute function public.set_updated_at();

-- ── design_systems (versioned; exactly one current row per project) ───────────
create table public.design_systems (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version integer not null,
  tokens jsonb not null,
  label text,
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  unique (project_id, version)
);
create unique index design_systems_current_idx on public.design_systems (project_id) where is_current;
create index design_systems_user_idx on public.design_systems (user_id);

-- ── screens ──────────────────────────────────────────────────────────────────
create table public.screens (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug text not null,
  name text not null check (char_length(name) between 1 and 120),
  screen_type text not null default 'generic',
  position integer not null default 0,
  wireframe_spec jsonb,
  spec jsonb,
  status text not null default 'planned' check (status in ('planned', 'wireframe', 'ready', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index screens_project_position_idx on public.screens (project_id, position);
create index screens_user_idx on public.screens (user_id);
create trigger screens_updated_at before update on public.screens
  for each row execute function public.set_updated_at();

alter table public.prompts
  add constraint prompts_screen_fk foreign key (screen_id) references public.screens (id) on delete set null;
create index prompts_screen_idx on public.prompts (screen_id);

-- ── screen_versions ──────────────────────────────────────────────────────────
create table public.screen_versions (
  id uuid primary key default gen_random_uuid(),
  screen_id uuid not null references public.screens (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version integer not null,
  name text not null,
  spec jsonb not null,
  wireframe_spec jsonb,
  label text,
  source text not null check (source in ('generate', 'refine', 'regenerate', 'edit', 'restore', 'duplicate')),
  created_at timestamptz not null default now(),
  unique (screen_id, version)
);
create index screen_versions_screen_idx on public.screen_versions (screen_id, version desc);
create index screen_versions_project_idx on public.screen_versions (project_id);
create index screen_versions_user_idx on public.screen_versions (user_id);

-- ── design_assets ────────────────────────────────────────────────────────────
create table public.design_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prompt text not null,
  prompt_hash text not null,
  aspect_ratio text not null default '4:3',
  storage_path text,
  mime_type text,
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed')),
  error text,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, prompt_hash)
);
create index design_assets_user_idx on public.design_assets (user_id);
create trigger design_assets_updated_at before update on public.design_assets
  for each row execute function public.set_updated_at();

-- ── generation_runs ──────────────────────────────────────────────────────────
create table public.generation_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('generate', 'refine', 'regenerate', 'add_screen', 'critique', 'image')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'cancelled')),
  stages jsonb not null default '[]'::jsonb,
  failed_stage text,
  error text,
  model text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index generation_runs_project_idx on public.generation_runs (project_id, started_at desc);
create index generation_runs_user_started_idx on public.generation_runs (user_id, started_at desc);

-- ── Row Level Security ───────────────────────────────────────────────────────
alter table public.profiles        enable row level security;
alter table public.projects        enable row level security;
alter table public.prompts         enable row level security;
alter table public.ux_plans        enable row level security;
alter table public.design_systems  enable row level security;
alter table public.screens         enable row level security;
alter table public.screen_versions enable row level security;
alter table public.design_assets   enable row level security;
alter table public.generation_runs enable row level security;

create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "projects: read own" on public.projects
  for select to authenticated using (user_id = (select auth.uid()));
create policy "projects: insert own" on public.projects
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "projects: update own" on public.projects
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "projects: delete own" on public.projects
  for delete to authenticated using (user_id = (select auth.uid()));

do $$
declare
  t text;
begin
  foreach t in array array['prompts', 'ux_plans', 'design_systems', 'screens', 'screen_versions', 'design_assets', 'generation_runs']
  loop
    execute format(
      'create policy "%1$s: read own" on public.%1$I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "%1$s: insert own" on public.%1$I for insert to authenticated with check (user_id = (select auth.uid()) and public.owns_project(project_id))', t);
    execute format(
      'create policy "%1$s: update own" on public.%1$I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.owns_project(project_id))', t);
    execute format(
      'create policy "%1$s: delete own" on public.%1$I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end;
$$;

-- No access for anonymous visitors.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, delete on public.profiles from authenticated;

-- ── Storage: private bucket, objects live under <user_id>/<project_id>/… ─────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('design-assets', 'design-assets', false, 10485760, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "design-assets: read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'design-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "design-assets: insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'design-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "design-assets: update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'design-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'design-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "design-assets: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'design-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
