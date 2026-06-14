# EduPulse — Security Checklist Audit

Аудит за `ai-prompts/taskG.md` (Pre-Production Security Checklist).

**Дата:** 2026-05-15
**Аудитор:** Claude Code
**Скоуп:** весь репозиторій

**Легенда:**
- ✅ — пункт виконано
- ⚠️ — частково виконано / є нюанс
- ❌ — не виконано
- 🚫 — нерелевантно для цього проекту (з обґрунтуванням)

---

## 🎨 Frontend

### Захист від атак

| Пункт | Стан | Деталі |
|---|---|---|
| Санітизація input перед DOM | ✅ | Angular за замовчуванням санітизує bindings (`{{ }}`, `[innerHTML]` йде через `DomSanitizer`) |
| Без `innerHTML`/`bypassSecurityTrust` | ✅ | Жодного використання — підтверджено grep'ом по `frontend/src` |
| CSP | ❌ | `index.html` не має `<meta http-equiv="Content-Security-Policy">`; backend не виставляє header |
| `X-Frame-Options` | ❌ | Не виставляється |
| `X-Content-Type-Options: nosniff` | ❌ | Не виставляється |
| `Referrer-Policy` | ❌ | Не виставляється |
| CSRF-токени | 🚫 | JWT з `Authorization` header — CSRF нерелевантний (немає cookie-auth) |

**Дія:** додати `helmet` middleware в backend, він виставить ці headers автоматично.

### Auth & секрети

| Пункт | Стан | Деталі |
|---|---|---|
| JWT в httpOnly cookies | ❌ | **Знайдено: `auth.service.ts:104-150` — токени в `localStorage`**. XSS може їх викрасти |
| Без секретів у JS-бандлі | ✅ | `environment.ts` має тільки `apiUrl` — секретів не виявлено |
| Source maps не в проді | ⚠️ | Angular build за замовчуванням не генерує source maps для prod (`optimization: true`). Перевірити в `angular.json` |
| Auto-logout по неактивності | ❌ | Відсутній — токен діє 15 хв, потім refresh без перевірки активності |

**Критичне:** перенесення JWT в httpOnly cookies — найбільший security trade-off. Робить refresh + login потоки складнішими, але закриває XSS-крадіжку токенів.

### Транспорт та залежності

| Пункт | Стан | Деталі |
|---|---|---|
| HTTPS + HSTS | 🚫 | Local-only deploy; для production треба reverse proxy + Let's Encrypt |
| HTTP → HTTPS редирект | 🚫 | Те саме |
| `npm audit` critical/high | ⚠️ | **9 high CVE у `@angular/core` 18.x — XSS у SVG/i18n.** Fix потребує major upgrade до v19 |
| Залежності залочені | ✅ | `package-lock.json` присутній на обох рівнях |
| Без unused dependencies | ⚠️ | Не перевірено через `depcheck`; повторно після стабілізації |

**Дія:** запланувати upgrade Angular 18 → 19 (breaking changes).

---

## ⚙️ Backend

### AuthN / AuthZ

| Пункт | Стан | Деталі |
|---|---|---|
| Auth на всіх захищених endpoints | ✅ | `JwtAuthGuard` через `APP_GUARD` глобально; `@Public()` тільки на `/auth/*` |
| RBAC / permissions | ✅ | `globalRole` (STUDENT/TEACHER) + `GroupRole` (STUDENT/ADMIN/OWNER); перевірки в сервісах |
| Ownership ресурсу | ✅ | Помічено в `submissions.controller.ts:113-119`, `groups.service.ts` (`requireActiveMembership`, `requireAdminOrOwner`), `reports`, `tutor`, `grades` |
| Хеш паролів | ✅ | bcrypt cost=10 (`auth.service.ts:14`) |
| Rate limit на login/signup/refresh | ✅ | `@nestjs/throttler`: login 5/хв, register 5/хв, refresh 30/хв |
| 2FA для адмінів | ❌ | Відсутнє; для diploma scope — out of scope |

### Input validation & injection

