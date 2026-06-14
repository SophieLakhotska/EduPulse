import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from './i18n.service';

/**
 * `{{ 'nav.dashboard' | t }}` / `{{ 'x.count' | t:{count: 3} }}`
 * Impure on purpose: re-evaluates on change detection so every binding
 * re-renders immediately when the language signal flips.
 */
@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
