import './style.css';

import { initSmoothScroll } from './lib/lenis.js';
import { initNav } from './components/nav.js';
import { initHeroIntro, initScrollReveals } from './components/animations.js';
import { initPortfolio } from './components/portfolio.js';
import { initContactForm } from './components/contactForm.js';
import { DEFAULT_HERO_MODEL_URL, HeroScene } from './three/hero-scene.js';
import { getLocalizedContent } from './data/content.js';
import { supabase } from './lib/supabaseClient.js';
import { localizeFields } from './lib/localization.js';

function getNestedValue(object, path) {
  return path.split('.').reduce((value, key) => value?.[key], object);
}

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

function safeResourceUrl(value) {
  const url = String(value ?? '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    return ['http:', 'https:'].includes(parsed.protocol) ? url : '';
  } catch {
    return '';
  }
}

function safeLinkUrl(value) {
  const url = String(value ?? '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol) ? url : '';
  } catch {
    return '';
  }
}

function renderTranslations(translations, locale) {
  document.documentElement.lang = locale;
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const value = getNestedValue(translations, element.dataset.i18n);
    if (value) element.textContent = value;
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    const value = getNestedValue(translations, element.dataset.i18nAriaLabel);
    if (value) element.setAttribute('aria-label', value);
  });
}

function renderServices(services, translations, locale = 'en') {
  const grid = document.getElementById('services-grid');
  if (!grid) return;
  grid.innerHTML = services.map((record) => {
    const s = localizeFields(record, locale, ['title', 'description', 'tags']);
    return `
    <div class="glass glow-hover rounded-lg p-6 flex flex-col">
      <div class="flex items-center justify-between mb-4">
        <span class="font-mono text-xs text-accent-bright/80">${escapeHtml(s.code)}</span>
        <span class="status-pill ${s.status === 'active' ? 'status-pill--active' : 'status-pill--soon'}">
          ${s.status === 'active' ? translations.status.active : translations.status.soon}
        </span>
      </div>
      <h3 class="font-display text-lg mb-2">${escapeHtml(s.title)}</h3>
      <p class="text-muted text-sm leading-relaxed flex-1">${escapeHtml(s.description)}</p>
      <div class="flex flex-wrap gap-1.5 mt-5">
        ${(Array.isArray(s.tags) ? s.tags : []).map((tag) => `<span class="text-[11px] text-muted border border-line rounded px-2 py-1">${escapeHtml(tag)}</span>`).join('')}
      </div>
    </div>`
  }).join('');
}

function renderSoftware(software, translations, locale = 'en') {
  const grid = document.getElementById('toolset-grid');
  if (!grid) return;
  grid.innerHTML = software.map((record) => {
    const sw = localizeFields(record, locale, ['name']);
    return `
    <div class="glass glow-hover rounded-lg p-6 flex flex-col items-center text-center gap-4">
      <div class="w-14 h-14 flex items-center justify-center rounded-md bg-elevated border border-line">
        <img src="${escapeHtml(safeResourceUrl(sw.logo))}" alt="${escapeHtml(sw.name)} logo" class="w-8 h-8 object-contain opacity-90" onerror="this.style.display='none'" />
      </div>
      <div>
        <p class="font-display text-sm">${escapeHtml(sw.name)}</p>
        <span class="status-pill ${sw.status === 'active' ? 'status-pill--active' : 'status-pill--soon'} mt-2 inline-block">
          ${sw.status === 'active' ? translations.status.active : translations.status.soon}
        </span>
      </div>
    </div>`
  }).join('');
}

function renderExperience(experience, locale = 'en') {
  const list = document.getElementById('experience-timeline');
  if (!list) return;
  list.innerHTML = experience.map((record) => {
    const e = localizeFields(record, locale, ['year', 'title', 'description']);
    return `
    <div class="relative">
      <span class="absolute -left-[34px] top-1 w-2.5 h-2.5 rounded-full bg-accent-bright"></span>
      <p class="font-mono text-xs text-accent-bright/80 mb-1">${escapeHtml(e.year || e.period || '')}</p>
      <h3 class="font-display text-base mb-1">${escapeHtml(e.title)}</h3>
      <p class="text-muted text-sm leading-relaxed">${escapeHtml(e.description)}</p>
    </div>`
  }).join('');
}

async function loadManagedContent() {
  const [{ data: experience }, { data: skills }, { data: services }, { data: software }, { data: socialLinks }] = await Promise.all([
    supabase.from('experience').select('*').order('sort_order', { ascending: false }).order('year', { ascending: false }),
    supabase.from('skills').select('*').order('name'),
    supabase.from('services').select('*').order('sort_order'),
    supabase.from('software').select('*').order('sort_order'),
    supabase.from('social_links').select('*').order('sort_order'),
  ]);
  const managedSoftware = (software?.length ? software : skills)?.map((skill) => ({
    ...skill,
    name: skill.name,
    logo: skill.logo_url || skill.logo,
    status: skill.status || 'active',
  }));
  return {
    experience: experience?.length ? experience : null,
    services: services?.length ? services : null,
    software: managedSoftware?.length ? managedSoftware : null,
    socialLinks: socialLinks || [],
  };
}

