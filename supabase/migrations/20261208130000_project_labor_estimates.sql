-- Role-based labor estimates for a project or change order.
-- Rates are snapshotted on each line so a later rate-card change does not rewrite old jobs.
-- Markup percent follows the office sheet: 150 means the client rate is 2.5× cost.

alter table public.company_settings
  add column if not exists labor_rates jsonb not null default '[]'::jsonb;

create table if not exists public.project_labor_estimates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  role text not null,
  hours numeric not null default 0 check (hours >= 0),
  cost_rate numeric not null default 0 check (cost_rate >= 0),
  markup_percent numeric not null default 150,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint project_labor_estimates_role_not_empty check (char_length(trim(role)) > 0)
);

create unique index if not exists project_labor_estimates_role_idx
  on public.project_labor_estimates (project_id, lower(role));

create index if not exists project_labor_estimates_project_idx
  on public.project_labor_estimates (project_id, sort_order);

drop trigger if exists project_labor_estimates_updated_at on public.project_labor_estimates;
create trigger project_labor_estimates_updated_at
  before update on public.project_labor_estimates
  for each row execute function public.set_updated_at();

alter table public.project_labor_estimates enable row level security;

drop policy if exists "project_labor_estimates_select" on public.project_labor_estimates;
drop policy if exists "project_labor_estimates_write" on public.project_labor_estimates;

create policy "project_labor_estimates_select" on public.project_labor_estimates
  for select to authenticated
  using ((select public.is_office_user()));

create policy "project_labor_estimates_write" on public.project_labor_estimates
  for all to authenticated
  using ((select public.is_office_user()))
  with check ((select public.is_office_user()));

grant select, insert, update, delete on public.project_labor_estimates to authenticated;
