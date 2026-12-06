alter table public.portfolio
  add column if not exists attachments jsonb not null default '[]'::jsonb,
  add column if not exists translations jsonb not null default '{}'::jsonb;

alter table public.experience
  add column if not exists sort_order integer not null default 0,
  add column if not exists translations jsonb not null default '{}'::jsonb;

alter table public.services
  add column if not exists translations jsonb not null default '{}'::jsonb;

alter table public.blog_posts
  add column if not exists translations jsonb not null default '{}'::jsonb;

alter table public.software
  add column if not exists translations jsonb not null default '{}'::jsonb;

alter table public.skills
  add column if not exists translations jsonb not null default '{}'::jsonb;

alter table public.social_links
  add column if not exists translations jsonb not null default '{}'::jsonb;
