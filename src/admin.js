import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://dpdebudbbpbpvghyuwym.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRwZGVidWRiYnBicHZnaHl1d3ltIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE0OTk3NjksImV4cCI6MjA3NzA3NTc2OX0.iCTa5sZUc696kUjeCaCRxhdUM91KkXe_wpKC4uQcYwY';
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const TABLES = { portfolio: 'portfolio', experience: 'experience', skills: 'skills', blog: 'blog_posts', services: 'services' };
const translationCacheByForm = new Map();
const translationInFlightByForm = new Set();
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

function isNonEmptyTranslation(value) {
  return Array.isArray(value) ? value.some((entry) => String(entry).trim()) : typeof value === 'string' && value.trim().length > 0;
}

function frenchValue(record, field) {
  const value = record?.translations?.fr?.[field];
  return isNonEmptyTranslation(value) ? value : record?.[field];
}

function withFrenchTranslations(record, fields) {
  const fr = { ...(record.translations?.fr || {}) };
  fields.forEach((field) => { fr[field] = record[field]; });
  return { ...record, translations: { ...(record.translations || {}), fr } };
}

async function translateAdminFields(record, fields, formId) {
  const cached = translationCacheByForm.get(formId) || {};
  const translations = { en: { ...(cached.en || {}) }, fr: { ...(cached.fr || {}) } };
  ['en', 'fr'].forEach((locale) => {
    Object.entries(record.translations?.[locale] || {}).forEach(([field, value]) => {
      if (isNonEmptyTranslation(value)) translations[locale][field] = value;
    });
  });

  const texts = [];
  const textRefs = [];
  fields.forEach((field) => {
    const value = record[field];
    if (isNonEmptyTranslation(translations.en[field]) && isNonEmptyTranslation(translations.fr[field])) return;
    if (typeof value === 'string' && value.trim()) {
      texts.push(value.trim());
      textRefs.push({ field, index: null });
    } else if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (typeof entry === 'string' && entry.trim()) {
          texts.push(entry.trim());
          textRefs.push({ field, index });
        }
      });
    }
  });
  if (!texts.length) return { ...record, translations };

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.access_token) throw new Error('Sign in again to translate Admin content.');

  translationInFlightByForm.add(formId);
  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ texts }),
    });
    let result;
    try { result = await response.json(); } catch { result = null; }
    if (!response.ok) throw new Error(result?.error || `Translation request failed (${response.status}).`);
    if (!Array.isArray(result?.translations) || result.translations.length !== textRefs.length) {
      throw new Error('Translation service returned an invalid response.');
    }

    const translatedArrays = new Map();
    result.translations.forEach((translation, index) => {
      const { field, index: arrayIndex } = textRefs[index];
      if (!translation || typeof translation.en !== 'string' || typeof translation.fr !== 'string') {
        throw new Error('Translation service returned an incomplete translation.');
      }
      if (arrayIndex === null) {
        if (!isNonEmptyTranslation(record.translations?.en?.[field])) translations.en[field] = translation.en;
        if (!isNonEmptyTranslation(record.translations?.fr?.[field])) translations.fr[field] = translation.fr;
      } else {
        if (!translatedArrays.has(field)) translatedArrays.set(field, { en: [], fr: [] });
        translatedArrays.get(field).en[arrayIndex] = translation.en;
        translatedArrays.get(field).fr[arrayIndex] = translation.fr;
      }
    });

    translatedArrays.forEach((localized, field) => {
      if (!isNonEmptyTranslation(record.translations?.en?.[field])) translations.en[field] = localized.en.filter((value) => typeof value === 'string');
      if (!isNonEmptyTranslation(record.translations?.fr?.[field])) translations.fr[field] = localized.fr.filter((value) => typeof value === 'string');
    });
    return { ...record, translations };
  } finally {
    translationInFlightByForm.delete(formId);
  }
}

function bindTranslationInvalidation(formId, fields) {
  fields.forEach(([sourceId, translatedId, field]) => {
    $(sourceId)?.addEventListener('input', () => {
      if (translationInFlightByForm.has(formId)) return;
      const translatedInput = $(translatedId);
      if (translatedInput) translatedInput.value = '';
      if (!field) return;
      const cached = translationCacheByForm.get(formId);
      if (cached) {
        delete cached.en?.[field];
        delete cached.fr?.[field];
      }
    });
    $(translatedId)?.addEventListener('input', () => {
      if (translationInFlightByForm.has(formId) || !field) return;
      const cached = translationCacheByForm.get(formId);
      if (cached) delete cached.fr?.[field];
    });
  });
}

function formatTags(tags) {
  return normalizeTags(tags).join(' · ');
}