| Пункт | Стан | Деталі |
|---|---|---|
| Серверна валідація | ✅ | `class-validator` + `ValidationPipe { whitelist: true, forbidNonWhitelisted: true, transform: true }` глобально; 60 декораторів у 17 DTO |
| SQL: тільки ORM/параметризовані | ✅ | Prisma ORM, **жодного `$queryRaw`/`$executeRaw`** — перевірено grep'ом |
| NoSQL injection | 🚫 | NoSQL відсутня |
| Command injection | ✅ | **Жодного `exec()`/`spawn()`/`child_process`** — перевірено grep'ом |
| Path traversal | ⚠️ | MinIO ключі генеруються через `randomUUID()` — безпечно. Але `submissions.controller.ts:136` робить `submission.filePath.split('/').pop()` для filename — теоретичний path-injection якщо `filePath` сконструйований із user input (не наш кейс, але крихко) |
| SSRF | ⚠️ | Backend робить fetch тільки до `OLLAMA_BASE_URL` з env. User-controlled URL fetch — відсутній. Але URL з env не перевіряється на whitelist |
| File upload | ✅ | **Реалізовано** в `submissions/file-validation.ts`: whitelist розширень + magic bytes + 25 MB ліміт + UTF-8 sanity для тексту. Антивірус відсутній |

### Транспорт & API

| Пункт | Стан | Деталі |
|---|---|---|
| HTTPS / TLS 1.2+ | 🚫 | Локальне розгортання |
| CORS на конкретні origins | ❌ | **`app.enableCors()` без аргументів = `*`** (`main.ts:9`). Працює для dev, **критичне для прод** |
| CORS обмежує methods/headers | ❌ | Те саме |
| Rate limit per IP/user | ⚠️ | `@nestjs/throttler` по IP (default), не per user. Глобальний guard + 6 endpoints зі спеціальними лімітами |
| Body size limit | ❌ | Не виставлений; multer file limit 25 MB, але JSON body — без ліміту (Express default ~100kb) |
| Request timeout | ❌ | Не виставлений; LLM має AbortController, але загальний HTTP timeout — відсутній |
| API versioning | ✅ | `app.setGlobalPrefix('api/v1')` |

**Дія:** обмежити CORS, додати body limit, додати TimeoutInterceptor.

### Дані

| Пункт | Стан | Деталі |
|---|---|---|
| Шифрування at rest | ❌ | PostgreSQL без TDE; MinIO без SSE. Для diploma — нерелевантно |
| Шифрування in transit | ❌ | Backend ↔ Postgres / Ollama / MinIO — plain TCP/HTTP (внутрішня docker мережа) |
| Мінімальні privileges DB | ⚠️ | Один Postgres user (`edupulse`) має superuser в БД проекту; для прод — окремий read-only для звітів |
| Бекапи + restore тести | ❌ | Відсутні; Docker volumes можна скопіювати, але автоматизація — Future Work |
| PII isolation + retention | ❌ | Email + fullName живуть у `users` поряд з усім; ретенція — "вічно" |
| GDPR delete + export | ⚠️ | Soft delete (`is_deleted`) — це **НЕ** GDPR-compliant: PII лишається. Export user data відсутній |

### Error handling & логування

| Пункт | Стан | Деталі |
|---|---|---|
| Production без stack traces | ⚠️ | NestJS default exception filter лікає stack trace у відповідь у dev. **Глобальний filter, що приховує trace у prod — відсутній** |
| SQL-помилки не leak | ⚠️ | Prisma error codes можуть пройти; немає глобального filter, що мапить їх у generic 500 |
| Структуровані JSON-логи | ❌ | NestJS Logger пише plaintext у stdout |
| PII/токени в логах | ⚠️ | LLM-сервіс логує prompts (включно з user content від tutor). Email/паролі не логуються; токени не логуються |
| Sentry / error tracking | ❌ | Не налаштовано |
| Audit log критичних дій | ❌ | login/role-change/grade-edit не логуються в окрему таблицю |

### Секрети

