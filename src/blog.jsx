import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ReactMarkdown from 'react-markdown';
import { parse as parseYaml } from 'yaml';
import { supabase } from './lib/supabaseClient.js';
import { localizeFields } from './lib/localization.js';

const postModules = import.meta.glob('./content/posts/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

function parsePost(source) {
  const match = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/);
  if (!match) return { data: {}, content: source };
  return { data: parseYaml(match[1]) || {}, content: match[2].trim() };
}

function normalizeSlug(value) {
  return decodeURIComponent(String(value || ''))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeTags(tags) {
  let values = tags;
  if (typeof tags === 'string') {
    const value = tags.trim();
    if (value.startsWith('[') && value.endsWith(']')) {
      try {
        const parsed = JSON.parse(value);
        values = Array.isArray(parsed) ? parsed : value;
      } catch {
        values = value.slice(1, -1);
      }
    }
    if (typeof values === 'string') values = values.split(/\s*[·,]\s*/);
  }
  if (!Array.isArray(values)) values = values == null ? [] : [values];
  return values.map((tag) => String(tag).trim().replace(/^['"]+|['"]+$/g, '')).filter(Boolean);
}

function formatTags(tags) {
  return normalizeTags(tags).join(' · ');
}

function loadStaticPosts() {
  return Object.entries(postModules).map(([path, source]) => {
    const rawSource = typeof source === 'string' ? source : source?.default;
    if (!rawSource) return null;
    const { data, content } = parsePost(rawSource);
    const slug = normalizeSlug(path.split('/').pop().replace(/\.md$/, ''));
    return { ...data, content, slug, tags: normalizeTags(data.tags), date: data.date || '' };
  }).filter(Boolean).sort((a, b) => new Date(b.date) - new Date(a.date));
}

async function loadPosts() {
  const fallbackPosts = loadStaticPosts();
  const { data, error } = await supabase
    .from('blog_posts')
    .select('*')
    .order('published_at', { ascending: false });
  if (error) console.error('[Blog] Could not load published posts:', error);
  if (error || !data?.length) return fallbackPosts;
  return data.map((post) => ({
    ...post,
    slug: normalizeSlug(post.slug || post.title),
    date: post.published_at || '',
    description: post.excerpt || '',
    coverImage: post.cover_image || '',
    tags: normalizeTags(post.tags),
  }));
}

const BLOG_TEXT = {
  fr: {
    backHome: 'Retour à l’accueil',
    lightTheme: 'Mode clair',
    darkTheme: 'Mode sombre',
    kicker: 'Carnet technique / 01',
    title: 'Des idées d’ingénierie concrètes.',
    intro: 'Conseils pratiques sur la CAO, la tôlerie et les choix qui transforment une géométrie précise en pièce prête à fabriquer.',
    empty: 'Aucun article trouvé.',
    loading: 'Chargement des articles...',
    notFound: '404 / Introuvable',
    missingTitle: 'Cet article n’existe pas.',
    backPosts: '← Tous les articles',
  },
};

function readTheme() {
  return localStorage.getItem('apex-meca-theme') === 'light' ? 'light' : 'dark';
}

function localizePost(post, locale) {
  const localized = localizeFields(post, locale, ['title', 'excerpt', 'description', 'content', 'tags']);
  return {
    ...localized,
    description: localized.excerpt || localized.description || '',
    tags: normalizeTags(localized.tags),
  };
}

function formatPostDate(date, locale) {
  if (!date) return '';
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(parsed);
}

function BlogHeader({ theme, text, onThemeChange }) {
  return (
    <header className="blog-header">
      <a href="/" className="blog-header__home">{text.backHome}</a>
      <div className="blog-header__controls">
        <button type="button" className="blog-header__button" onClick={onThemeChange} aria-label={theme === 'dark' ? text.lightTheme : text.darkTheme}>{theme === 'dark' ? '◐' : '●'}</button>
      </div>
    </header>
  );
}

function BlogFooter() {
  return (
    <footer className="border-t border-line px-6 py-8 text-center md:px-10">
      <p className="font-mono text-xs text-muted">© {new Date().getFullYear()} Apex Meca — Haytam Sallahi</p>
    </footer>
  );
}

function TagList({ tags = [] }) {
  return <div className="blog-tags">{normalizeTags(tags).map((tag) => <span className="blog-tag" key={tag}>{tag}</span>)}</div>;
}

function BlogIndex({ posts, text, locale }) {
  return (
    <>
      <p className="blog-kicker">{text.kicker}</p>
      <h1 className="blog-title text-white">{text.title}</h1>
      <p className="blog-intro text-slate-200">{text.intro}</p>
      {posts.length ? (
        <div className="blog-grid">
          {posts.map((post) => (
            <a className="blog-card text-white" href={`/blog/${post.slug}`} key={post.slug}>
              <span className="blog-card__meta">{formatPostDate(post.date, locale)} / {formatTags(post.tags) || text.kicker}</span>
              <h2>{post.title}</h2>
              <p className="text-slate-200">{post.description}</p>
              <TagList tags={post.tags} />
            </a>
          ))}
        </div>
      ) : <p className="blog-empty text-slate-200">{text.empty}</p>}
    </>
  );
}

function BlogPost({ post, text, locale }) {
  if (!post) {
    return <><p className="blog-kicker">{text.notFound}</p><h1 className="blog-title text-white">{text.missingTitle}</h1><a className="blog-back" href="/blog">{text.backPosts}</a></>;
  }
  return (
    <article className="blog-post">
      <a className="blog-back !mt-0" href="/blog">{text.backPosts}</a>
      <p className="blog-post__meta">{formatPostDate(post.date, locale)} / {formatTags(post.tags)}</p>
      <h1 className="text-white">{post.title}</h1>
      <p className="blog-post__description text-slate-200">{post.description}</p>
      <div className="markdown-body"><ReactMarkdown>{post.content}</ReactMarkdown></div>
    </article>
  );
}

function BlogApp() {
  const requestedSlug = window.location.pathname.replace(/^\/blog\/?/, '').replace(/\/$/, '');
  const locale = 'fr';
  const [theme, setTheme] = useState(readTheme);
  const [posts, setPosts] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const text = BLOG_TEXT[locale];
  const localizedPosts = posts.map((post) => localizePost(post, locale));
  const slug = requestedSlug ? normalizeSlug(requestedSlug) : '';
  const post = slug ? localizedPosts.find((item) => normalizeSlug(item.slug) === slug) : null;

  useEffect(() => {
    let active = true;
    loadPosts().then((items) => {
      if (!active) return;
      setPosts(items);
      setLoaded(true);
    }).catch((error) => {
      console.error('[Blog] Could not load posts:', error);
      if (active) setLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onThemeChange = (event) => setTheme(event.detail?.theme === 'light' ? 'light' : readTheme());
    const onStorage = (event) => {
      if (event.key === 'apex-meca-theme') setTheme(event.newValue === 'light' ? 'light' : 'dark');
    };
    window.addEventListener('apex:theme-change', onThemeChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('apex:theme-change', onThemeChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.theme = theme;
    const title = post ? `${post.title} — Apex Meca` : 'Blog — Apex Meca';
    document.title = title;
  }, [locale, theme, post?.title]);

  const changeTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('apex-meca-theme', nextTheme);
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    window.dispatchEvent(new CustomEvent('apex:theme-change', { detail: { theme: nextTheme } }));
  };

  return (
    <div className="blog-page">
      <BlogHeader theme={theme} text={text} onThemeChange={changeTheme} />
      <main className="blog-shell">
        {!loaded
          ? <p className="blog-kicker">{text.loading}</p>
          : requestedSlug
            ? <BlogPost post={post} text={text} locale={locale} />
            : <BlogIndex posts={localizedPosts} text={text} locale={locale} />}
      </main>
      <BlogFooter />
    </div>
  );
}

export function renderBlog() {
  const requestedSlug = window.location.pathname.replace(/^\/blog\/?/, '').replace(/\/$/, '');
  document.body.innerHTML = '<div id="blog-root"></div>';
  const root = createRoot(document.getElementById('blog-root'));
  root.render(<BlogApp key={requestedSlug} />);
}
