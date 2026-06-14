# EduPulse

LMS-платформа з AI-аналітикою як центральною фічею. SQL рахує точні числа, локальна LLM (модель `llama3.2:3b` через Ollama) перетворює їх на текстові висновки і рекомендації українською.

> Цей README писаний так, щоб людина, яка ніколи не бачила цей проєкт, могла все підняти від нуля. Йди по кроках згори вниз — не пропускай.

---

## Зміст

1. [Що нам знадобиться](#1-що-нам-знадобиться)
2. [Клонувати репо і встановити залежності](#2-клонувати-репо-і-встановити-залежності)
3. [Налаштувати `.env`](#3-налаштувати-env)
4. [Підняти Docker-сервіси (Postgres, MinIO, Ollama)](#4-підняти-docker-сервіси-postgres-minio-ollama)
5. [Витягнути LLM-модель](#5-витягнути-llm-модель)
6. [Накатити міграції БД](#6-накатити-міграції-бд)
7. [Заповнити тестовими даними (seed)](#7-заповнити-тестовими-даними-seed)
8. [Запустити backend](#8-запустити-backend)
9. [Запустити frontend](#9-запустити-frontend)
10. [Перевірити що все працює](#10-перевірити-що-все-працює)
11. [Як запускати тести](#як-запускати-тести)
12. [Корисні команди](#корисні-команди)
13. [Troubleshooting](#troubleshooting)
14. [Структура проєкту](#структура-проєкту)

---

## 1. Що нам знадобиться

| Інструмент | Версія | Перевірити | Завантажити |
|------------|--------|------------|-------------|
| **Docker Desktop** | 20+ | `docker --version` | https://www.docker.com/products/docker-desktop |
| **Node.js** | 20.18+ або 22+ | `node --version` | https://nodejs.org/ |
| **npm** | 10+ | `npm --version` | йде разом з Node.js |
| **Git** | будь-яка | `git --version` | https://git-scm.com/ |
| **Вільне місце** | ~15 GB | — | для Postgres + MinIO + Ollama-моделі + node_modules |
| **RAM** | 8 GB мін., 16 GB реком. | — | LLM-модель тримається в RAM під час inference |

**Перед стартом** запусти Docker Desktop і дочекайся поки в треї значок стане зеленим. Без цього `docker` команди не будуть працювати.

> **Windows-юзери:** усі команди нижче — для **PowerShell**. Якщо в тебе bash/Git Bash — синтаксис трохи відрізняється (наприклад `cp` замість `copy`).

---

## 2. Клонувати репо і встановити залежності

```powershell
git clone <repo-url> EduPulse
cd EduPulse

# Backend deps
cd backend
npm install

# Frontend deps (з кореня)
cd ..\frontend
npm install

# Повернутись в корінь
cd ..
```

> **Якщо `npm install` падає з `ERESOLVE`** у фронті — використай `npm install --legacy-peer-deps`. Це проблема `ng2-charts`/`@angular/cdk` версій.

**Перевірка:** в обох папках з'явилась `node_modules/`.

---

## 3. Налаштувати `.env`

Скопіюй приклад у кореневий `.env`:

```powershell
copy .env.example .env
```

Файл уже налаштований під локальну розробку. Якщо локально немає **жодного** іншого Postgres — можеш у `.env` поміняти `POSTGRES_PORT=5433` на `5432` і `DATABASE_URL` теж на `5432`. Інакше — лиши `5433` (так безпечніше).

Backend читає **свій** `.env` із `backend/.env`. Він уже існує. Якщо ти змінив паролі/порти в кореневому `.env` — **продублюй ті ж значення в `backend/.env`**, інакше backend не зачепиться до Postgres.

**Перевірка:** файл `.env` існує в корені і в `backend/`.

---

## 4. Підняти Docker-сервіси (Postgres, MinIO, Ollama)

З кореня репозиторію:

```powershell
docker compose up -d
```

`-d` = в бекграунді. Перший запуск тягне образи (~1 GB сумарно) — почекай.

**Перевірка:**

```powershell
docker ps
```

Має бути 4 контейнери в стані `Up` / `healthy`:

```
edupulse-postgres-1   Up (healthy)   0.0.0.0:5433->5432/tcp
edupulse-minio-1      Up (healthy)   0.0.0.0:9000-9001->9000-9001/tcp
edupulse-ollama-1     Up (healthy)   0.0.0.0:11434->11434/tcp
edupulse-minio-init-1 Exited (0)     ← це нормально, init виконав роботу і вийшов
```

Що це таке:
- **Postgres** на `localhost:5433` — БД для додатку
- **MinIO** на `localhost:9000` (API) і `localhost:9001` (веб-консоль, логін `edupulse` / `edupulse_minio_secret`)
- **Ollama** на `localhost:11434` — LLM-сервер

---

## 5. Витягнути LLM-модель

Контейнер Ollama піднявся, але **модель ще не всередині**. Її треба витягнути один раз (~2 GB, на 10 Mbps займає ~3-5 хв):

```powershell
docker exec edupulse-ollama-1 ollama pull llama3.2:3b
```

> Сервіс `ollama-init` у `docker-compose.yml` мав би це зробити автоматично, але інколи не тригериться. Команда вище — той самий результат, тільки вручну. Модель збережеться в Docker volume `ollama_data` і не зникне між рестартами.

**Перевірка:**

```powershell
curl http://localhost:11434/api/tags
```

Має повернутися JSON з `"name":"llama3.2:3b"`. Якщо `{"models":[]}` — повтори `pull`.

**Smoke-тест моделі** (опціонально, перший раз ~30-90с холодний старт):

```powershell
curl http://localhost:11434/api/generate -d '{\"model\":\"llama3.2:3b\",\"prompt\":\"Say hi in one word\",\"stream\":false}'
```

Має повернути JSON з полем `response`.

---

## 6. Накатити міграції БД

```powershell
cd backend
npx prisma migrate deploy
```

Це створить усі таблиці (users, groups, assignments, submissions, grades, reports, …).

> Якщо це **перший раз і міграцій ще немає** в `prisma/migrations/` — використай `npx prisma migrate dev --name init`. Якщо міграції вже закомічені в репо — `migrate deploy` достатньо.

**Перевірка:**

```powershell
npx prisma studio
```

Відкриється GUI на http://localhost:5555 — повинні бути порожні таблиці. Закрий вкладку, процес можеш зупинити `Ctrl+C`.

---

## 7. Заповнити тестовими даними (seed)

```powershell
# в папці backend
npm run seed
```

Створить:
- 2 викладачів + 15 студентів
- 3 групи з членством
- 24 завдання (text/file/quiz)
- здачі і оцінки

**Тестові акаунти** (пароль для всіх — `password123`):

| Email | Роль |
|-------|------|
| `olena@edu.com` | Викладач (owner групи "ІП-31 Математика") |
| `mykhailo@edu.com` | Викладач |
| `student1@edu.com` … `student15@edu.com` | Студенти |

---

## 8. Запустити backend

```powershell
# в папці backend
npm run start:dev
```

Backend стартує на `http://localhost:3000`, API під `http://localhost:3000/api/v1`.

**Перевірка:**

```powershell
curl http://localhost:3000/api/v1/health
```

Має повернутись щось типу `{"status":"ok"}`.

> Залиш цей термінал відкритим — `start:dev` з hot reload.

---

## 9. Запустити frontend

**Новий термінал**, у папці `frontend`:

```powershell
npm start
```

(еквівалент `npx ng serve`).

Стартує на `http://localhost:4200`. Перший build займає 20-40с.

**Перевірка:** відкрий http://localhost:4200 у браузері — побачиш сторінку логіну.

---

## 10. Перевірити що все працює

1. Логін як `olena@edu.com` / `password123`
2. Зайди в групу **"ІП-31 Математика"**
3. Натисни **"AI-звіт"** → **"Згенерувати звіт"**
4. Перший раз чекаєш 30-90с (Ollama завантажує модель в RAM, далі швидше)
5. Маєш побачити:
   - SQL-метрики (середній бал, % проблемних тем, графіки)
   - AI-текст українською (висновки + рекомендації)

Якщо AI-текст порожній або зі словом "fallback" — модель не завантажилась або впала, дивись [Troubleshooting](#troubleshooting).

---

## Як запускати тести

### Backend — unit-тести (швидкі, без БД)

```powershell
cd backend
npm run test:unit
```

### Backend — E2E (потрібен Docker з Postgres)

```powershell
cd backend
npm run test:db:setup   # створює окрему БД edupulse_test + міграції
npm run test:e2e
```

### Backend — все разом

```powershell
npm run test:all
```

### Frontend — Jest

```powershell
cd frontend
npm test
```

---

## Корисні команди

### Backend

```powershell
npm run start:dev          # hot reload
npm run build              # production build
npm run seed               # перезаповнити БД тестовими даними
npx prisma migrate dev     # створити нову міграцію
npx prisma studio          # GUI для БД на http://localhost:5555
npx prisma generate        # перегенерувати Prisma Client після зміни schema.prisma
```

### Frontend

```powershell
npm start                  # dev server, http://localhost:4200
npm run build              # production build
npm test                   # Jest
```

### Docker

```powershell
docker compose up -d                    # запустити все
docker compose down                     # зупинити (volumes лишаються)
docker compose down -v                  # зупинити + ВИДАЛИТИ volumes (скине БД, MinIO, модель)
docker compose logs -f ollama           # лайв-логи Ollama
docker compose logs backend             # (якщо колись додамо backend в compose)
docker compose restart ollama           # рестарт окремого сервісу
```

### Прямий доступ до Postgres

```powershell
docker exec -it edupulse-postgres-1 psql -U edupulse -d edupulse
```

### Ollama

```powershell
docker exec edupulse-ollama-1 ollama list           # які моделі є локально
docker exec edupulse-ollama-1 ollama pull llama3.2:3b   # витягнути модель
docker exec edupulse-ollama-1 ollama rm llama3.2:3b     # видалити модель
```

---

## Troubleshooting

### `docker compose` не існує / `docker-compose` не знайдено

Стара версія Docker. Постав свіжий Docker Desktop — там команда вже `docker compose` (через пробіл, не дефіс).

### `Port 5432 is already allocated` при `docker compose up`

У тебе локально працює свій Postgres на 5432. Ми навмисно мапимо контейнер на `5433`. Якщо все одно сваритсья — глянь `docker-compose.override.yml` і впевнися що там `"5433:5432"`. Перевір що в `.env` `DATABASE_URL` теж використовує `5433`.

### `Port 3000 is already allocated` / `EADDRINUSE :::3000`

Залишився старий процес backend-а. Знайди і вбий:

```powershell
netstat -ano | Select-String ":3000\s"
# побачиш PID у останній колонці
Stop-Process -Id <PID> -Force
```

### Backend `MINIO_BUCKET does not exist` / `ECONNREFUSED localhost:9000`

MinIO не піднявся або bucket не створився. Перезапусти:

```powershell
docker compose up -d minio minio-init
```

І ще раз перевір що `backend/.env` має повний набір MinIO-змінних (порівняй з `.env.example`).

### AI-звіт повертає fallback / порожній текст

Можливі причини, у порядку ймовірності:

1. **Модель не завантажена.** `docker exec edupulse-ollama-1 ollama list` — порожньо? Зроби `ollama pull llama3.2:3b`.
2. **Перший inference ще йде.** Модель завантажується в RAM ~30-90с при першому запиті. Поглянь у логи: `docker compose logs -f ollama`.
3. **LLM не зміг повернути валідний JSON 3 рази підряд.** Це задизайнений fallback. Дані без AI-тексту все одно є. Просто перезапусти генерацію.
4. **OLLAMA_BASE_URL у `backend/.env` неправильний.** Має бути `http://localhost:11434`.

### Backend бачить старі змінні після зміни `.env`

NestJS не підхоплює зміни `.env` на льоту. Зупини (`Ctrl+C`) і знову запусти `npm run start:dev`.

### Frontend `ERESOLVE could not resolve` при `npm install`

Конфлікт peer-залежностей у Angular-екосистемі. Спробуй:

```powershell
npm install --legacy-peer-deps
```

Або встанови конкретні версії, сумісні з Angular 18: `ng2-charts@^6`, `@angular/cdk@^18`.

### Prisma: `Environment variable not found: DATABASE_URL`

Запускаєш Prisma з кореня замість `backend/`. Зайди в `backend/` і повтори.

### Я просто хочу почати з нуля

```powershell
docker compose down -v    # видалить ВСЕ: БД, файли в MinIO, модель Ollama
docker compose up -d
docker exec edupulse-ollama-1 ollama pull llama3.2:3b
cd backend
npx prisma migrate deploy
npm run seed
npm run start:dev
```

---

## Структура проєкту

```
EduPulse/
├── backend/                 # NestJS API
│   ├── src/
│   │   ├── auth/            # JWT auth, guards, decorators
│   │   ├── users/           # Профіль + dashboard
│   │   ├── groups/          # CRUD груп, членство
│   │   ├── assignments/     # CRUD завдань, quiz конструктор
│   │   ├── submissions/     # Здачі (text/file/quiz)
│   │   ├── grades/          # Оцінювання
│   │   ├── storage/         # MinIO інтеграція
│   │   ├── analytics/       # SQL-агрегація для AI
│   │   ├── llm/             # Ollama інтеграція з retry/fallback/чергою
│   │   ├── reports/         # AI-звіти + кешування у `reports` таблиці
│   │   ├── notifications/   # In-app сповіщення
│   │   ├── metrics/         # Метрики продуктивності
│   │   └── health/
│   ├── prisma/
│   │   ├── schema.prisma    # Модель даних (12 таблиць)
│   │   ├── migrations/
│   │   └── seed.ts          # Seed-скрипт
│   └── test/                # E2E тести + хелпери
├── frontend/                # Angular SPA (standalone components, signals)
│   └── src/app/
│       ├── core/            # Services, guards, interceptors, models
│       ├── shared/          # Reusable UI-компоненти (PrimeNG)
│       └── features/        # auth, dashboard, groups, assignments,
│                            # submissions, grades-journal, reports, profile
├── docker-compose.yml
├── docker-compose.override.yml   # Dev-порти і override-и
├── .env.example                  # Шаблон env-змінних (скопіюй у `.env`)
├── CLAUDE.md                # Точка входу для AI-агентів (імпортує ai-prompts/CLAUDE.md)
├── docs/                    # Документація проекту (features, діаграми, аудит, оцінки LLM)
└── ai-prompts/              # AI-артефакти (CLAUDE.md, PROJECT-IDEA.md, TASKS.md, security checklist)
```

---

## Стек (для довідки)

- **Frontend:** Angular 18 (standalone components, signals) + PrimeNG 17 + Chart.js (ng2-charts 6)
- **Backend:** NestJS 11 + Prisma 6 + PostgreSQL 16
- **LLM:** Ollama + `llama3.2:3b` (CPU inference, temperature=0, retry-3 + fallback, серіалізовано в чергу)
- **Storage:** MinIO (bucket `edupulse-submissions`)
- **Auth:** bcrypt + JWT (access 15m, refresh 7d, single-flight refresh на фронті)
- **API:** REST, `/api/v1/...`
- **Тести:** Jest (backend + frontend), Supertest (E2E)

---

## Документація проєкту

- **docs/** — документація проекту: `features.md`, `c4-diagrams.md`, `diagrams.md` (ER/Deployment/Network/UseCase), `lms-comparison.md`, `llm-evaluations.md`, `security-audit.md`, `security-fixes-applied.md`
- **ai-prompts/** — AI-артефакти розробки: `CLAUDE.md` (правила для AI), `PROJECT-IDEA.md` (концепція + рішення), `TASKS.md` (декомпозиція), `taskG.md` (security checklist). Деталі — у `ai-prompts/README.md`
