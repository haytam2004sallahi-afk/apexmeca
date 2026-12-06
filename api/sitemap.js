const SITE_URL = 'https://apexmeca.com';

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatLastModified(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : `\n    <lastmod>${date.toISOString()}</lastmod>`;
}

function sitemapUrl(url, lastModified) {
  return `  <url>\n    <loc>${escapeXml(url)}</loc>${formatLastModified(lastModified)}\n  </url>`;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method not allowed');
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error('Sitemap generation requires Supabase URL and anon key environment variables.');
    return res.status(500).send('Sitemap configuration is incomplete');
  }

  try {
    const postsUrl = new URL('/rest/v1/blog_posts', supabaseUrl);
    postsUrl.search = new URLSearchParams({
      select: 'slug,published_at,updated_at',
      order: 'published_at.desc',
    }).toString();

    const response = await fetch(postsUrl, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    });
    if (!response.ok) {
      console.error(`Sitemap post query failed with status ${response.status}.`);
      return res.status(502).send('Unable to load sitemap posts');
    }

    const posts = await response.json();
    if (!Array.isArray(posts)) {
      throw new TypeError('Supabase returned an invalid blog post list.');
    }

    const entries = [
      sitemapUrl(`${SITE_URL}/`),
      sitemapUrl(`${SITE_URL}/blog`),
      ...posts
        .filter((post) => typeof post.slug === 'string' && post.slug.trim())
        .map((post) => {
          const url = `${SITE_URL}/blog/${encodeURIComponent(post.slug.trim())}`;
          return sitemapUrl(url, post.updated_at || post.published_at);
        }),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(req.method === 'HEAD' ? undefined : xml);
  } catch (error) {
    console.error('Sitemap generation failed:', error);
    return res.status(502).send('Unable to generate sitemap');
  }
}
