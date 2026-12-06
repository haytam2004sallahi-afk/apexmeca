create table if not exists public.site_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

drop policy if exists "Public can read site settings" on public.site_settings;
create policy "Public can read site settings"
  on public.site_settings for select using (true);

drop policy if exists "Authenticated users can write site settings" on public.site_settings;
create policy "Authenticated users can write site settings"
  on public.site_settings for all to authenticated using (true) with check (true);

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
  ('2025 - Present', 'Régleur de machines CNC | AHG ATELIERS DE LA HAUTE GARONNE', '2025 - Aujourd’hui', 'Régleur de machines CNC | AHG ATELIERS DE LA HAUTE GARONNE', 'Préparation des machines CNC, montage des outils, réglage des origines, lecture de plans techniques et contrôle qualité.'),
  ('March 2025', 'Opérateur Machine CNC | USINAGE SKHIRAT', 'Mars 2025', 'Opérateur machine CNC | USINAGE SKHIRAT', 'Chargement et déchargement des centres d’usinage CNC et suivi de la production en série.'),
  ('June 2024', 'Opérateur en Usinage Conventionnel | AT Metal Temara', 'Juin 2024', 'Opérateur en usinage conventionnel | AT Metal Temara', 'Usinage conventionnel de pièces unitaires, opérations manuelles et contrôle dimensionnel.'),
  ('2023 - 2025', 'Diplôme de TS en Génie Mécanique | ISTA Yacoub El Mansour, Rabat', '2023 - 2025', 'Diplôme de technicien spécialisé en génie mécanique | ISTA Yacoub El Mansour, Rabat', 'Note : 16,46/20.'),
  ('2022 - 2023', 'Baccalauréat en Sciences Physiques | Lycée Mers El Kheir, Temara', '2022 - 2023', 'Baccalauréat en sciences physiques | Lycée Mers El Kheir, Temara', null)
) as defaults(year, title, fr_year, fr_title, fr_description)
where entry.year = defaults.year and entry.title = defaults.title;

update public.experience as entry
set translations = coalesce(entry.translations, '{}'::jsonb) || jsonb_build_object(
  'fr',
  coalesce(entry.translations->'fr', '{}'::jsonb) || jsonb_build_object(
    'year', coalesce(nullif(entry.translations #>> '{fr,year}', ''), '2026 - Aujourd’hui'),
    'title', coalesce(nullif(entry.translations #>> '{fr,title}', ''), 'Opérateur-régleur de machines CNC | Tecalemit Aerospace'),
    'description', coalesce(nullif(entry.translations #>> '{fr,description}', ''), 'Réglage et conduite de tours CNC de 2 à 5 axes, montage des outils, réglage des origines, lecture de plans techniques aéronautiques et contrôle qualité dimensionnel.')
  )
)
where entry.year = '2026 - Present'
  and entry.title = 'Operateur Régleur Machine CNC | Tecalemit Aerospace';

update public.experience as entry
set translations = coalesce(entry.translations, '{}'::jsonb) || jsonb_build_object(
  'fr',
  coalesce(entry.translations->'fr', '{}'::jsonb) || jsonb_build_object(
    'year', coalesce(nullif(entry.translations #>> '{fr,year}', ''), '2025 - 2026'),
    'title', coalesce(nullif(entry.translations #>> '{fr,title}', ''), 'Régleur de machines CNC | AHG ATELIERS DE LA HAUTE GARONNE'),
    'description', coalesce(nullif(entry.translations #>> '{fr,description}', ''), 'Réglage des machines CNC, montage des outils, réglage des origines, lecture de plans techniques et contrôle qualité.')
  )
)
where entry.year = '2025 - 2026'
  and entry.title = 'Régleur Machine CNC | AHG ATELIERS DE LA HAUTE GARONNE';
