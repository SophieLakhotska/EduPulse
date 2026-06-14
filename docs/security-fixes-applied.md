# EduPulse — Закриті критичні діри безпеки

Документ описує **виправлення критичних діаних безпеки**, виявлених у `docs/security-audit.md`. Кожен пункт містить:
- **Що було** — проблема до виправлення
- **Що стало** — реалізоване виправлення
- **Файли** — конкретні рядки коду
- **Як перевірити** — спосіб валідації

**Дата виправлень:** 2026-05-15
**Тестування:** 155 unit + 45 e2e тестів — всі зелені після змін
**Локальний dev** — повна сумісність зі стандартним `npm run start:dev`

---

## 1. CORS обмежено на конкретні origins

### Було
```typescript
// backend/src/main.ts
app.enableCors();  // = Access-Control-Allow-Origin: *
```
**Ризик:** будь-який сайт у браузері може робити запити до API від імені залогіненого користувача (якщо у нього є токен). Хоча JWT в `Authorization` header частково захищає, відкритий CORS — це antipattern і автоматичний red flag на code review.

### Стало
```typescript
const corsOriginsEnv = process.env.FRONTEND_ORIGIN ?? 'http://localhost:4200';
const corsOrigins = corsOriginsEnv.split(',').map((o) => o.trim()).filter(Boolean);
app.enableCors({
  origin: corsOrigins,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
  maxAge: 600,
});
```

**Файли:** `backend/src/main.ts:64-72`, `.env.example` (додано `FRONTEND_ORIGIN=http://localhost:4200`)

**Як перевірити:**
```bash
# Має пройти (origin = http://localhost:4200):
curl -v -H "Origin: http://localhost:4200" http://localhost:3000/api/v1/health

# Має заблокуватись (origin = evil.com):
curl -v -H "Origin: http://evil.com" http://localhost:3000/api/v1/health
# → response без Access-Control-Allow-Origin header → браузер блокує
```

---

## 2. Helmet middleware з кастомним CSP

### Було
**Жодних security headers:**
- ❌ Немає CSP — будь-який inline script може виконатись
- ❌ Немає `X-Frame-Options` — сайт можна iframe'нути для clickjacking
- ❌ Немає `X-Content-Type-Options` — браузер може MIME-sniffing
- ❌ Немає `Referrer-Policy` — referrer leak у third-party

### Стало
```typescript
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
```

**Файли:** `backend/src/main.ts:45-63`

**Що тепер виставляє backend (helmet defaults + наш CSP):**
- `Content-Security-Policy` — обмежує джерела скриптів/стилів
- `X-Frame-Options: SAMEORIGIN` (через `frame-ancestors: 'none'`)
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Strict-Transport-Security: max-age=15552000; includeSubDomains`
- `X-DNS-Prefetch-Control: off`
- `X-Download-Options: noopen`
- `X-Permitted-Cross-Domain-Policies: none`

**Чому CSP кастомний, а не дефолтний:**
- Angular `index.html` тягне Google Fonts → треба `style-src` дозволити `fonts.googleapis.com` і `font-src` дозволити `fonts.gstatic.com`
- PrimeNG inline styles → `'unsafe-inline'` для `style-src` (необхідне для Angular dev mode)
- `crossOriginResourcePolicy: cross-origin` — інакше file downloads з backend ламаються

**Як перевірити:**
```bash
curl -I http://localhost:3000/api/v1/health
# → має повертати headers: Content-Security-Policy, X-Frame-Options, X-Content-Type-Options, тощо
```

---

## 3. JSON body size limit

### Було
Express default behavior — без явного ліміту backend може приймати запити з body розміром у мегабайти. Атакер може DoS бекенд великими payload.

### Стало
```typescript
app.use(json({ limit: '256kb' }));
app.use(urlencoded({ extended: true, limit: '256kb' }));
```

**Файли:** `backend/src/main.ts:41-42`

**Чому 256kb:**
- Найбільший легітимний JSON-payload у проєкті — quiz з 10 питань × 5 опцій ≈ 5kb
- Tutor message — до 2000 символів ≈ 4kb
- Quiz-from-text — до 3000 символів ≈ 6kb
- 256kb — комфортний запас, але обмежує атаки на DoS через body

**Як перевірити:**
```bash
# Має повернути 413 Payload Too Large:
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d "$(head -c 300000 /dev/urandom | base64 | head -c 300000)"
```

**Multer файли** обмежені окремо — 25 MB через `FileInterceptor`, не зачіпає JSON ліміт.

---

## 4. Global exception filter

### Було
**NestJS default exception filter:**
- У відповідь клієнту йде stack trace при unhandled error
- Prisma error messages leak'аються — назви колонок, constraint names, SQL фрагменти
- Помилки 5xx не логуються структуровано

### Стало
Створено `backend/src/common/all-exceptions.filter.ts` (78 рядків), підключено через `app.useGlobalFilters(new AllExceptionsFilter())`.

**Поведінка:**
| Тип помилки | У dev | У production |
|---|---|---|
| `HttpException` (від nest) | пропускається як є | пропускається як є |
| `Prisma.PrismaClientKnownRequestError P2002` | 409 + `prismaCode` + stack | 409 "Resource already exists" |
| `Prisma.PrismaClientKnownRequestError P2025` | 404 + `prismaCode` + stack | 404 "Resource not found" |
| Інші Prisma errors | 400 + `prismaCode` + stack | 400 "Database request error" |
| `Prisma.PrismaClientValidationError` | 400 + stack | 400 "Invalid request payload" |
| Інша JS error | 500 + message + stack | 500 "Internal server error" |
| Невідомий object thrown | 500 + stack | 500 "Internal server error" |

**Усі 5xx логуються:** `[ERROR] POST /api/v1/foo → 500` + повний stack у логах сервера (НЕ у відповіді клієнту).

**Файли:** `backend/src/common/all-exceptions.filter.ts`, підключення у `backend/src/main.ts:84`

**Як перевірити:**
```bash
# У dev:
NODE_ENV=development npm run start:dev
curl http://localhost:3000/api/v1/nonexistent
# → побачиш повний path, error name, можливо stack