function filenameFromUrl(url) {
  try {
    return decodeURIComponent(new URL(url, window.location.origin).pathname.split('/').pop() || 'Attached file');
  } catch {
    return url.split(/[?#]/)[0].split('/').pop() || 'Attached file';
  }
}

function normalizeAttachments(attachments) {
  let values = attachments;
  if (typeof values === 'string') {
    try { values = JSON.parse(values); } catch { values = values.split(/\r?\n/); }
  }
  if (!Array.isArray(values)) values = values == null ? [] : [values];
  return values.map((entry) => {
    const url = typeof entry === 'string' ? entry.trim() : String(entry?.url || '').trim();
    return url ? { url, name: typeof entry === 'object' && entry.name ? String(entry.name) : filenameFromUrl(url) } : null;
  }).filter(Boolean);
}

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

const loginView = $('login-view');
const dashboardView = $('dashboard-view');
const loginForm = $('login-form');
const loginStatus = $('login-status');
const logoutBtn = $('logout-btn');
const itemForm = $('item-form');
const itemId = $('item-id');
const itemTitle = $('item-title');
const itemCategory = $('item-category');
const itemPrimaryImageFile = $('item-primary-image-file');
const itemGalleryFiles = $('item-gallery-files');
const itemModelFile = $('item-model-file');
const itemImageUrl = $('item-primary-image-url');
const itemGalleryUrls = $('item-gallery-urls');
const itemDocumentFile = $('item-document-file');
const itemDocumentUrl = $('item-document-url');
const itemAttachmentsFiles = $('item-attachments-files');
const itemAttachmentsUrls = $('item-attachments-urls');
const itemDocumentDropzone = $('item-document-dropzone');
const itemDocumentBrowse = $('item-document-browse');
const itemDocumentPreview = $('item-document-preview');
const itemDocumentName = $('item-document-name');
const itemDocumentSize = $('item-document-size');
const itemDocumentReplace = $('item-document-replace');
const itemDocumentRemove = $('item-document-remove');
const itemDocumentStatus = $('item-document-status');
const itemModelUrl = $('item-model-3d-url');
const itemVideoUrl = $('item-video-url');
const itemTags = $('item-tags');
const itemClient = $('item-client');
const itemProjectDate = $('item-project-date');
const itemFeatured = $('item-featured');
const itemMaterial = $('item-material');
const itemSoftware = $('item-software');
const itemManufacturing = $('item-manufacturing');
const itemFileType = $('item-file-type');
const itemAllowDownload = $('item-allow-download');
const itemDescription = $('item-description');
const itemSubmitBtn = $('item-submit-btn');
const itemCancelBtn = $('item-cancel-btn');
const itemStatus = $('item-status');
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const FILE_SIZE_ERROR = 'La taille du fichier dépasse la limite. Utilisez un lien externe ou compressez le fichier.';

function setStatus(element, text, kind = 'info') {
  if (!element) return;
  element.textContent = text;
  element.className = `text-sm min-h-[1.25rem] ${kind === 'error' ? 'text-red-500' : kind === 'success' ? 'text-green-400' : 'text-accent-bright'}`;
  showToast(text, kind);
}

function showToast(message, kind = 'info') {
  const toast = $('admin-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.className = `fixed right-5 bottom-5 z-50 glass rounded-md px-4 py-3 text-sm shadow-2xl ${kind === 'error' ? 'text-red-400' : kind === 'success' ? 'text-emerald-400' : 'text-accent-bright'}`;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.add('hidden'), 3200);
}

function showLogin() {
  loginView?.classList.remove('hidden');
  dashboardView?.classList.add('hidden');
  logoutBtn?.classList.add('hidden');
}

function showDashboard() {
  loginView?.classList.add('hidden');
  dashboardView?.classList.remove('hidden');
  logoutBtn?.classList.remove('hidden');
  refreshDashboard();
}

async function uploadFile(file, folder) {
  const filename = file.name.replace(/[\\/?#%:]/g, '_');
  const path = `portfolio/${folder}/${filename}`;
  const { error } = await supabase.storage.from('portfolio').upload(path, file, {
    upsert: false,
    contentType: filename.toLowerCase().endsWith('.pdf') ? 'application/pdf' : file.type || undefined,
  });
  if (error) throw error;
  return supabase.storage.from('portfolio').getPublicUrl(path).data.publicUrl;
}

function mediaType(file) {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'bin') return 'asset';
  if (extension === 'glb' || extension === 'gltf') return 'model';
  if (extension === 'pdf') return 'document';
  if (file.type.startsWith('video/')) return 'video';
  return 'image';
}

function safeHeroModelUrl(value) {
  const url = String(value || '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    return ['http:', 'https:'].includes(parsed.protocol) && /\.(glb|gltf)$/i.test(parsed.pathname) ? url : '';
  } catch {
    return '';
  }
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function documentFilename(url) {
  try {
    return decodeURIComponent(new URL(url, window.location.origin).pathname.split('/').pop() || 'Attached PDF');
  } catch {
    return url.split(/[?#]/)[0].split('/').pop() || 'Attached PDF';
  }
}

function renderDocumentPreview() {
  if (!itemDocumentPreview) return;
  const file = itemDocumentFile?.files?.[0];
  const url = itemDocumentUrl?.value.trim();
  if (!file && !url) {
    itemDocumentPreview.classList.add('hidden');
    itemDocumentPreview.classList.remove('flex');
    itemDocumentStatus.textContent = '';
    return;
  }
  itemDocumentName.textContent = file?.name || documentFilename(url);
  itemDocumentSize.textContent = file
    ? `${formatFileSize(file.size)} · Prêt à être envoyé lors de l’enregistrement`
    : 'Fichier PDF déjà hébergé';
  itemDocumentPreview.classList.remove('hidden');
  itemDocumentPreview.classList.add('flex');
  itemDocumentStatus.textContent = `${itemDocumentName.textContent}, ${itemDocumentSize.textContent}`;
}

function selectDocumentFile(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) || (file.type && !['application/pdf', 'application/octet-stream'].includes(file.type))) {
    setStatus(itemStatus, 'Veuillez choisir un fichier PDF valide.', 'error');
    return;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    setStatus(itemStatus, FILE_SIZE_ERROR, 'error');
    return;
  }
  const transfer = new DataTransfer();
  transfer.items.add(file);
  itemDocumentFile.files = transfer.files;
  renderDocumentPreview();
}

itemDocumentBrowse?.addEventListener('click', () => itemDocumentFile?.click());
itemDocumentReplace?.addEventListener('click', () => itemDocumentFile?.click());
itemDocumentFile?.addEventListener('change', () => selectDocumentFile(itemDocumentFile.files?.[0]));
itemDocumentUrl?.addEventListener('input', renderDocumentPreview);
itemDocumentRemove?.addEventListener('click', () => {
  if (itemDocumentFile) itemDocumentFile.value = '';
  if (itemDocumentUrl) itemDocumentUrl.value = '';
  renderDocumentPreview();
});
itemDocumentDropzone?.addEventListener('keydown', (event) => {
  if (event.target !== itemDocumentDropzone || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  itemDocumentFile?.click();
});
['dragenter', 'dragover'].forEach((eventName) => itemDocumentDropzone?.addEventListener(eventName, (event) => {
  event.preventDefault();
  itemDocumentDropzone.classList.add('border-accent-bright', 'bg-accent-bright/10');
}));
['dragleave', 'drop'].forEach((eventName) => itemDocumentDropzone?.addEventListener(eventName, (event) => {
  event.preventDefault();
  itemDocumentDropzone.classList.remove('border-accent-bright', 'bg-accent-bright/10');
}));
itemDocumentDropzone?.addEventListener('drop', (event) => {
  selectDocumentFile(event.dataTransfer?.files?.[0]);
});

async function savePortfolioItem() {
  const primaryFile = itemPrimaryImageFile?.files?.[0];
  const galleryFiles = [...(itemGalleryFiles?.files || [])];
  const modelFile = itemModelFile?.files?.[0];
  const documentFile = itemDocumentFile?.files?.[0];
  const attachmentFiles = [...(itemAttachmentsFiles?.files || [])];
  const files = [primaryFile, ...galleryFiles, modelFile, documentFile, ...attachmentFiles].filter(Boolean);
  if (files.some((file) => file.size > MAX_UPLOAD_BYTES)) throw new Error(FILE_SIZE_ERROR);
  if (primaryFile && !primaryFile.type.startsWith('image/')) throw new Error('L’image principale doit être une image.');
  if (galleryFiles.some((file) => !file.type.startsWith('image/'))) throw new Error('Les fichiers de la galerie doivent être des images.');
  if (modelFile && !/\.(stl|glb|gltf|step|stp)$/i.test(modelFile.name)) throw new Error('Utilisez un modèle STL, GLB, GLTF, STEP ou STP.');
  if (documentFile && (!/\.pdf$/i.test(documentFile.name) || (documentFile.type && !['application/pdf', 'application/octet-stream'].includes(documentFile.type)))) throw new Error('La pièce jointe du projet doit être un fichier PDF.');
  let base = {
    title: itemTitle.value.trim(),
    category: itemCategory.value,
    video_url: itemVideoUrl.value.trim(),
    model_url: itemModelUrl.value.trim(),
    tags: normalizeTags(itemTags.value),
    client_name: itemClient.value.trim() || null,
    project_date: itemProjectDate.value || null,
    is_featured: itemFeatured.checked,
    document_url: itemDocumentUrl.value.trim() || null,
    material: itemMaterial.value.trim() || null,
    software: itemSoftware.value.trim() || null,
    manufacturing_method: itemManufacturing.value.trim() || null,
    file_type: itemFileType.value.trim() || null,
    allow_download: itemAllowDownload.checked,
    description: itemDescription.value.trim(),
  };
  if (!base.title) throw new Error('Le titre est obligatoire.');
  if (!primaryFile && !itemImageUrl.value.trim()) throw new Error('Ajoutez un fichier ou une URL pour l’image principale.');
  base = withFrenchTranslations(base, ['title', 'description', 'material', 'software', 'manufacturing_method', 'file_type', 'tags']);

  const uploadFolder = crypto.randomUUID();
  const upload = async (file) => {
    try { return await uploadFile(file, uploadFolder); }
    catch (error) {
      const message = /size|large|payload|limit/i.test(error?.message || '') ? FILE_SIZE_ERROR : error.message;
      throw new Error(message);
    }
  };
  const primaryImage = primaryFile ? await upload(primaryFile) : itemImageUrl.value.trim();
  const galleryImages = [...new Set([
    ...await Promise.all(galleryFiles.map(upload)),
    ...itemGalleryUrls.value.split(/[\n,]+/).map((url) => url.trim()).filter(Boolean),
  ])];
  const model3dUrl = modelFile ? await upload(modelFile) : base.model_url || null;
  const documentUrl = documentFile ? await upload(documentFile) : base.document_url;
  const uploadedAttachments = await Promise.all(attachmentFiles.map(upload));
  const attachedFiles = normalizeAttachments([
    ...itemAttachmentsUrls.value.split(/\r?\n/).map((url) => url.trim()).filter(Boolean),
    ...uploadedAttachments.map((url, index) => ({ url, name: attachmentFiles[index].name })),
  ]);
  const attachments = [...new Map(attachedFiles.map((file) => [file.url, file])).values()];
  if (documentFile) {
    itemDocumentUrl.value = documentUrl;
    itemDocumentFile.value = '';
    renderDocumentPreview();
  }
  const projectData = {
    ...base,
    document_url: documentUrl,
    primary_image_url: primaryImage,
    gallery_images: galleryImages,
    model_3d_url: model3dUrl,
    attachments,
    image_url: primaryImage,
    image_urls: [primaryImage, ...galleryImages],
    model_url: model3dUrl,
    media_type: model3dUrl ? 'model' : documentUrl ? 'document' : base.video_url ? 'video' : 'image',
  };

  if (itemId.value) {
    const { error } = await supabase.from(TABLES.portfolio).update(projectData).eq('id', itemId.value);
    if (error) throw error;
  } else {
    const { error } = await supabase.from(TABLES.portfolio).insert(projectData);
    if (error) throw error;
  }
}

itemForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus(itemStatus, 'Enregistrement du projet…');
  try {
    await savePortfolioItem();
    setStatus(itemStatus, 'Projet enregistré avec succès.', 'success');
    resetItemForm();
    await Promise.all([fetchPortfolioItems(), fetchHeroModelSetting()]);
  } catch (error) {
    setStatus(itemStatus, error.message, 'error');
  }
});

function resetItemForm() {
  itemId.value = '';
  itemForm?.reset();
  renderDocumentPreview();
  itemSubmitBtn.textContent = 'Enregistrer le projet';
  $('item-attachments-urls').value = '';
  itemCancelBtn?.classList.add('hidden');
}
itemCancelBtn?.addEventListener('click', resetItemForm);
async function fetchPortfolioItems() {
  const { data, error } = await supabase.from(TABLES.portfolio).select('*').order('created_at', { ascending: false });
  const list = $('admin-items-list');
  if (error) {
    if (list) list.innerHTML = `<p class="text-red-500">Error: ${error.message}</p>`;
    return [];
  }
  if (list) {
    list.innerHTML = (data || []).map((item) => `<div class="glass rounded-lg p-4 space-y-2 border border-line">
      ${(item.primary_image_url || item.image_url) ? `<img src="${escapeHtml(item.primary_image_url || item.image_url)}" class="w-full h-32 object-cover rounded-md mb-2" alt="" loading="lazy" />` : ''}
      <h3 class="font-display font-medium text-ink">${escapeHtml(frenchValue(item, 'title'))}</h3>
      <span class="inline-block px-2 py-0.5 text-xs font-mono bg-elevated border border-line rounded text-muted">${escapeHtml(({ '3D Models': 'Modèles 3D', Surfacing: 'Surfaces', 'Sheet Metal': 'Tôlerie', Videos: 'Vidéos', Documents: 'Documents' })[item.category] || item.category)}</span>
      <p class="text-xs text-muted line-clamp-2">${escapeHtml(frenchValue(item, 'description') || '')}</p>
      <p class="text-xs text-muted">${escapeHtml(formatTags(frenchValue(item, 'tags')))}${item.project_date ? ` · ${escapeHtml(item.project_date)}` : ''}</p>
      <div class="flex gap-2 pt-2"><button data-edit-portfolio="${escapeHtml(item.id)}" class="text-xs font-mono text-accent-bright hover:underline">Modifier</button><button data-delete-portfolio="${escapeHtml(item.id)}" class="text-xs font-mono text-red-400 hover:underline">Supprimer</button></div>
    </div>`).join('');
    list.querySelectorAll('[data-edit-portfolio]').forEach((button) => button.addEventListener('click', () => editPortfolioItem(button.dataset.editPortfolio)));
    list.querySelectorAll('[data-delete-portfolio]').forEach((button) => button.addEventListener('click', () => deleteRecord(TABLES.portfolio, button.dataset.deletePortfolio, async () => {
      await Promise.all([fetchPortfolioItems(), fetchHeroModelSetting()]);
    })));
  }
  $('portfolio-count').textContent = data?.length || 0;
  $('overview-projects').textContent = data?.length || 0;
  return data || [];
}

async function fetchHeroModelSetting() {
  const status = $('hero-model-status');
  const projectSelect = $('hero-model-project');
  const [{ data: setting, error: settingError }, { data: projects, error: projectsError }] = await Promise.all([
    supabase.from('site_settings').select('value').eq('key', 'hero_model_url').maybeSingle(),
    supabase.from(TABLES.portfolio).select('title,model_3d_url,model_url'),
  ]);
  if (settingError || projectsError) {
    const error = settingError || projectsError;
    status.textContent = `Could not load active model settings: ${error.message}`;
    status.className = 'text-sm min-h-[1.25rem] text-red-500';
    return false;
  }

  const activeUrl = safeHeroModelUrl(setting?.value);
  const modelOptions = new Map();
  (projects || []).forEach((project) => {
    const url = safeHeroModelUrl(project.model_3d_url || project.model_url);
    if (url) modelOptions.set(url, project.title || 'Project model');
  });
  projectSelect.innerHTML = '<option value="">Use the bundled default model</option>'
    + [...modelOptions].map(([url, title]) => `<option value="${escapeHtml(url)}">${escapeHtml(title)} — ${escapeHtml(filenameFromUrl(url))}</option>`).join('');
  if (activeUrl && modelOptions.has(activeUrl)) {
    projectSelect.value = activeUrl;
    $('hero-model-url').value = '';
  } else {
    projectSelect.value = '';
    $('hero-model-url').value = activeUrl;
  }
  status.textContent = activeUrl ? `Active model: ${filenameFromUrl(activeUrl)}` : 'Using the bundled default model.';
  status.className = 'text-sm min-h-[1.25rem] text-muted';
  return true;
}

async function saveHeroModelSetting(url) {
  const { error } = await supabase.from('site_settings').upsert({
    key: 'hero_model_url',
    value: url,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'key' });
  if (error) throw error;
  if (!(await fetchHeroModelSetting())) throw new Error('The model was saved, but its settings could not be reloaded.');
}

$('hero-model-project')?.addEventListener('change', () => {
  $('hero-model-url').value = '';
  $('hero-model-file').value = '';
});
$('hero-model-url')?.addEventListener('input', () => {
  $('hero-model-project').value = '';
  $('hero-model-file').value = '';
});
$('hero-model-file')?.addEventListener('change', () => {
  $('hero-model-project').value = '';
  $('hero-model-url').value = '';
});
$('hero-model-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = $('hero-model-file').files?.[0];
  const enteredUrl = $('hero-model-url').value.trim();
  const selectedUrl = $('hero-model-project').value;
  try {
    let url = selectedUrl;
    if (file) {
      if (!/\.glb$/i.test(file.name)) throw new Error('Upload a standalone GLB file.');
      if (file.size > MAX_UPLOAD_BYTES) throw new Error(FILE_SIZE_ERROR);
      url = await uploadFile(file, `hero-models/${crypto.randomUUID()}`);
    } else if (enteredUrl) {
      url = safeHeroModelUrl(enteredUrl);
      if (!url) throw new Error('Enter a valid HTTP(S) URL ending in .glb or .gltf.');
    } else if (selectedUrl && !safeHeroModelUrl(selectedUrl)) {
      throw new Error('Select a valid GLB or GLTF project model.');
    }
    await saveHeroModelSetting(url || '');
    $('hero-model-file').value = '';
    setStatus($('hero-model-status'), url ? 'Active model saved. Reload the homepage to see the change.' : 'Bundled default model restored.', 'success');
  } catch (error) {
    setStatus($('hero-model-status'), error.message, 'error');
  }
});
$('hero-model-reset')?.addEventListener('click', async () => {
  try {
    $('hero-model-project').value = '';
    $('hero-model-url').value = '';
    $('hero-model-file').value = '';
    await saveHeroModelSetting('');
    setStatus($('hero-model-status'), 'Bundled default model restored.', 'success');
  } catch (error) {
    setStatus($('hero-model-status'), error.message, 'error');
  }
});

async function fetchBlogPosts() {
  const { data, error } = await supabase.from(TABLES.blog).select('*').order('published_at', { ascending: false });
  const list = $('admin-blog-list');
  if (error) {
    if (list) list.innerHTML = `<p class="text-red-500">${error.message}</p>`;
    return;
  }
  if (list) {
    list.innerHTML = (data || []).map((post) => `<article class="glass rounded-lg p-4 border border-line">
      <div class="flex items-start justify-between gap-3"><div><p class="font-mono text-xs text-accent-bright">${escapeHtml(post.published_at || 'Unscheduled')} · /blog/${escapeHtml(post.slug)}</p><h3 class="font-display text-lg">${escapeHtml(post.title)}</h3></div><span class="text-xs text-muted">${escapeHtml(formatTags(post.tags))}</span></div>
      <p class="text-sm text-muted mt-2 line-clamp-2">${escapeHtml(post.excerpt || '')}</p><div class="flex gap-3 mt-3"><button data-edit-blog="${escapeHtml(post.id)}" class="text-xs text-accent-bright">Edit</button><button data-delete-blog="${escapeHtml(post.id)}" class="text-xs text-red-400">Delete</button></div>
    </article>`).join('') || '<p class="text-sm text-muted">No articles yet.</p>';
    list.querySelectorAll('[data-edit-blog]').forEach((button) => button.addEventListener('click', () => editBlogPost(button.dataset.editBlog)));
    list.querySelectorAll('[data-delete-blog]').forEach((button) => button.addEventListener('click', () => deleteRecord(TABLES.blog, button.dataset.deleteBlog, fetchBlogPosts)));
  }
  $('blog-count').textContent = data?.length || 0;
}

async function editBlogPost(id) {
  const { data: post, error } = await supabase.from(TABLES.blog).select('*').eq('id', id).single();
  if (error) { showToast(error.message, 'error'); return; }
  if (!post) return;
  translationCacheByForm.set('blog-form', post.translations || {});
  $('blog-id').value = post.id;
  $('blog-title').value = frenchValue(post, 'title') || '';
  $('blog-slug').value = post.slug || '';
  $('blog-date').value = post.published_at ? post.published_at.slice(0, 10) : '';
  $('blog-tags').value = normalizeTags(frenchValue(post, 'tags')).join(', ');
  $('blog-excerpt').value = frenchValue(post, 'excerpt') || '';
  $('blog-cover-image').value = post.cover_image || '';
  $('blog-content').value = frenchValue(post, 'content') || '';
  $('blog-cancel').classList.remove('hidden');
  $('blog-title').focus();
}

bindManagedForm({ form: 'blog-form', id: 'blog-id', table: TABLES.blog, status: 'blog-status', cancel: 'blog-cancel', list: fetchBlogPosts, fields: {
  title: 'blog-title', slug: 'blog-slug', published_at: 'blog-date', tags: () => normalizeTags($('blog-tags').value), excerpt: 'blog-excerpt', cover_image: 'blog-cover-image', content: 'blog-content',
}, frenchFields: ['title', 'tags', 'excerpt', 'content'] });

async function editPortfolioItem(id) {
  const { data } = await supabase.from(TABLES.portfolio).select('*').eq('id', id).single();
  if (!data) return;
  itemId.value = data.id;
  itemTitle.value = frenchValue(data, 'title') || '';
  itemCategory.value = data.category;
  itemImageUrl.value = data.primary_image_url || data.image_url || '';
  const oldImages = Array.isArray(data.image_urls) ? data.image_urls : [];
  itemGalleryUrls.value = (data.gallery_images?.length ? data.gallery_images : oldImages.filter((url) => url !== itemImageUrl.value)).join('\n');
  itemDocumentUrl.value = data.document_url || '';
  renderDocumentPreview();
  itemModelUrl.value = data.model_3d_url || data.model_url || '';
  itemVideoUrl.value = data.video_url || '';
  itemTags.value = normalizeTags(frenchValue(data, 'tags')).join(', ');
  itemClient.value = data.client_name || '';
  itemProjectDate.value = data.project_date || '';
  itemFeatured.checked = data.is_featured === true;
  itemMaterial.value = frenchValue(data, 'material') || '';
  itemSoftware.value = frenchValue(data, 'software') || '';
  itemManufacturing.value = frenchValue(data, 'manufacturing_method') || '';
  itemFileType.value = frenchValue(data, 'file_type') || '';
  itemAllowDownload.checked = data.allow_download === true;
  itemDescription.value = frenchValue(data, 'description') || '';
  translationCacheByForm.set('item-form', data.translations || {});
  itemAttachmentsUrls.value = normalizeAttachments(data.attachments).map((file) => file.url).join('\n');
  itemSubmitBtn.textContent = 'Mettre à jour le projet';
  itemCancelBtn?.classList.remove('hidden');
}

async function deleteRecord(table, id, refresh) {
  const confirmed = await confirmDelete();
  if (!confirmed) return;
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) { showToast(error.message, 'error'); return; }
  showToast('Deleted successfully.', 'success');
  await refresh();
}

function confirmDelete() {
  return new Promise((resolve) => {
    const modal = $('delete-modal');
    if (!modal) { resolve(window.confirm('Are you sure you want to delete this item?')); return; }
    modal.classList.remove('hidden'); modal.classList.add('flex');
    const finish = (answer) => { modal.classList.add('hidden'); modal.classList.remove('flex'); resolve(answer); };
    $('delete-confirm').onclick = () => finish(true);
    $('delete-cancel').onclick = () => finish(false);
  });
}

function bindCrudForm({ form, ids, table, list, fields, status, cancel, frenchFields = [] }) {
  const formEl = $(form);
  if (!formEl) return;
  formEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus($(status), 'Saving...');
    let payload = Object.fromEntries(Object.entries(fields).map(([column, field]) => [
      column,
      typeof field === 'function' ? field() : $(field).value.trim(),
    ]));
    try {
      if (frenchFields.length) payload = withFrenchTranslations(payload, frenchFields);
      const id = $(ids).value;
      const query = id ? supabase.from(table).update(payload).eq('id', id) : supabase.from(table).insert(payload);
      const { error } = await query;
      if (error) throw error;
      formEl.reset();
      $(ids).value = '';
      translationCacheByForm.delete(form);
      $(cancel)?.classList.add('hidden');
      setStatus($(status), 'Saved successfully!', 'success');
      await list();
    } catch (error) {
      setStatus($(status), error.message, 'error');
    }
  });
  $(cancel)?.addEventListener('click', () => {
    formEl.reset();
    $(ids).value = '';
    translationCacheByForm.delete(form);
    $(cancel).classList.add('hidden');
  });
}

