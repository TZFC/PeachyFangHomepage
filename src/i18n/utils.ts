import { ui, defaultLang } from './ui';

export type SupportedLang = keyof typeof ui;
export const SUPPORTED_LANGS: readonly SupportedLang[] = ['zh', 'en'];
export const LOCALIZED_ROUTES = new Set(['selfie', 'photo', 'emoticons']);

export function getLangFromUrl(url: URL): SupportedLang {
  const [, lang] = url.pathname.split('/');
  if (lang in ui) return lang as SupportedLang;
  return defaultLang;
}

export function useTranslations(lang: SupportedLang) {
  return function t(key: keyof typeof ui[typeof defaultLang]) {
    return ui[lang][key] || ui[defaultLang][key];
  };
}

function getCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(';');
  for (const part of cookies) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function detectPreferredLang(request: Request): SupportedLang {
  // 1. Respect explicit user preference saved via language toggle cookie
  const cookieLang = getCookieValue(request.headers.get('cookie'), 'siteLang');
  if (cookieLang && cookieLang in ui) {
    return cookieLang as SupportedLang;
  }

  // 2. Parse Accept-Language header ordered by q-weight
  const acceptLang = request.headers.get('accept-language');
  if (acceptLang) {
    const weighted = acceptLang
      .split(',')
      .map((entry, idx) => {
        const [rawTag, ...params] = entry.trim().split(';');
        let q = 1.0;
        for (const p of params) {
          const [k, v] = p.trim().split('=');
          if (k === 'q' && v !== undefined) {
            const parsed = Number.parseFloat(v);
            if (!Number.isNaN(parsed)) q = parsed;
          }
        }
        return { tag: rawTag.trim().toLowerCase(), q, idx };
      })
      .filter((item) => item.tag.length > 0 && item.q > 0)
      .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.idx - b.idx));

    for (const { tag } of weighted) {
      if (tag.startsWith('zh')) return 'zh';
      if (tag.startsWith('en')) return 'en';
    }
  }

  return defaultLang;
}

export function createLangRedirectResponse(targetPath: string, requestUrl: URL): Response {
  const location = `${targetPath}${requestUrl.search}`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      Vary: 'Accept-Language, Cookie',
      'Cache-Control': 'no-store',
    },
  });
}