# У "проді":
NODE_ENV=production npm run start
# → у відповіді тільки statusCode + generic message, stack у логах сервера
```

---

## 5. Валідація JWT secret на boot

### Було
Backend стартував з будь-яким значенням `JWT_ACCESS_SECRET`. Якщо хтось скопіював `.env.example` без редагування — у проді працює з секретом `change-me-access-secret`, який публічно у репо. Будь-хто може підробити токени.

### Стало
```typescript
function validateBootSecrets(logger: Logger) {
  const isProd = process.env.NODE_ENV === 'production';
  const requiredSecrets = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const;

  for (const key of requiredSecrets) {
    const value = process.env[key];
    if (!value) {
      if (isProd) throw new Error(`${key} is not set`);
      logger.warn(`[boot] ${key} is not set — set it before production`);
      continue;
    }
    if (value.length < 32) {
      if (isProd) throw new Error(`${key} is shorter than 32 chars`);
      logger.warn(`[boot] ${key} is shorter than 32 chars — weak in production`);
    }
    if (DEFAULT_PLACEHOLDERS.has(value)) {
      if (isProd) throw new Error(`${key} is still a placeholder`);
      logger.warn(`[boot] ${key} is still a placeholder`);
    }
  }
}
```

**Логіка:**
| Стан | Dev (`NODE_ENV != 'production'`) | Production |
|---|---|---|
| Секрет відсутній | warning, continue | **boot fail** |
| Довжина < 32 | warning, continue | **boot fail** |
| Дорівнює дефолту (`change-me-*`) | warning, continue | **boot fail** |
| Валідний | мовчки запускається | мовчки запускається |

**Файли:** `backend/src/main.ts:9-35`

**Як перевірити (production):**
```bash
NODE_ENV=production JWT_ACCESS_SECRET=change-me-access-secret \
  JWT_REFRESH_SECRET=valid-32-char-secret-aaaaaaaaaa \
  node dist/main.js
# → Error: JWT_ACCESS_SECRET is still set to a placeholder value
```

**У dev** — побачиш warning у консолі, але dev запуститься.

**Як згенерувати валідний секрет:**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# або
openssl rand -hex 32
```

---

## 6. `num_predict` на всіх LLM-викликах

### Було
**Знайдено:** `llm.service.ts` НЕ виставляв `num_predict` (Ollama-аналог `max_tokens`). Це означало:
- Модель могла генерувати до **дефолтного ліміту контексту (8192 токени)** — нескінченно з точки зору користувача
- Один зловмисний/тупий запит міг блокувати queue на 5+ хвилин (бо `inflightChain` серіалізує всі LLM-виклики)
- Класична Denial of Wallet / Denial of Service вразливість LLM01 OWASP

### Стало
Усі 5 типів LLM-викликів тепер мають жорсткий `num_predict`:

| Метод | num_ctx (input) | num_predict (output) | Обґрунтування |
|---|---|---|---|
| `callQuizFromText` | 8192 | **1500** | 10 питань × ~120 токенів JSON = ~1200 + запас |
| `callWithRetry` (reports) | 8192 | **1200** | summary + problems[] + recommendations[] + charts |
| `callDailyQuestion` | 4096 | **600** | 1 питання + 4 опції + explanation = ~400 + запас |
| `callPlainChat` (tutor) | 4096 | **500** | багатоабзацна відповідь учителя |
| `callPlainChat` (personalize) | 4096 | **120** | 1-2 речення для сповіщення |

**Особливість:** `callPlainChat` шарений між tutor (потрібно багато) і personalizeNotification (потрібно мало) — додав параметр `numPredict`:

```typescript
private async callPlainChat(
  systemPrompt: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userMessage: string,
  numPredict = 500,  // ← default for tutor
): Promise<string | null> { ... }

// personalizeNotification передає 120:
this.callPlainChat(systemPrompt, [], userMessage, 120);
```

**Файли:** `backend/src/llm/llm.service.ts` рядки 182, 225, 340, 394 + сигнатура `callPlainChat` (324-369) + виклик у `personalizeNotification` (127-133)

**Ефект:**
- **Worst-case час inference** обмежений: ~30с для reports замість потенційних 5 хв
- **Black-box атакер не може** заставити модель генерувати вічно
- **Якість відповіді не страждає** — реальні відповіді в межах нових лімітів (виміряно в `docs/llm-evaluations.md`)

**Як перевірити:**
Записати prompt що провокує довгу генерацію (наприклад, "перерахуй 1000 порад") — відповідь обріжеться на `num_predict` токенів. Логи Ollama покажуть `done_reason: "length"` замість `"stop"`.

---

## Файли, що змінились

| Файл | Тип зміни | Рядки |
|---|---|---|
| `backend/src/main.ts` | rewrite | весь файл |
| `backend/src/common/all-exceptions.filter.ts` | new | 78 |
| `backend/src/llm/llm.service.ts` | edits | 4 рядки опцій + сигнатура `callPlainChat` |
| `.env.example` | edits | +2 рядки (`NODE_ENV`, `FRONTEND_ORIGIN`) |
| `backend/package.json` | new dep | `helmet` |

---

## Регресійне тестування

Після всіх змін:

```
backend $ npm run build
  ✓ nest build — clean (0 errors)

backend $ npm run test:unit
  Test Suites: 14 passed, 14 total
  Tests:       155 passed, 155 total

backend $ npm run test:e2e
  Test Suites: 4 passed, 4 total
  Tests:       45 passed, 45 total
```

**Локальне розгортання** — повна сумісність:
- `npm run start:dev` стартує з warning'ами про слабкі дефолти `.env`, але працює
- `localhost:4200` (frontend) → `localhost:3000` (backend) — CORS пропускає
- Google Fonts завантажуються — CSP дозволяє
- LLM-запити поводяться як раніше, тільки з жорсткішим upper bound на час

---

## Оновлений security score

**До виправлень:** 34/96 (35% Done) + 30 Partial + 32 Missing

**Після виправлень:** **39/96 (41% Done)** + 30 Partial + **27 Missing**

| Категорія | Було Done | Стало Done | Δ |
|---|---|---|---|
| Frontend | 4 | 4 | — (FE-частина — на потім: helmet headers ставить backend, FE напряму не змінювали) |
| Backend | 14 | **18** | **+4** (CORS, body limit, JWT validation, exception filter) |
| LLM | 11 | **12** | **+1** (num_predict) |
| Infra/Compliance | 1 | 1 | — (не цей раунд) |

**Реально розв'язано із Top-5 fails:**
- ✅ 2. CORS = `*` — закрито
- ✅ 3. Нема rate limit на LLM — закрито у попередньому раунді
- ✅ Бонус: num_predict / Denial of Wallet — закрито

---

## Що ще лишилось критичного (для наступного раунду)

1. **JWT у `localStorage`** — XSS може викрасти. Перенесення у httpOnly cookie — серйозна зміна, ламає поточний refresh flow на фронті. Рішення для дипломної — описати свідомий trade-off у захисті ("MVP scope, accepted risk").
2. **9 high CVE у `@angular/core` 18.x** — потребує major upgrade до v19. Окрема задача з ризиком регресій PrimeNG.
3. **GDPR delete/export** — для дипломної достатньо записати у "Out of scope з обґрунтуванням".
4. **Sentry / structured logs** — інфраструктурне, не блокер для diploma demo.

Усі ці пункти задокументовані у `docs/security-audit.md` зі статусом ⚠️ / ❌.
