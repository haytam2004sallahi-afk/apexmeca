import { createClient } from '@supabase/supabase-js';

const MAX_TEXTS = 80;
const MAX_TOTAL_CHARACTERS = 100_000;
const MAX_DEEPL_REQUEST_BYTES = 110_000;

function respond(res, status, body) {
  return res.status(status).json(body);
}

function readRequestBody(req) {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return req.body;
}

function getBearerToken(req) {
  const authorization = req.headers?.authorization || req.headers?.Authorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1] || '';
}

async function deeplTranslate(texts, targetLanguage, authKey, sourceLanguage) {
  const apiUrl = process.env.DEEPL_API_URL
    || (authKey.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate');
  const requestBody = (batchTexts) => JSON.stringify({
    text: batchTexts,
    target_lang: targetLanguage,
    ...(sourceLanguage ? { source_lang: sourceLanguage } : {}),
  });
  const batches = [];
  let batch = [];
  for (const text of texts) {
    const candidate = [...batch, text];
    const body = requestBody(candidate);
    if (candidate.length > 50 || Buffer.byteLength(body, 'utf8') > MAX_DEEPL_REQUEST_BYTES) {
      if (!batch.length) throw new RangeError("A text value exceeds DeepL's per-request size limit.");
      batches.push(batch);
      batch = [text];
      if (Buffer.byteLength(requestBody(batch), 'utf8') > MAX_DEEPL_REQUEST_BYTES) {
        throw new RangeError("A text value exceeds DeepL's per-request size limit.");
      }
    } else {
      batch = candidate;
    }
  }
  if (batch.length) batches.push(batch);

  const translations = [];
  for (const batchTexts of batches) {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `DeepL-Auth-Key ${authKey}`,
        'Content-Type': 'application/json',
      },
      body: requestBody(batchTexts),
    });
    if (!response.ok) {
      const details = await response.text();
      console.error(`[Translation] DeepL returned ${response.status}: ${details.slice(0, 1000)}`);
      throw new Error(response.status === 456
        ? 'DeepL usage quota exceeded.'
        : `DeepL translation failed (${response.status}).`);
    }
    const result = await response.json();
    if (!Array.isArray(result.translations) || result.translations.length !== batchTexts.length) {
      throw new TypeError('DeepL returned an incomplete translation response.');
    }
    translations.push(...result.translations);
  }
  return translations;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respond(res, 405, { error: 'Method not allowed.' });
  }

  const token = getBearerToken(req);
  if (!token) return respond(res, 401, { error: 'Admin authentication is required.' });

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const deeplKey = process.env.DEEPL_AUTH_KEY;
  if (!supabaseUrl || !supabaseKey || !deeplKey) {
    console.error('[Translation] Missing Supabase or DeepL server environment configuration.');
    return respond(res, 500, { error: 'Translation service is not configured. Set DEEPL_AUTH_KEY on the server.' });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return respond(res, 401, { error: 'Your admin session is invalid or expired.' });

    const body = readRequestBody(req);
    const texts = body?.texts;
    if (!Array.isArray(texts) || texts.length === 0 || texts.length > MAX_TEXTS
      || texts.some((text) => typeof text !== 'string')
      || texts.reduce((total, text) => total + text.length, 0) > MAX_TOTAL_CHARACTERS) {
      return respond(res, 400, { error: `Provide between 1 and ${MAX_TEXTS} text values totaling no more than ${MAX_TOTAL_CHARACTERS} characters.` });
    }

    const frenchResults = await deeplTranslate(texts, 'FR', deeplKey, 'EN');
    const translations = frenchResults.map((result, index) => ({
      sourceLanguage: 'en',
      en: texts[index],
      fr: result.text,
    }));

    return respond(res, 200, { translations });
  } catch (error) {
    console.error('[Translation] Request failed:', error);
    return respond(res, 502, { error: error instanceof Error ? error.message : 'Translation request failed.' });
  }
}