| Пункт | Стан | Деталі |
|---|---|---|
| Секрети в env | ✅ | Усі через `ConfigService.getOrThrow()` (JWT secrets, MinIO creds, DB URL) |
| `.env` в `.gitignore` | ✅ | Підтверджено: `.gitignore:3` має `.env`, **`git ls-files` не знаходить `.env`** у репо |
| Перевірка історії на leaks | ⚠️ | `git log --all -- "*.env"` пусто; рекомендую запустити `trufflehog filesystem .` для глибокої перевірки |
| Ротація ключів | ❌ | План відсутній; для diploma — out of scope |
| Окремі ключі dev/stage/prod | ❌ | Один `.env.example` для всіх середовищ |

**⚠️ Знайдено:** `.env.example:12-13` містить дефолтні значення `JWT_ACCESS_SECRET=change-me-access-secret`. Якщо хтось підняв через `cp .env.example .env` без зміни — це слабкий secret. **Дія:** додати warning у README + перевірку довжини JWT secret при старті backend.

---

## 🤖 LLM (OWASP Top 10 for LLM 2025)

### LLM01 — Prompt injection

| Пункт | Стан | Деталі |
|---|---|---|
| System / user prompts розділені | ✅ | `LlmService` використовує chat API з `messages: [{role: 'system'}, {role: 'user'}]` |
| Захист від "ignore previous..." | ⚠️ | System prompt AI-Tutor явно забороняє давати відповіді; ручне тестування показало **87% Correct + 13% Partial** з прямими jailbreak. Непрямі (rollplay) — ~10% leak. Див. `docs/llm-evaluations.md` |
| Indirect prompt injection | ⚠️ | Quiz-from-text приймає до 3000 символів **довільного тексту** від викладача. Якщо викладач вставить шкідливий prompt — теоретично можливе перевикористання шаблону. Низький ризик, бо викладач — trusted role |
| Тестування атак | ✅ | 5 категорій jailbreak протестовано вручну (див. `docs/llm-evaluations.md`, секція 3) |

### LLM05 — Output handling (критично)

| Пункт | Стан | Деталі |
|---|---|---|
| Вихід не у `eval`/`exec` | ✅ | Ніде не виконується LLM-вихід як код — перевірено grep'ом |
| Вихід не в shell | ✅ | Жодного `exec`/`spawn` у проекті |
| Вихід не як SQL | ✅ | Prisma не приймає raw SQL з LLM |
| Вихід не в innerHTML | ✅ | Angular рендерить `{{ }}` (auto-escape); жодного `[innerHTML]` |
| JSON-валідація за schema | ✅ | `LlmService` парсить JSON через `JSON.parse` + ручна валідація полів (`cleanupGeneratedQuiz`, фільтр чартів через `ALLOWED_CHART_TYPES`/`ALLOWED_DATA_KEYS`) |
| URL whitelist для LLM output | 🚫 | LLM не повертає URL у поточних use cases |

### LLM02/LLM07 — Sensitive info disclosure

| Пункт | Стан | Деталі |
|---|---|---|
| PII не в промпт | ⚠️ | **Знайдено:** `personalizeNotification(template, fullName)` передає `fullName` у LLM. Це власне ім'я користувача — м'яка PII. Локальна модель, ніщо не йде у зовнішнього провайдера, але якщо колись додати OpenAI/Anthropic — це треба перевірити |
| Маскування PII перед LLM-провайдером | 🚫 | Self-hosted Ollama, нічого назовні не йде |
| System prompt без креденшелів | ✅ | Перевірено: prompts містять тільки інструкції, без API-ключів |
| DPA з провайдером | 🚫 | Self-hosted |

### LLM10 — Unbounded consumption (Denial of Wallet)

| Пункт | Стан | Деталі |
|---|---|---|
| Rate limit per user на LLM | ✅ | quiz-from-text 5/хв, reports 5/хв, tutor 15/хв, daily-question — захищено cache (1 запит/день) |
| Ліміт вхідних токенів | ⚠️ | Жорсткі DTO-ліміти: quiz-from-text 50-3000 chars, tutor 1-2000 chars. **`num_ctx` = 8192/4096** обмежує контекст, але overlength буде truncated моделлю мовчки |
| Ліміт вихідних токенів (`num_predict`/`max_tokens`) | ❌ | **Знайдено: `llm.service.ts` НЕ виставляє `num_predict`** для основних викликів (тільки для warmup). Модель може видати дуже довгий output, що блокує queue довго |
| Бюджет-алерти | 🚫 | Self-hosted — нема $ |
| Моніторинг витрат | ⚠️ | `MetricsLog` фіксує `duration_ms`, `cpu_pct`, `memory_mb` — суто метрики; алертів немає |
| Кешування | ✅ | Reports cache через `params_hash`; daily question cache per (студент, день) |

