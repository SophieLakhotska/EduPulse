# C4 діаграми архітектури EduPulse

Документ описує систему у нотації **C4 Model** (Simon Brown) на двох рівнях деталізації:

- **Level 1 — System Context** — система і її зовнішні актори.
- **Level 2 — Containers** — окремі розгортувані юніти всередині системи.

Діаграми наведені у форматі **Mermaid C4** — рендеряться напряму в GitHub/GitLab/VS Code.

---

## Level 1 — System Context

```mermaid
C4Context
    title EduPulse — System Context

    Person(student, "Студент", "Здає завдання, отримує AI-аналітику свого прогресу")
    Person(teacher, "Викладач", "Створює групи, завдання, переглядає AI-звіти")

    System(edupulse, "EduPulse", "LMS з AI-аналітикою на локальній LLM:<br/>групи, завдання, оцінки, звіти, AI-репетитор")

    System_Ext(browser, "Веб-браузер", "Chrome / Firefox / Edge")

    Rel(student, browser, "Використовує")
    Rel(teacher, browser, "Використовує")
    Rel(browser, edupulse, "HTTPS / REST API", "JSON")

    UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### Опис рівня

- **Актори:** дві ролі — Студент і Викладач (глобальна роль фіксується при реєстрації).
- **Система:** EduPulse — самодостатня LMS без зовнішніх залежностей (LLM локально).
- **Зовнішні системи:** жодних — система запускається в Docker Compose, не потребує SaaS/API ключів.

---

## Level 2 — Containers

```mermaid
C4Container
    title EduPulse — Container Diagram

    Person(student, "Студент")
    Person(teacher, "Викладач")

    System_Boundary(edupulse, "EduPulse") {
        Container(spa, "Frontend SPA", "Angular 18, PrimeNG, Chart.js", "Single-page app, signals + сервіси,<br/>JWT в localStorage")

        Container(api, "Backend API", "NestJS 11, TypeScript", "REST /api/v1, JWT auth,<br/>модулі: auth, users, groups,<br/>assignments, submissions,<br/>reports, tutor, daily-question,<br/>notifications, analytics")

        ContainerDb(db, "База даних", "PostgreSQL 16", "Користувачі, групи, завдання,<br/>здачі, оцінки, звіти,<br/>повідомлення, tutor messages")

        Container(llm, "LLM Inference", "Ollama + llama3.2:3b", "Локальна модель,<br/>CPU inference,<br/>temperature=0,<br/>keep_alive=30m,<br/>черга 1 запит/раз")

        ContainerDb(minio, "Об'єктне сховище", "MinIO (S3-compatible)", "Bucket: edupulse-submissions,<br/>файлові здачі студентів")
    }

    Rel(student, spa, "Користується", "HTTPS")
    Rel(teacher, spa, "Користується", "HTTPS")

    Rel(spa, api, "REST API виклики", "JSON / JWT")

    Rel(api, db, "Читає / пише", "Prisma ORM, TCP 5432")
    Rel(api, llm, "Запити на генерацію", "HTTP / JSON, port 11434")
    Rel(api, minio, "Завантаження / читання файлів", "S3 protocol, port 9000")

    UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### Опис рівня

| Контейнер | Технологія | Відповідальність |
|---|---|---|
| **Frontend SPA** | Angular 18 + PrimeNG + Chart.js | UI, валідація форм, маршрутизація, відображення графіків. Standalone components, signals для стану, без NgRx |
| **Backend API** | NestJS 11 + Prisma + class-validator | REST `/api/v1/*`, JWT (access + refresh), бізнес-логіка, валідація DTO, оркестрація викликів до LLM/БД/MinIO |
| **База даних** | PostgreSQL 16 | Транзакційні дані: користувачі, групи, завдання, здачі, оцінки, AI-звіти (кеш по `params_hash`), повідомлення, tutor messages, daily questions |
| **LLM Inference** | Ollama + llama3.2:3b (Q4_K_M, 2 GB) | CPU inference (~5-15с/відповідь), персистентна модель у пам'яті (`keep_alive=30m`), serialized черга через `inflightChain` у `LlmService` |
| **Об'єктне сховище** | MinIO (S3-compatible) | Файлові здачі студентів, один bucket `edupulse-submissions`, аутентифікація через env-змінні |

---

## Ключові архітектурні рішення

| Рішення | Обґрунтування |
|---|---|
| Локальна LLM замість хмарної (GPT-4 / Claude) | Приватність освітніх даних, нульова операційна вартість, демонстрабільність без інтернету |
| Один Docker Compose файл + override для dev | Простота розгортання — single `docker compose up` для всього стеку |
| Кеш AI-звітів у БД (`reports.params_hash`) | Уникнення повторної генерації важких звітів. Без Redis — `params_hash` як ключ |
| Черга LLM-запитів (один inference за раз) | 16 GB RAM не витримує паралельні inference на 3B-моделі |
| JWT (access + refresh) | Stateless API, відсутність session-store, простота горизонтального масштабування backend |
| Soft delete (`is_deleted`, `is_active`) | Збереження посилань на історичні дані (оцінки, звіти) при "видаленні" користувача |
| Гібридна аналітика (SQL числа + LLM текст) | Числа детерміновано через SQL — LLM не помиляється в арифметиці. Текст від LLM — рекомендації, висновки |

---

## Деплоймент (поза C4, додатково)

```mermaid
flowchart LR
    subgraph Host["Хост-машина (16 GB RAM, CPU only)"]
        subgraph Compose["Docker Compose"]
            FE[Frontend Container<br/>nginx + dist/]
            BE[Backend Container<br/>node + dist/]
            DB[(Postgres Container<br/>volume: postgres_data)]
            OL[Ollama Container<br/>volume: ollama_data]
            MN[(MinIO Container<br/>volume: minio_data)]
        end
    end

    Browser[Browser] -->|:4200| FE
    Browser -->|:3000/api/v1| BE
    BE --> DB
    BE --> OL
    BE --> MN
```

### Розгортувані юніти

- **5 контейнерів** через Docker Compose
- **3 named volumes** (`postgres_data`, `ollama_data`, `minio_data`)
- **Порти:** 4200 (frontend), 3000 (backend), 5432 (db, тільки внутрішньо), 11434 (Ollama, тільки внутрішньо), 9000/9001 (MinIO)
- **Init:** при першому запуску Ollama завантажує `llama3.2:3b` (~2 GB) у `ollama_data`
- **Warmup:** при старті `LlmService` робить 1-token запит для прогріву моделі в RAM

---

## Майбутні розширення (поза скоупом MVP)

- **Reverse proxy** (Traefik / Nginx) — HTTPS, single entrypoint
- **Redis** — окремий кеш-шар, sessions, rate-limit стейт
- **Prometheus + Grafana** — моніторинг latency LLM, RPS, БД-метрики
- **Loki / ELK** — централізовані логи
- **Kubernetes** — горизонтальне масштабування backend і LLM replicas
- **CDN** — статика frontend