let experienceItems = [];

async function fetchExperience() {
  const { data, error } = await supabase.from(TABLES.experience).select('*').order('sort_order', { ascending: false }).order('year', { ascending: false });
  const list = $('admin-experience-list');
  if (error) {
    if (list) list.innerHTML = `<p class="text-red-500">${error.message}</p>`;
    return;
  }
  experienceItems = data || [];
  list.innerHTML = experienceItems.map((item, index) => `<article class="glass rounded-lg p-4 border border-line">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0 flex-1"><p class="font-mono text-xs text-accent-bright">${escapeHtml(frenchValue(item, 'year'))}</p><h3 class="font-display break-words">${escapeHtml(frenchValue(item, 'title'))}</h3><p class="text-sm text-muted">${escapeHtml(frenchValue(item, 'description') || '')}</p></div>
      <div class="flex items-center gap-2">
        <label class="sr-only" for="experience-order-${escapeHtml(item.id)}">Ordre de tri pour ${escapeHtml(frenchValue(item, 'title'))}</label>
        <input id="experience-order-${escapeHtml(item.id)}" data-experience-order="${escapeHtml(item.id)}" type="number" step="1" value="${Number(item.sort_order) || 0}" class="admin-input w-24" aria-label="Ordre de tri pour ${escapeHtml(frenchValue(item, 'title'))}" />
        <button type="button" data-move-experience="${escapeHtml(item.id)}" data-direction="-1" ${index === 0 ? 'disabled' : ''} class="min-h-11 min-w-11 rounded-md border border-line text-sm text-accent-bright disabled:opacity-40" aria-label="Déplacer ${escapeHtml(frenchValue(item, 'title'))} vers le haut" title="Monter">↑</button>
        <button type="button" data-move-experience="${escapeHtml(item.id)}" data-direction="1" ${index === experienceItems.length - 1 ? 'disabled' : ''} class="min-h-11 min-w-11 rounded-md border border-line text-sm text-accent-bright disabled:opacity-40" aria-label="Déplacer ${escapeHtml(frenchValue(item, 'title'))} vers le bas" title="Descendre">↓</button>
      </div>
    </div>
    <p class="mt-2 text-xs text-muted">${escapeHtml(({ experience: 'Expérience professionnelle', education: 'Formation', internship: 'Stage', role: 'Poste' })[item.type] || item.type)} · Ordre ${Number(item.sort_order) || 0}</p>
    <div class="flex gap-4 mt-2"><button data-edit-experience="${escapeHtml(item.id)}" class="min-h-11 text-sm text-accent-bright">Modifier</button><button data-delete-experience="${escapeHtml(item.id)}" class="min-h-11 text-sm text-red-400">Supprimer</button></div>
  </article>`).join('') || '<p class="text-sm text-muted">Aucune expérience ni formation pour le moment.</p>';
  list.querySelectorAll('[data-delete-experience]').forEach((button) => button.addEventListener('click', () => deleteRecord(TABLES.experience, button.dataset.deleteExperience, fetchExperience)));
  list.querySelectorAll('[data-edit-experience]').forEach((button) => button.addEventListener('click', async () => {
    try {
      const { data: item, error: itemError } = await supabase.from(TABLES.experience).select('*').eq('id', button.dataset.editExperience).single();
      if (itemError) throw itemError;
      if (!item) throw new Error('Experience entry was not found.');
      $('experience-id').value = item.id;
      translationCacheByForm.set('experience-form', item.translations || {});
      $('experience-year').value = frenchValue(item, 'year') || '';
      $('experience-title').value = frenchValue(item, 'title') || '';
      $('experience-type').value = item.type;
      $('experience-description').value = frenchValue(item, 'description') || '';
      $('experience-order').value = Number(item.sort_order) || 0;
      $('experience-form-heading').textContent = 'Modifier une expérience ou une formation';
      $('experience-cancel').classList.remove('hidden');
      $('experience-year').focus();
    } catch (editError) {
      showToast(editError.message, 'error');
    }
  }));
  list.querySelectorAll('[data-move-experience]').forEach((button) => button.addEventListener('click', () => {
    void moveExperience(button.dataset.moveExperience, Number(button.dataset.direction));
  }));
  list.querySelectorAll('[data-experience-order]').forEach((input) => input.addEventListener('change', () => {
    void updateExperienceOrder(input.dataset.experienceOrder, input.value);
  }));
  if (!$('experience-id').value) $('experience-order').value = nextExperienceOrder();
}