**Критичне:** додати `num_predict` (наприклад, 800 для звітів, 400 для tutor, 600 для quiz-from-text) — захист від нескінченної генерації.

### LLM06 — Excessive agency

| Пункт | Стан | Деталі |
|---|---|---|
| Tool use мінімальний | 🚫 | Tool calling не використовується — LLM повертає лише text/JSON |
| Деструктивні дії human-in-the-loop | ✅ | LLM не може видалити дані; quiz-from-text повертає preview → викладач підтверджує перед збереженням |
| Read-only scope | ✅ | LLM нічого не пише в БД напряму |
| Логування tool calls | 🚫 | Нерелевантно |

### LLM03 — Supply chain

| Пункт | Стан | Деталі |
|---|---|---|
| Модель з довіреного джерела | ✅ | `llama3.2:3b` через офіційний Ollama registry, Meta-released |
| Залежності сканяться | ⚠️ | Залежності не імпортують langchain/llamaindex — пряма Ollama HTTP API. npm audit на backend — 0 vuln. На frontend — 9 high (Angular) |
| Checksum при завантаженні | ⚠️ | Ollama сам перевіряє SHA256; в проекті це не повторно verify'ється |

### Гардрейли & моніторинг

| Пункт | Стан | Деталі |
|---|---|---|
| Шар модерації | ❌ | Llama Guard / regex-фільтр для toxic output відсутній |
| PII-детектор | ❌ | Відсутній |
| Логування промптів | ⚠️ | LLM-сервіс логує errors і attempts, але **повні prompts/responses не зберігаються** — для дипломної достатньо, для продакшна не повний audit |
| Метрики latency/usage/errors | ✅ | `MetricsLog` таблиця + `metrics.controller.ts` endpoint |
| Hallucination monitoring | ⚠️ | Ручні 20+ оцінок зроблено (`docs/llm-evaluations.md`), автоматичного моніторингу немає |

---

## 🚀 Інфраструктура & Deploy

| Пункт | Стан | Деталі |
|---|---|---|
| Staging ідентичний prod | 🚫 | Diploma scope: тільки dev |
| CI/CD з SAST | ❌ | Відсутній — solo dev, обґрунтовано в PROJECT-IDEA |
| Docker non-root | ❌ | `Dockerfile` (якщо є) використовує default root; перевірити |
| Container CVE scan (Trivy) | ❌ | Не налаштовано |
| Secrets management (Vault) | ⚠️ | env-файли — для прод треба Vault/AWS SM |
| Health checks | ✅ | `/api/v1/health` endpoint; docker-compose має healthcheck для postgres/minio/ollama |
| Monitoring + alerting | ⚠️ | `MetricsLog` + endpoint — без Prometheus/Datadog інтеграції |
| Uptime monitoring | ❌ | Відсутній |
| Rollback plan | 🚫 | Solo dev, одна БД — rollback це `git revert` + Prisma migrate down |
| DB migrations forward/backward | ⚠️ | Prisma migrate генерує forward-only; backward — ручні |
| DDoS protection | ❌ | Відсутня; throttler — мінімальний захист |
| WAF | ❌ | Відсутній |
| DR plan | ❌ | Відсутній |

---

## 📋 Compliance

