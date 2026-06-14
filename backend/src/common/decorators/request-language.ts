import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Language } from '@prisma/client';

export type UiLang = 'en' | 'uk';

// Current UI language of the caller, taken from the Accept-Language header
// (set by the frontend's language interceptor). Used for LLM content that is
// NOT tied to a single group (daily question, cross-group student report);
// group-bound content uses the group's own immutable language instead.
export const RequestLanguage = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UiLang => {
    const raw = ctx.switchToHttp().getRequest()?.headers?.['accept-language'];
    const value = (Array.isArray(raw) ? raw[0] : (raw ?? '')).toLowerCase();
    return value.startsWith('uk') ? 'uk' : 'en';
  },
);

export function toPrismaLang(lang: UiLang): Language {
  return lang === 'uk' ? 'UK' : 'EN';
}