async function fetchSkills() {
  const { data, error } = await supabase.from(TABLES.skills).select('*').order('name');
  const list = $('admin-skills-list');
  if (error) {
    if (list) list.innerHTML = `<p class="text-red-500">${error.message}</p>`;
    return;
  }
  list.innerHTML = (data || []).map((item) => `<div class="glass rounded-lg p-3 border border-line"><p class="font-display">${escapeHtml(frenchValue(item, 'name'))}</p><p class="text-xs text-muted">${escapeHtml(frenchValue(item, 'category'))}</p><div class="flex gap-3 mt-2"><button data-edit-skill="${escapeHtml(item.id)}" class="text-xs text-accent-bright">Modifier</button><button data-delete-skill="${escapeHtml(item.id)}" class="text-xs text-red-400">Supprimer</button></div></div>`).join('');
  list.querySelectorAll('[data-delete-skill]').forEach((button) => button.addEventListener('click', () => deleteRecord(TABLES.skills, button.dataset.deleteSkill, fetchSkills)));
  list.querySelectorAll('[data-edit-skill]').forEach((button) => button.addEventListener('click', async () => {
    const { data: item } = await supabase.from(TABLES.skills).select('*').eq('id', button.dataset.editSkill).single();
    if (!item) return;
    $('skill-id').value = item.id;
    translationCacheByForm.set('skill-form', item.translations || {});
    $('skill-name').value = frenchValue(item, 'name') || '';
    $('skill-category').value = frenchValue(item, 'category') || '';
    $('skill-logo-url').value = item.logo_url || '';
    $('skill-cancel').classList.remove('hidden');
  }));
}

