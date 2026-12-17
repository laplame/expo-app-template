import type { UiLanguage } from '../i18n/uiStrings';

export type TranslateResult = { text: string; sourceLang: string };

/** Traducciones en curso/resueltas por sesión, para no repetir la misma llamada al reusar
 * posts entre scrolls (FlatList remonta celdas) ni al re-renderizar. */
const cache = new Map<string, Promise<TranslateResult | null>>();

async function fetchTranslation(text: string, target: UiLanguage): Promise<TranslateResult | null> {
  try {
    const url =
      'https://translate.googleapis.com/translate_a/single' +
      `?client=gtx&sl=auto&tl=${target}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    const chunks = Array.isArray(data) && Array.isArray(data[0]) ? (data[0] as unknown[]) : [];
    const translated = chunks
      .map((chunk) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
      .join('');
    const sourceLang =
      Array.isArray(data) && typeof (data as unknown[])[2] === 'string' ? ((data as unknown[])[2] as string) : '';
    if (!translated.trim()) return null;
    return { text: translated, sourceLang };
  } catch {
    return null;
  }
}

/**
 * Traduce `text` a `target` con el endpoint público (no oficial) de Google Translate: sin API
 * key, sin costo, pensado para un volumen bajo/medio de posts de un feed. Si falla o no hace
 * falta traducir, el llamador debe seguir mostrando el texto original (falla en silencio).
 */
export function translateText(text: string, target: UiLanguage): Promise<TranslateResult | null> {
  const trimmed = text.trim();
  if (!trimmed) return Promise.resolve(null);
  const key = `${target}:${trimmed}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const promise = fetchTranslation(trimmed, target);
  cache.set(key, promise);
  return promise;
}

const LANGUAGE_NAMES: Record<string, { es: string; en: string }> = {
  en: { es: 'inglés', en: 'English' },
  es: { es: 'español', en: 'Spanish' },
  pt: { es: 'portugués', en: 'Portuguese' },
  fr: { es: 'francés', en: 'French' },
  de: { es: 'alemán', en: 'German' },
  it: { es: 'italiano', en: 'Italian' },
  ru: { es: 'ruso', en: 'Russian' },
  ja: { es: 'japonés', en: 'Japanese' },
  ko: { es: 'coreano', en: 'Korean' },
  zh: { es: 'chino', en: 'Chinese' },
  'zh-cn': { es: 'chino', en: 'Chinese' },
  'zh-tw': { es: 'chino', en: 'Chinese' },
  ar: { es: 'árabe', en: 'Arabic' },
  nl: { es: 'neerlandés', en: 'Dutch' },
  tr: { es: 'turco', en: 'Turkish' },
  pl: { es: 'polaco', en: 'Polish' },
  uk: { es: 'ucraniano', en: 'Ukrainian' },
  sv: { es: 'sueco', en: 'Swedish' },
  hi: { es: 'hindi', en: 'Hindi' },
  id: { es: 'indonesio', en: 'Indonesian' },
};

/** Nombre legible de un código de idioma (sl que devuelve el endpoint de traducción), en el idioma de la UI. */
export function languageDisplayName(code: string, uiLang: UiLanguage): string {
  const entry = LANGUAGE_NAMES[code.toLowerCase()];
  if (entry) return entry[uiLang];
  return code.toUpperCase();
}
