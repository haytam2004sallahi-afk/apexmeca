export function localizeFields(record, locale, fields) {
  const localized = record?.translations?.[locale];
  if (!localized || typeof localized !== 'object') return { ...record };

  return fields.reduce((result, field) => {
    const translated = localized[field];
    if (Array.isArray(translated) && translated.length) result[field] = translated;
    else if (typeof translated === 'string' && translated.trim()) result[field] = translated;
    return result;
  }, { ...record });
}