function renderSocialLinks(socialLinks, locale) {
  socialLinks?.forEach((link) => {
    const localized = localizeFields(link, locale, ['label', 'subtext']);
    const element = [...document.querySelectorAll('[data-social]')].find((candidate) => candidate.dataset.social === link.slug);
    const url = safeLinkUrl(link.url);
    if (element && url) {
      element.href = url;
      element.title = localized.label || link.label;
      element.setAttribute('aria-label', localized.label || link.label);
    }
    else element?.removeAttribute('href');
  });
  const subtext = socialLinks?.map((link) => localizeFields(link, locale, ['subtext']).subtext).find(Boolean);
  if (subtext) document.getElementById('contact-subtext').textContent = subtext;
}

async function initHeroCanvas() {
  const wrap = document.getElementById('hero-canvas-wrap') || document.getElementById('hero-3d-canvas');
  if (!wrap) return;
  const { data, error } = await supabase.from('site_settings').select('value').eq('key', 'hero_model_url').maybeSingle();
  if (error) console.warn('[Hero] Could not load the saved model selection; using the default model.', error);
  let modelUrl = data?.value || DEFAULT_HERO_MODEL_URL;
  const safeUrl = safeResourceUrl(modelUrl);
  let modelPath = '';
  try { modelPath = new URL(safeUrl, window.location.origin).pathname; } catch { /* Invalid saved URL; use the default. */ }
  if (!safeUrl || !/\.(glb|gltf)$/i.test(modelPath)) {
    if (modelUrl && modelUrl !== DEFAULT_HERO_MODEL_URL) console.warn('[Hero] Saved model URL is invalid; using the default model.');
    modelUrl = DEFAULT_HERO_MODEL_URL;
  }
  const scene = new HeroScene(wrap, modelUrl);
  window.addEventListener('beforeunload', () => scene.destroy());
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.location.pathname.startsWith('/blog')) {
    document.body.innerHTML = '<div id="blog-root"></div>';
    import('./blog.jsx').then(({ renderBlog }) => renderBlog());
    return;
  }

  const locale = 'fr';
  let theme = localStorage.getItem('apex-meca-theme') || 'dark';
  localStorage.setItem('apex-meca-locale', locale);
  const localized = getLocalizedContent(locale);
  let managedContent = null;

  function renderManagedContent() {
    const content = getLocalizedContent(locale);
    renderServices(managedContent?.services || content.services, content.translations, locale);
    renderSoftware(managedContent?.software || content.software, content.translations, locale);
    renderExperience(managedContent?.experience || content.experience, locale);
    renderSocialLinks(managedContent?.socialLinks, locale);
  }

  const track = (eventType, target) => {
    supabase.from('analytics_events').insert({ event_type: eventType, target, path: window.location.pathname }).then(() => {});
  };
  track('page_view', window.location.pathname);
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-social], [data-id], a[href^="#contact"]');
    if (target) track('click', target.dataset.social || target.dataset.id || target.getAttribute('href'));
  });

  function applyTheme(nextTheme) {
    theme = nextTheme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('apex-meca-theme', theme);
    const toggle = document.getElementById('theme-toggle');
    const logo = document.getElementById('site-logo');
    const labels = getLocalizedContent(locale).translations.controls;
    if (toggle) {
      toggle.textContent = theme === 'dark' ? '◐' : '●';
      toggle.setAttribute('aria-label', theme === 'dark' ? labels.themeLight : labels.themeDark);
    }
    if (logo) logo.src = theme === 'dark' ? '/assets/logos/logo-apexmeca.png' : '/assets/logos/logo-apexmeca-dark.png';
    window.dispatchEvent(new CustomEvent('apex:theme-change', { detail: { theme } }));
  }

  renderTranslations(localized.translations, locale);
  renderManagedContent();
  applyTheme(theme);

  initNav({
    getTheme: () => theme,
    onThemeChange: applyTheme,
  });
  const lenis = initSmoothScroll();
  initHeroCanvas();
  initHeroIntro();
  initScrollReveals();
  initPortfolio({ getLocale: () => locale, lenis });
  initContactForm({ getLocale: () => locale });
  loadManagedContent().then((managed) => {
    managedContent = managed;
    renderManagedContent();
  }).catch((error) => {
    console.error('[Content] Could not load managed content:', error);
    // Keep the bundled CV and software data when the optional admin tables are unavailable.
  });
});