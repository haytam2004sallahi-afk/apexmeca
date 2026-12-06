-- ============================================================
-- Apex Meca - Supabase schema
-- Idempotent migration: safe to run repeatedly.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- portfolio ----------
create table if not exists public.portfolio (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null,
  image_url text,
  video_url text,
  model_url text,
  document_url text,
  material text,
  software text,
  manufacturing_method text,
  file_type text,
  allow_download boolean not null default false,
  media_type text not null default 'image',
  description text,
  image_urls jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  translations jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.portfolio add column if not exists model_url text;
alter table public.portfolio add column if not exists primary_image_url text;
alter table public.portfolio add column if not exists gallery_images text[] not null default '{}';
alter table public.portfolio add column if not exists model_3d_url text;
alter table public.portfolio add column if not exists client_name text;
alter table public.portfolio add column if not exists project_date date;
alter table public.portfolio add column if not exists is_featured boolean not null default false;
alter table public.portfolio add column if not exists document_url text;
alter table public.portfolio add column if not exists material text;
alter table public.portfolio add column if not exists software text;
alter table public.portfolio add column if not exists manufacturing_method text;
alter table public.portfolio add column if not exists file_type text;
alter table public.portfolio add column if not exists allow_download boolean not null default false;
alter table public.portfolio add column if not exists media_type text not null default 'image';
alter table public.portfolio add column if not exists image_urls jsonb not null default '[]'::jsonb;
alter table public.portfolio add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.portfolio add column if not exists translations jsonb not null default '{}'::jsonb;
alter table public.portfolio add column if not exists tags text[] not null default '{}';
alter table public.portfolio add column if not exists sort_order integer not null default 0;
update public.portfolio
set primary_image_url = coalesce(primary_image_url, image_url, image_urls ->> 0),
    model_3d_url = coalesce(model_3d_url, model_url),
    gallery_images = case
      when cardinality(gallery_images) > 0 then gallery_images
      when jsonb_typeof(image_urls) = 'array' then array(
        select value
        from jsonb_array_elements_text(image_urls) with ordinality as image(value, position)
        where position > 1
      )
      else '{}'::text[]
    end;
alter table public.portfolio drop constraint if exists portfolio_category_check;
alter table public.portfolio add constraint portfolio_category_check
  check (category in ('3D Models', 'Surfacing', 'Sheet Metal', 'Videos', 'Documents'));
alter table public.portfolio enable row level security;

create index if not exists portfolio_created_at_idx on public.portfolio (created_at desc);
create index if not exists portfolio_category_idx on public.portfolio (category, sort_order);

-- ---------- services ----------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  title text not null,
  description text,
  tags text[] not null default '{}',
  translations jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.services enable row level security;
alter table public.services add column if not exists translations jsonb not null default '{}'::jsonb;
create index if not exists services_sort_order_idx on public.services (sort_order, created_at);

-- ---------- software ----------
create table if not exists public.software (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  status text not null default 'active',
  sort_order integer not null default 0,
  translations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.software enable row level security;
alter table public.software add column if not exists translations jsonb not null default '{}'::jsonb;
create index if not exists software_sort_order_idx on public.software (sort_order, created_at);

-- ---------- social links ----------
create table if not exists public.social_links (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  label text not null,
  url text,
  subtext text,
  sort_order integer not null default 0,
  translations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.social_links enable row level security;
alter table public.social_links add column if not exists translations jsonb not null default '{}'::jsonb;
create index if not exists social_links_sort_order_idx on public.social_links (sort_order, created_at);

-- ---------- experience and skills ----------
create table if not exists public.experience (
  id uuid primary key default gen_random_uuid(),
  year text not null,
  title text not null,
  type text not null default 'experience',
  description text,
  sort_order integer not null default 0,
  translations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.experience add column if not exists sort_order integer not null default 0;
alter table public.experience add column if not exists translations jsonb not null default '{}'::jsonb;
alter table public.experience enable row level security;
create index if not exists experience_sort_order_idx on public.experience (sort_order desc, year desc);

create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  logo_url text,
  translations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.skills add column if not exists translations jsonb not null default '{}'::jsonb;
alter table public.skills enable row level security;
create index if not exists skills_name_idx on public.skills (name);

-- ---------- blog posts ----------
create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text unique not null,
  published_at timestamptz not null default now(),
  tags text[] not null default '{}',
  excerpt text,
  cover_image text,
  content text not null default '',
  translations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.blog_posts add column if not exists translations jsonb not null default '{}'::jsonb;
alter table public.blog_posts enable row level security;
create index if not exists blog_posts_published_at_idx on public.blog_posts (published_at desc);

drop policy if exists "Public can read blog posts" on public.blog_posts;
create policy "Public can read blog posts"
  on public.blog_posts for select using (true);

drop policy if exists "Authenticated users can write blog posts" on public.blog_posts;
create policy "Authenticated users can write blog posts"
  on public.blog_posts for all to authenticated using (true) with check (true);

-- ---------- site settings ----------
create table if not exists public.site_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;

-- ---------- contact messages ----------
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  message text not null,
  created_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
create index if not exists contact_messages_created_at_idx on public.contact_messages (created_at desc);

-- ---------- analytics ----------
create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  target text,
  path text,
  created_at timestamptz not null default now()
);
alter table public.analytics_events enable row level security;
create index if not exists analytics_events_type_idx on public.analytics_events (event_type, created_at desc);
create index if not exists analytics_events_created_at_idx on public.analytics_events (created_at desc);

-- ---------- public read policies ----------
drop policy if exists "Public can read portfolio items" on public.portfolio;
create policy "Public can read portfolio items"
  on public.portfolio for select using (true);

drop policy if exists "Public can read services" on public.services;
create policy "Public can read services"
  on public.services for select using (true);

drop policy if exists "Public can read software" on public.software;
create policy "Public can read software"
  on public.software for select using (true);

drop policy if exists "Public can read social links" on public.social_links;
create policy "Public can read social links"
  on public.social_links for select using (true);

drop policy if exists "Public can read experience" on public.experience;
create policy "Public can read experience"
  on public.experience for select using (true);

drop policy if exists "Public can read skills" on public.skills;
create policy "Public can read skills"
  on public.skills for select using (true);

drop policy if exists "Public can read site settings" on public.site_settings;
create policy "Public can read site settings"
  on public.site_settings for select using (true);

-- ---------- authenticated CMS write policies ----------
drop policy if exists "Authenticated users can insert portfolio items" on public.portfolio;
create policy "Authenticated users can insert portfolio items"
  on public.portfolio for insert to authenticated with check (true);

drop policy if exists "Authenticated users can update portfolio items" on public.portfolio;
create policy "Authenticated users can update portfolio items"
  on public.portfolio for update to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can delete portfolio items" on public.portfolio;
create policy "Authenticated users can delete portfolio items"
  on public.portfolio for delete to authenticated using (true);

drop policy if exists "Authenticated users can write services" on public.services;
create policy "Authenticated users can write services"
  on public.services for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can write software" on public.software;
create policy "Authenticated users can write software"
  on public.software for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can write social links" on public.social_links;
create policy "Authenticated users can write social links"
  on public.social_links for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can write experience" on public.experience;
create policy "Authenticated users can write experience"
  on public.experience for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can write skills" on public.skills;
create policy "Authenticated users can write skills"
  on public.skills for all to authenticated using (true) with check (true);

drop policy if exists "Authenticated users can write site settings" on public.site_settings;
create policy "Authenticated users can write site settings"
  on public.site_settings for all to authenticated using (true) with check (true);

-- ---------- contact and analytics policies ----------
drop policy if exists "Anyone can submit a contact message" on public.contact_messages;
create policy "Anyone can submit a contact message"
  on public.contact_messages for insert to anon, authenticated with check (true);

drop policy if exists "Authenticated users can read contact messages" on public.contact_messages;
create policy "Authenticated users can read contact messages"
  on public.contact_messages for select to authenticated using (true);

drop policy if exists "Anyone can record analytics" on public.analytics_events;
create policy "Anyone can record analytics"
  on public.analytics_events for insert to anon, authenticated with check (true);

drop policy if exists "Authenticated users can read analytics" on public.analytics_events;
create policy "Authenticated users can read analytics"
  on public.analytics_events for select to authenticated using (true);

-- ---------- storage ----------
insert into storage.buckets (id, name, public)
values ('portfolio', 'portfolio', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Public can view portfolio images" on storage.objects;
create policy "Public can view portfolio images"
  on storage.objects for select using (bucket_id = 'portfolio');

drop policy if exists "Authenticated users can upload portfolio images" on storage.objects;
create policy "Authenticated users can upload portfolio images"
  on storage.objects for insert to authenticated with check (bucket_id = 'portfolio');

drop policy if exists "Authenticated users can update portfolio images" on storage.objects;
create policy "Authenticated users can update portfolio images"
  on storage.objects for update to authenticated using (bucket_id = 'portfolio') with check (bucket_id = 'portfolio');

drop policy if exists "Authenticated users can delete portfolio images" on storage.objects;
create policy "Authenticated users can delete portfolio images"
  on storage.objects for delete to authenticated using (bucket_id = 'portfolio');

-- ---------- default CMS content ----------
insert into public.services (code, title, description, tags, status, sort_order)
select code, title, description, tags, status, sort_order
from (values
  ('CAD', 'Mechanical CAD Modeling', 'Precision 3D modeling, complex surfacing and sheet-metal design in SolidWorks.', array['3D Modeling','Surfacing','Sheet Metal'], 'active', 10),
  ('CAM', 'CAM Programming', 'Toolpath generation and machining strategy for CNC production.', array['Mastercam','ESPRIT','Toolpaths'], 'soon', 20),
  ('FEA', 'Finite Element Analysis', 'Structural simulation to validate part strength and fatigue life.', array['Static Stress','Fatigue','Optimization'], 'soon', 30),
  ('CFD', 'Computational Fluid Dynamics', 'Flow and thermal simulation for parts and assemblies.', array['Flow Analysis','Thermal','Aerodynamics'], 'soon', 40)
) as defaults(code, title, description, tags, status, sort_order)
where not exists (select 1 from public.services);

insert into public.software (name, logo_url, status, sort_order)
select name, logo_url, status, sort_order
from (values
  ('SolidWorks', '/assets/logos/logo-solidworks.jpg', 'active', 10),
  ('CATIA', '/assets/logos/logo-catia.png', 'soon', 20),
  ('Mastercam', '/assets/logos/logo-mastercam.png', 'soon', 30),
  ('ESPRIT', '/assets/logos/logo-esprit.png', 'soon', 40)
) as defaults(name, logo_url, status, sort_order)
where not exists (select 1 from public.software);

insert into public.social_links (slug, label, url, subtext, sort_order)
select slug, label, url, subtext, sort_order
from (values
  ('email', 'Email', 'mailto:sallahi.haytam.officiel@gmail.com', '', 10),
  ('whatsapp', 'WhatsApp', 'https://wa.me/212681368537', '', 20),
  ('linkedin', 'LinkedIn', 'https://www.linkedin.com/in/haytam-sallahi-6440b5376/', '', 30),
  ('behance', 'Behance', 'https://www.behance.net/SallahiHaytam', '', 40),
  ('facebook', 'Facebook', 'https://www.facebook.com/apexmeca', '', 50),
  ('fiverr', 'Fiverr', 'https://www.fiverr.com/mega_craft_3d/buying?source=avatar_menu_profile', '', 60)
) as defaults(slug, label, url, subtext, sort_order)
where not exists (select 1 from public.social_links);

insert into public.experience (year, title, type, description, sort_order)
select year, title, type, description, sort_order
from (values
  ('2025 - Present', 'Régleur Machine CNC | AHG ATELIERS DE LA HAUTE GARONNE', 'experience', 'Setting up CNC machines, mounting tools, setting origins, reading technical drawings, and quality control.', 50),
  ('March 2025', 'Opérateur Machine CNC | USINAGE SKHIRAT', 'internship', 'Loading and unloading CNC machining centers, monitoring series production.', 40),
  ('June 2024', 'Opérateur en Usinage Conventionnel | AT Metal Temara', 'internship', 'Conventional machining of single parts, manual machining operations, and dimensional inspection.', 30),
  ('2023 - 2025', 'Diplôme de TS en Génie Mécanique | ISTA Yacoub El Mansour, Rabat', 'education', 'Grade: 16.46/20.', 20),
  ('2022 - 2023', 'Baccalauréat en Sciences Physiques | Lycée Mers El Kheir, Temara', 'education', null, 10)
) as defaults(year, title, type, description, sort_order)
where not exists (select 1 from public.experience);

update public.services as service
set translations = coalesce(service.translations, '{}'::jsonb) || jsonb_build_object(
  'fr',
  coalesce(service.translations->'fr', '{}'::jsonb) || jsonb_build_object(
    'title', coalesce(nullif(service.translations #>> '{fr,title}', ''), defaults.title),
    'description', coalesce(nullif(service.translations #>> '{fr,description}', ''), defaults.description),
    'tags', coalesce(nullif(service.translations #> '{fr,tags}', 'null'::jsonb), defaults.tags)
  )
)
from (values
  ('CAD', 'Modélisation CAO mécanique', 'Modélisation 3D de précision, surfaces complexes et conception de tôlerie sur SolidWorks.', '["Modélisation 3D","Surfaces","Tôlerie"]'::jsonb),
  ('CAM', 'Programmation FAO', 'Génération de parcours d’outils et stratégies d’usinage pour la production CNC, avec Mastercam et ESPRIT.', '["Mastercam","ESPRIT","Parcours d’outils"]'::jsonb),
  ('FEA', 'Analyse par éléments finis', 'Simulation structurelle pour valider la résistance, la rigidité et la durée de vie en fatigue des pièces.', '["Contraintes statiques","Fatigue","Optimisation"]'::jsonb),
  ('CFD', 'Mécanique des fluides numérique', 'Simulation des écoulements et des transferts thermiques pour les pièces et assemblages.', '["Écoulements","Thermique","Aérodynamique"]'::jsonb)
) as defaults(code, title, description, tags)
where service.code = defaults.code;

update public.experience as entry
set translations = coalesce(entry.translations, '{}'::jsonb) || jsonb_build_object(
  'fr',
  coalesce(entry.translations->'fr', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'year', coalesce(nullif(entry.translations #>> '{fr,year}', ''), defaults.year),
    'title', coalesce(nullif(entry.translations #>> '{fr,title}', ''), defaults.title),
    'description', coalesce(nullif(entry.translations #>> '{fr,description}', ''), defaults.description)
  ))
)
from (values
  ('2025 - Present', 'Régleur Machine CNC | AHG ATELIERS DE LA HAUTE GARONNE', '2025 - Aujourd’hui', 'Régleur de machines CNC | AHG ATELIERS DE LA HAUTE GARONNE', 'Préparation des machines CNC, montage des outils, réglage des origines, lecture de plans techniques et contrôle qualité.'),
  ('March 2025', 'Opérateur Machine CNC | USINAGE SKHIRAT', 'Mars 2025', 'Opérateur machine CNC | USINAGE SKHIRAT', 'Chargement et déchargement des centres d’usinage CNC et suivi de la production en série.'),
  ('June 2024', 'Opérateur en Usinage Conventionnel | AT Metal Temara', 'Juin 2024', 'Opérateur en usinage conventionnel | AT Metal Temara', 'Usinage conventionnel de pièces unitaires, opérations manuelles et contrôle dimensionnel.'),
  ('2023 - 2025', 'Diplôme de TS en Génie Mécanique | ISTA Yacoub El Mansour, Rabat', '2023 - 2025', 'Diplôme de technicien spécialisé en génie mécanique | ISTA Yacoub El Mansour, Rabat', 'Note : 16,46/20.'),
  ('2022 - 2023', 'Baccalauréat en Sciences Physiques | Lycée Mers El Kheir, Temara', '2022 - 2023', 'Baccalauréat en sciences physiques | Lycée Mers El Kheir, Temara', null)
) as defaults(year, title, fr_year, fr_title, fr_description)
where entry.year = defaults.year and entry.title = defaults.title;

-- Create the admin user manually in Supabase Authentication. Do not enable public sign-ups.