function nextExperienceOrder() {
  return experienceItems.length ? Math.max(...experienceItems.map((item) => Number(item.sort_order) || 0)) + 10 : 10;
}

function resetExperienceForm() {
  $('experience-form').reset();
  $('experience-id').value = '';
  $('experience-order').value = nextExperienceOrder();
  $('experience-form-heading').textContent = 'Add Experience / Education';
  $('experience-cancel').classList.add('hidden');
  translationCacheByForm.delete('experience-form');
}

async function moveExperience(id, direction) {
  const reordered = [...experienceItems];
  const currentIndex = reordered.findIndex((item) => item.id === id);
  const targetIndex = currentIndex + direction;
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= reordered.length) return;
  [reordered[currentIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[currentIndex]];
  try {
    const updates = await Promise.all(reordered.map((item, index) => supabase.from(TABLES.experience)
      .update({ sort_order: (reordered.length - index) * 10 })
      .eq('id', item.id)));
    const updateError = updates.find(({ error }) => error)?.error;
    if (updateError) throw updateError;
    await fetchExperience();
  } catch (error) {
    showToast(`Could not reorder experience: ${error.message}`, 'error');
    await fetchExperience();
  }
}

async function updateExperienceOrder(id, value) {
  const order = Number(value);
  if (!Number.isSafeInteger(order)) {
    showToast('Sort order must be a whole number.', 'error');
    await fetchExperience();
    return;
  }
  try {
    const { data: conflict, error: conflictError } = await supabase.from(TABLES.experience)
      .select('id').eq('sort_order', order).neq('id', id).limit(1);
    if (conflictError) throw conflictError;
    if (conflict?.length) throw new Error('Each entry must have a unique sort order.');
    const { error } = await supabase.from(TABLES.experience).update({ sort_order: order }).eq('id', id);
    if (error) throw error;
    await fetchExperience();
  } catch (error) {
    showToast(error.message, 'error');
    await fetchExperience();
  }
}

