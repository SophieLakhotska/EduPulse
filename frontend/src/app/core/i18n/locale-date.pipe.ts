import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from './i18n.service';

/**
 * Locale-aware replacement for the hardcoded `toLocaleString('en-US')` calls.
 * Impure so dates re-render when the UI language switches.
 */
@Pipe({ name: 'localeDate', standalone: true, pure: false })
export class LocaleDatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(
    value: string | number | Date | null | undefined,
    preset: 'dateTime' | 'short' | 'date' = 'short',
  ): string {
    if (value === null || value === undefined || value === '') return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    const locale = this.i18n.locale();
    switch (preset) {
      case 'date':
        return d.toLocaleDateString(locale);
      case 'dateTime':
        return d.toLocaleString(locale);
      default:
        return d.toLocaleString(locale, {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
    }
  }
}