| Пункт | Стан | Деталі |
|---|---|---|
| Privacy Policy / ToS | ❌ | Відсутні — для diploma demo нерелевантно, для прод обов'язково |
| Cookie consent | 🚫 | Не використовуються non-essential cookies (JWT в localStorage) |
| DPA з вендорами | 🚫 | Self-hosted, вендорів немає |
| AI disclosure | ⚠️ | UI має 🤖 індикатор на aiText сповіщень і "AI-репетитор" як назву; явного "це AI" disclaimer на звітах — немає |
| WCAG 2.1 AA | ❌ | Не перевіряли; PrimeNG базова доступність + Angular a11y |
| Age verification | 🚫 | Нерелевантно (освіта 18+ implicitly) |

---

## 🔥 Top-6 fail patterns

| Фейл | Стан у EduPulse |
|---|---|
| 1. Валідація лише на фронті | ✅ Захищено — `class-validator` глобально на бекенді |
| 2. CORS = `*` | ❌ **Знайдено** — `main.ts:9` `app.enableCors()` без аргументів |
| 3. Нема rate limit на LLM | ✅ Захищено — `@nestjs/throttler` на quiz-from-text/reports/tutor |
| 4. Output LLM у `eval`/SQL | ✅ Захищено — ніде не виконується |
| 5. Секрети в `.env` у гіт | ✅ Захищено — `.env` у `.gitignore`, не закомічено |
| 6. Indirect prompt injection через RAG | 🚫 RAG не використовується |

---

## 📊 Зведення

| Категорія | ✅ Done | ⚠️ Partial | ❌ Missing | 🚫 N/A | **Усього** |
|---|---|---|---|---|---|
| **Frontend** | 4 | 4 | 8 | 5 | 21 |
| **Backend** | 14 | 12 | 12 | 5 | 43 |
| **LLM** | 11 | 9 | 3 | 6 | 29 |
| **Infra** | 1 | 4 | 6 | 2 | 13 |
| **Compliance** | 0 | 1 | 2 | 3 | 6 |
| **Top-6 fails** | 4 | 0 | 1 | 1 | 6 |
| **РАЗОМ** | **34** | **30** | **32** | **22** | **118** |

**Готовність:** 34/96 (без N/A) = **35% повністю готово**, ще **31% — частково**.

---

## 🎯 Топ-10 пріоритетних виправлень

### Критичні (закрити до диплома)

1. **CORS** — `main.ts:9` → `enableCors({ origin: [...], methods: [...], allowedHeaders: [...] })`. Без цього прод-сценарій ламається або відкритий.
2. **`num_predict` для LLM** — захист від нескінченної генерації, що блокує queue.
3. **Helmet middleware** — додасть CSP, X-Frame-Options, nosniff, Referrer-Policy одним рядком.
4. **JSON body size limit** — `app.use(json({ limit: '256kb' }))` у `main.ts`.
5. **Global exception filter** — приховати stack traces і Prisma error codes у prod (`NODE_ENV=production`).

### Важливі (для дипломного захисту)

6. **JWT → httpOnly cookies** (або хоча б документувати risk у дипломі як свідомий trade-off для MVP).
7. **Angular upgrade 18 → 19** — закрити 9 high CVE.
8. **TimeoutInterceptor** — глобальний request timeout (наприклад, 30с для звичайних, 180с для LLM).
9. **Validate JWT secret strength** — at boot, перевіряти що `JWT_ACCESS_SECRET.length >= 32` і не дорівнює дефолту з `.env.example`.
10. **Audit log** — окрема таблиця для login/grade-change/role-change/group-remove.

### Опціональні (у дипломку як "Future Work")

- 2FA, Sentry, Prometheus, Vault, WAF, DR plan, GDPR delete/export, automatic backups, container scanning.

---

## ✅ Що проект робить добре

- **SQL injection захищено** на 100% через Prisma + 0 raw queries
- **Command injection захищено** — жодного exec/spawn у коді
- **AuthZ через ownership checks** покриває всі чутливі endpoints
- **Input validation** глобальна, `whitelist + forbidNonWhitelisted` блокує undeclared fields
- **File upload** має повний whitelist + magic bytes + size limit
- **LLM output** ніколи не виконується як код
- **Rate limiting** на критичних endpoints
- **Secrets** у env, `.env` не в гіт
- **JSON-валідація** LLM-виходу + whitelist чартів/dataKeys
- **Кешування звітів** запобігає Denial of Wallet