const experienceForm = $('experience-form');
experienceForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const order = Number($('experience-order').value);
  if (!Number.isSafeInteger(order)) {
    setStatus($('experience-status'), 'Sort order must be a whole number.', 'error');
    return;
  }
  setStatus($('experience-status'), 'Enregistrement…');
  const payload = {
    year: $('experience-year').value.trim(),
    title: $('experience-title').value.trim(),
    type: $('experience-type').value,
    description: $('experience-description').value.trim(),
    sort_order: order,
  };
  const frenchPayload = withFrenchTranslations(payload, ['year', 'title', 'description']);
  try {
    const id = $('experience-id').value;
    const query = id
      ? supabase.from(TABLES.experience).update(frenchPayload).eq('id', id)
      : supabase.from(TABLES.experience).insert(frenchPayload);
    const { error } = await query;
    if (error) throw error;
    resetExperienceForm();
    setStatus($('experience-status'), 'Enregistrement réussi.', 'success');
    await fetchExperience();
  } catch (error) {
    setStatus($('experience-status'), error.message, 'error');
  }
});
$('experience-cancel')?.addEventListener('click', resetExperienceForm);
$('experience-add-new')?.addEventListener('click', () => {
  resetExperienceForm();
  $('experience-year').focus();
  $('experience-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
bindCrudForm({ form: 'skill-form', ids: 'skill-id', table: TABLES.skills, list: fetchSkills, status: 'skill-status', cancel: 'skill-cancel', fields: {
  name: 'skill-name',
  category: 'skill-category',
  logo_url: 'skill-logo-url',
}, frenchFields: ['name', 'category'] });

async function refreshDashboard() {
  await Promise.all([fetchPortfolioItems(), fetchHeroModelSetting(), fetchBlogPosts(), fetchExperience(), fetchSkills(), fetchServices(), fetchSoftware(), fetchSocialLinks(), fetchAnalytics()]);
}

function initAdminTabs() {
  document.querySelectorAll('[data-admin-tab]').forEach((tab) => tab.addEventListener('click', () => {
    const target = tab.dataset.adminTab;
    document.querySelectorAll('.admin-nav-link').forEach((item) => item.classList.toggle('active', item.dataset.adminTab === target));
    document.querySelectorAll('.admin-tab').forEach((item) => item.className = 'admin-tab px-3 py-2 rounded-md border border-line text-muted text-sm');
    document.querySelectorAll(`.admin-tab[data-admin-tab="${target}"]`).forEach((item) => item.className = 'admin-tab active px-3 py-2 rounded-md border border-accent-bright text-accent-bright text-sm');
    document.querySelectorAll('[data-admin-panel]').forEach((panel) => panel.classList.toggle('hidden', panel.dataset.adminPanel !== target));
  }));
  document.querySelector('[data-admin-tab="overview"]')?.click();
}

function bindManagedForm({ form, id, table, fields, list, status, cancel, frenchFields = [] }) {
  const formElement = $(form);
  if (!formElement) return;
  formElement.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus($(status), 'Enregistrement…');
    let payload = Object.fromEntries(Object.entries(fields).map(([column, field]) => [column, typeof field === 'function' ? field() : $(field).value.trim()]));
    try {
      if (frenchFields.length) payload = withFrenchTranslations(payload, frenchFields);
      const recordId = $(id).value;
      const query = recordId ? supabase.from(table).update(payload).eq('id', recordId) : supabase.from(table).insert(payload);
      const { error } = await query;
      if (error) throw error;
      formElement.reset(); $(id).value = ''; translationCacheByForm.delete(form); $(cancel)?.classList.add('hidden'); setStatus($(status), 'Enregistrement réussi.', 'success'); await list();
    } catch (error) { setStatus($(status), error.message, 'error'); }
  });
  $(cancel)?.addEventListener('click', () => { formElement.reset(); $(id).value = ''; translationCacheByForm.delete(form); $(cancel).classList.add('hidden'); });
}

async function fetchServices() {
  const { data, error } = await supabase.from('services').select('*').order('sort_order'); const list = $('admin-services-list');
  if (error) { if (list) list.innerHTML = `<p class="text-red-500">${error.message}</p>`; return; }
  list.innerHTML = (data || []).map((item) => `<div class="glass rounded-lg p-4 border border-line"><p class="font-mono text-xs text-accent-bright">${escapeHtml(item.code)} · ${{ active: 'Actif', soon: 'Bientôt disponible' }[item.status] || escapeHtml(item.status)}</p><h3 class="font-display">${escapeHtml(frenchValue(item, 'title'))}</h3><p class="text-sm text-muted">${escapeHtml(frenchValue(item, 'description') || '')}</p><div class="flex gap-3 mt-2"><button data-edit-service="${escapeHtml(item.id)}" class="text-xs text-accent-bright">Modifier</button><button data-delete-service="${escapeHtml(item.id)}" class="text-xs text-red-400">Supprimer</button></div></div>`).join('');
  list.querySelectorAll('[data-delete-service]').forEach((button) => button.addEventListener('click', () => deleteRecord('services', button.dataset.deleteService, fetchServices)));
  list.querySelectorAll('[data-edit-service]').forEach((button) => button.addEventListener('click', async () => {
    const { data: item, error: itemError } = await supabase.from('services').select('*').eq('id', button.dataset.editService).single();
    if (itemError) { showToast(itemError.message, 'error'); return; }
    if (!item) return;
    $('service-id').value = item.id;
    translationCacheByForm.set('service-form', item.translations || {});
    $('service-code').value = item.code;
    $('service-title').value = frenchValue(item, 'title') || '';
    $('service-description').value = frenchValue(item, 'description') || '';
    $('service-tags').value = normalizeTags(frenchValue(item, 'tags')).join(', ');
    $('service-status').value = item.status;
    $('service-order').value = item.sort_order;
    $('service-cancel').classList.remove('hidden');
  }));
  $('overview-services').textContent = (data || []).filter((item) => item.status === 'active').length;
}

async function fetchSoftware() {
  const { data, error } = await supabase.from('software').select('*').order('sort_order'); const list = $('admin-software-list');
  if (error) { if (list) list.innerHTML = `<p class="text-red-500">${error.message}</p>`; return; }
  list.innerHTML = (data || []).map((item) => `<div class="glass rounded-lg p-4 border border-line flex items-center gap-3">${item.logo_url ? `<img src="${escapeHtml(item.logo_url)}" class="w-10 h-10 object-contain" alt="" />` : ''}<div class="flex-1"><h3 class="font-display">${escapeHtml(frenchValue(item, 'name'))}</h3><p class="text-xs text-muted">${{ active: 'Actif', soon: 'Bientôt disponible' }[item.status] || escapeHtml(item.status)}</p></div><button data-edit-software="${escapeHtml(item.id)}" class="text-xs text-accent-bright">Modifier</button><button data-delete-software="${escapeHtml(item.id)}" class="text-xs text-red-400">Supprimer</button></div>`).join('');
  list.querySelectorAll('[data-delete-software]').forEach((button) => button.addEventListener('click', () => deleteRecord('software', button.dataset.deleteSoftware, fetchSoftware)));
  list.querySelectorAll('[data-edit-software]').forEach((button) => button.addEventListener('click', async () => { const { data: item, error: itemError } = await supabase.from('software').select('*').eq('id', button.dataset.editSoftware).single(); if (itemError) { showToast(itemError.message, 'error'); return; } if (!item) return; $('software-id').value = item.id; $('software-name').value = frenchValue(item, 'name') || ''; $('software-logo').value = item.logo_url || ''; $('software-status').value = item.status; $('software-order').value = item.sort_order; $('software-cancel').classList.remove('hidden'); }));
  $('overview-software').textContent = data?.length || 0;
}

async function fetchSocialLinks() {
  const { data, error } = await supabase.from('social_links').select('*').order('sort_order'); const list = $('admin-social-list');
  if (error) { if (list) list.innerHTML = `<p class="text-red-500">${error.message}</p>`; return; }
  list.innerHTML = (data || []).map((item) => `<div class="glass rounded-lg p-4 border border-line"><p class="font-mono text-xs text-accent-bright">${escapeHtml(frenchValue(item, 'label'))}</p><p class="text-sm text-muted break-all">${escapeHtml(item.url || '')}</p><p class="text-xs text-muted">${escapeHtml(frenchValue(item, 'subtext') || '')}</p><div class="flex gap-3 mt-2"><button data-edit-social="${escapeHtml(item.id)}" class="text-xs text-accent-bright">Modifier</button><button data-delete-social="${escapeHtml(item.id)}" class="text-xs text-red-400">Supprimer</button></div></div>`).join('');
  list.querySelectorAll('[data-delete-social]').forEach((button) => button.addEventListener('click', () => deleteRecord('social_links', button.dataset.deleteSocial, fetchSocialLinks)));
  list.querySelectorAll('[data-edit-social]').forEach((button) => button.addEventListener('click', async () => { const { data: item, error: itemError } = await supabase.from('social_links').select('*').eq('id', button.dataset.editSocial).single(); if (itemError) { showToast(itemError.message, 'error'); return; } if (!item) return; $('social-id').value = item.id; $('social-slug').value = item.slug; $('social-label').value = frenchValue(item, 'label') || ''; $('social-url').value = item.url || ''; $('social-subtext').value = frenchValue(item, 'subtext') || ''; $('social-order').value = item.sort_order; $('social-cancel').classList.remove('hidden'); }));
}

async function fetchAnalytics() {
  const { data, error } = await supabase.from('analytics_events').select('event_type,target'); if (error) return;
  const events = data || []; const count = (type) => events.filter((event) => event.event_type === type).length;
  $('analytics-views').textContent = count('page_view'); $('analytics-clicks').textContent = count('click'); $('analytics-contacts').textContent = count('contact_submit');
  $('analytics-breakdown').textContent = events.length ? `Tracked events: ${events.length}` : 'No analytics events recorded yet.';
  const { count: messageCount } = await supabase.from('contact_messages').select('*', { count: 'exact', head: true });
  $('overview-messages').textContent = messageCount || 0;
  const total = Math.max(events.length, 1);
  $('analytics-views-bar').style.width = `${Math.min(100, countEvent(events, 'page_view') / total * 100)}%`;
  $('analytics-clicks-bar').style.width = `${Math.min(100, countEvent(events, 'click') / total * 100)}%`;
  $('analytics-contacts-bar').style.width = `${Math.min(100, countEvent(events, 'contact_submit') / total * 100)}%`;
  const { data: messages } = await supabase.from('contact_messages').select('*').order('created_at', { ascending: false });
  const messagesList = $('admin-messages-list');
  if (messagesList) messagesList.innerHTML = (messages || []).map((message) => `<article class="border-b border-line pb-3"><div class="flex justify-between gap-3"><strong class="text-sm">${escapeHtml(message.name)}</strong><time class="text-xs text-muted">${escapeHtml(new Date(message.created_at).toLocaleDateString())}</time></div><p class="text-xs text-muted mt-1">${escapeHtml(message.email)}</p><p class="text-sm mt-2">${escapeHtml(message.message)}</p></article>`).join('') || '<p class="text-sm text-muted">No messages yet.</p>';
}

function countEvent(events, type) { return events.filter((event) => event.event_type === type).length; }

function initAdminTheme() {
  const toggle = $('admin-theme-toggle');
  const apply = (theme) => {
    document.body.classList.toggle('admin-light', theme === 'light');
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem('apex-admin-theme', theme);
    if (toggle) toggle.textContent = theme === 'light' ? '●' : '◐';
  };
  apply(localStorage.getItem('apex-admin-theme') || 'dark');
  toggle?.addEventListener('click', () => apply(document.body.classList.contains('admin-light') ? 'dark' : 'light'));
}

function initSidebarToggle() {
  const toggle = $('admin-sidebar-toggle');
  const sidebar = document.querySelector('.admin-sidebar');
  if (!toggle || !sidebar) return;

  const applyCollapsed = (collapsed) => {
    document.body.classList.toggle('admin-sidebar-collapsed', collapsed);
    sidebar.classList.toggle('collapsed', collapsed);
    toggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    toggle.textContent = collapsed ? '›' : '≡';
  };

  applyCollapsed(false);
  toggle.addEventListener('click', () => applyCollapsed(!document.body.classList.contains('admin-sidebar-collapsed')));
}

function initListFilters() {
  const filterList = (inputId, listId, selectId) => {
    const input = $(inputId); const list = $(listId); const select = selectId ? $(selectId) : null;
    const apply = () => {
      const search = input?.value.toLowerCase() || ''; const category = select?.value || '';
      list?.querySelectorAll(':scope > div').forEach((item) => item.classList.toggle('hidden', !item.textContent.toLowerCase().includes(search) || Boolean(category && !item.textContent.includes(category))));
    };
    input?.addEventListener('input', apply); select?.addEventListener('change', apply);
  };
  filterList('portfolio-search', 'admin-items-list', 'portfolio-filter');
  filterList('blog-search', 'admin-blog-list');
  filterList('experience-search', 'admin-experience-list');
  filterList('skills-search', 'admin-skills-list');
  filterList('services-search', 'admin-services-list');
  filterList('software-search', 'admin-software-list');
  filterList('messages-search', 'admin-messages-list');
}

bindManagedForm({ form: 'service-form', id: 'service-id', table: TABLES.services, status: 'service-status-message', cancel: 'service-cancel', list: fetchServices, fields: {
  code: 'service-code',
  title: 'service-title',
  description: 'service-description',
  tags: () => normalizeTags($('service-tags').value),
  status: 'service-status',
  sort_order: () => Number($('service-order').value),
}, frenchFields: ['title', 'description', 'tags'] });
bindManagedForm({ form: 'software-form', id: 'software-id', table: 'software', status: 'software-status-message', cancel: 'software-cancel', list: fetchSoftware, fields: {
  name: 'software-name', logo_url: 'software-logo', status: 'software-status', sort_order: 'software-order',
}, frenchFields: ['name'] });
bindManagedForm({ form: 'social-form', id: 'social-id', table: 'social_links', status: 'social-status-message', cancel: 'social-cancel', list: fetchSocialLinks, fields: {
  slug: 'social-slug', label: 'social-label', url: 'social-url', subtext: 'social-subtext', sort_order: 'social-order',
}, frenchFields: ['label', 'subtext'] });

async function translateExistingAdminContent() {
  const button = $('translate-existing-content');
  const status = $('translate-existing-status');
  const tables = [
    { table: TABLES.portfolio, fields: ['title', 'description', 'material', 'software', 'manufacturing_method', 'file_type', 'tags'] },
    { table: TABLES.experience, fields: ['year', 'title', 'description'] },
    { table: TABLES.skills, fields: ['name', 'category'] },
    { table: TABLES.blog, fields: ['title', 'tags', 'excerpt', 'content'] },
    { table: TABLES.services, fields: ['title', 'description', 'tags'] },
    { table: 'software', fields: ['name'] },
    { table: 'social_links', fields: ['label', 'subtext'] },
  ];
  button.disabled = true;
  status.textContent = 'Checking saved records…';
  status.className = 'mt-2 text-sm min-h-[1.25rem] text-muted';
  let translatedCount = 0;
  try {
    for (const { table, fields } of tables) {
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const { data: records, error: selectError } = await supabase.from(table)
          .select('*')
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (selectError) throw new Error(`Could not read ${table}: ${selectError.message}`);
        if (!records?.length) break;
        for (const record of records) {
          const missingFrench = fields.some((field) => {
            const value = record[field];
            const hasSource = (typeof value === 'string' && value.trim())
              || (Array.isArray(value) && value.some((entry) => typeof entry === 'string' && entry.trim()));
            if (!hasSource) return false;
            return !isNonEmptyTranslation(record.translations?.fr?.[field]);
          });
          const localized = missingFrench
            ? await translateAdminFields(record, fields, `bulk:${table}:${record.id}`)
            : record;
          const updatePayload = { translations: localized.translations || {} };
          fields.forEach((field) => {
            if (isNonEmptyTranslation(updatePayload.translations.fr?.[field])) {
              updatePayload[field] = updatePayload.translations.fr[field];
            }
          });
          const unchanged = !missingFrench && fields.every((field) => {
            const french = updatePayload.translations.fr?.[field];
            return !isNonEmptyTranslation(french) || JSON.stringify(record[field]) === JSON.stringify(french);
          });
          if (unchanged) continue;

          const { error: updateError } = await supabase.from(table)
            .update(updatePayload)
            .eq('id', record.id);
          if (updateError) throw new Error(`Could not save translations for ${table} record ${record.id}: ${updateError.message}`);
          translatedCount += 1;
          status.textContent = `Traduit ${translatedCount} élément${translatedCount === 1 ? '' : 's'}…`;
        }
        if (records.length < pageSize) break;
      }
    }
    status.textContent = translatedCount
      ? `${translatedCount} élément${translatedCount === 1 ? '' : 's'} converti${translatedCount === 1 ? '' : 's'} en français.`
      : 'Tout le contenu enregistré est déjà en français.';
    status.className = 'mt-2 text-sm min-h-[1.25rem] text-emerald-500';
  } catch (error) {
    status.textContent = `${error.message} ${translatedCount} élément${translatedCount === 1 ? '' : 's'} converti${translatedCount === 1 ? '' : 's'} avant l’erreur.`;
    status.className = 'mt-2 text-sm min-h-[1.25rem] text-red-500';
  } finally {
    button.disabled = false;
  }
}
$('translate-existing-content')?.addEventListener('click', translateExistingAdminContent);

initAdminTabs();
initAdminTheme();
initSidebarToggle();
initListFilters();

loginForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus(loginStatus, 'Authentification…');
  const { error } = await supabase.auth.signInWithPassword({ email: $('login-email').value, password: $('login-password').value });
  if (error) setStatus(loginStatus, error.message, 'error');
  else showDashboard();
});
logoutBtn?.addEventListener('click', async () => { await supabase.auth.signOut(); showLogin(); });
supabase.auth.getSession().then(({ data: { session } }) => session ? showDashboard() : showLogin());
