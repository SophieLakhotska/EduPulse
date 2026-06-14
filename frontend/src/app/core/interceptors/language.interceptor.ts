import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';

// Tells the backend which UI language the user is in. The backend uses it for
// LLM content that is not tied to a single group (daily question, cross-group
// student report); group-bound content uses the group's own language instead.
export const languageInterceptor: HttpInterceptorFn = (req, next) => {
  const lang = inject(I18nService).lang();
  return next(req.clone({ setHeaders: { 'Accept-Language': lang } }));
};
