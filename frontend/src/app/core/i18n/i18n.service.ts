import { Injectable, inject, signal } from '@angular/core';
import { PrimeNGConfig } from 'primeng/api';
import { en } from './translations/en';
import { uk } from './translations/uk';

export type Lang = 'en' | 'uk';

const STORAGE_KEY = 'edupulse.lang';

// Minimal PrimeNG built-in texts we actually render (confirm dialogs, tables).
const PRIMENG_EN = {
  accept: 'Yes',
  reject: 'No',
  emptyMessage: 'No results found',
  emptyFilterMessage: 'No results found',
};
const PRIMENG_UK = {
  accept: 'Так',
  reject: 'Ні',
  emptyMessage: 'Нічого не знайдено',
  emptyFilterMessage: 'Нічого не знайдено',
};

function loadInitial(): Lang {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'uk' ? 'uk' : 'en';
  } catch {
    return 'en';
  }
}

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly primeng = inject(PrimeNGConfig);
  private readonly _lang = signal<Lang>(loadInitial());
  /** Current UI language. Components read this signal to react to switches. */
  readonly lang = this._lang.asReadonly();

  constructor() {
    this.applySideEffects(this._lang());
  }

  setLang(lang: Lang): void {
    if (lang === this._lang()) return;
    this._lang.set(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* private mode etc. — non-fatal */
    }
    this.applySideEffects(lang);
  }

  /**
   * Translate a flat dotted key with optional {token} interpolation.
   * Falls back to the English dictionary, then to the key itself, so a
   * missing translation is visible but never breaks rendering.
   */
  t(key: string, params?: Record<string, string | number>): string {
    const dict: Record<string, string> = this._lang() === 'uk' ? uk : en;
    let text = dict[key] ?? (en as Record<string, string>)[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.split(`{${k}}`).join(String(v));
      }
    }
    return text;
  }

  /** BCP-47 locale for date/number formatting. */
  locale(): string {
    return this._lang() === 'uk' ? 'uk-UA' : 'en-US';
  }

  private applySideEffects(lang: Lang): void {
    document.documentElement.lang = lang;
    this.primeng.setTranslation(lang === 'uk' ? PRIMENG_UK : PRIMENG_EN);
  }
}
