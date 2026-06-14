# EduPulse — повний набір діаграм проекту

Документ містить чотири ключові діаграми у нотації Mermaid (рендеряться напряму в GitHub/GitLab/VS Code):

1. **ER-діаграма бази даних** — структура таблиць і зв'язки
2. **Deployment Diagram** — фізичне розгортання контейнерів і артефактів
3. **Network Diagram** — мережева топологія, порти, протоколи
4. **Use Case Diagram** — функціональні сценарії для двох ролей акторів

---

## 1. ER-діаграма бази даних

Повна модель даних (PostgreSQL 16, керується через Prisma 6). 14 таблиць.

```mermaid
erDiagram
    USER ||--o{ GROUP_MEMBER : "members"
    USER ||--o{ GROUP : "owns"
    USER ||--o{ ASSIGNMENT : "creates"
    USER ||--o{ SUBMISSION : "submits"
    USER ||--o{ GRADE : "grades"
    USER ||--o{ REPORT : "generates"
    USER ||--o{ NOTIFICATION : "receives"
    USER ||--o{ TUTOR_MESSAGE : "writes"
    USER ||--o{ DAILY_QUESTION : "answers"

    GROUP ||--o{ GROUP_MEMBER : "has"
    GROUP ||--o{ ASSIGNMENT : "contains"
    GROUP ||--o{ REPORT : "has"

    ASSIGNMENT ||--o{ QUIZ_QUESTION : "has"
    ASSIGNMENT ||--o{ SUBMISSION : "receives"
    ASSIGNMENT ||--o{ TUTOR_MESSAGE : "context"

    QUIZ_QUESTION ||--o{ QUIZ_OPTION : "has"
    QUIZ_QUESTION ||--o{ SUBMISSION_ANSWER : "answered_in"

    SUBMISSION ||--o| GRADE : "graded_by"
    SUBMISSION ||--o{ SUBMISSION_ANSWER : "contains"

    USER {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        enum global_role "STUDENT, TEACHER"
        bool is_deleted "soft delete"
        timestamp created_at
        timestamp updated_at
    }

    GROUP {
        uuid id PK
        string name
        string description
        uuid owner_id FK
        string student_code UK
        string teacher_code UK
        bool is_archived
        timestamp created_at
        timestamp updated_at
    }

    GROUP_MEMBER {
        uuid id PK
        uuid group_id FK
        uuid user_id FK
        enum role_in_group "STUDENT, ADMIN, OWNER"
        bool is_active "soft membership"
        timestamp joined_at
        timestamp left_at
    }

    ASSIGNMENT {
        uuid id PK
        uuid group_id FK
        enum type "TEXT, FILE, QUIZ"
        string title
        string description
        string topic
        float max_score
        timestamp due_date
        uuid created_by FK
        timestamp created_at
        timestamp updated_at
    }

    QUIZ_QUESTION {
        uuid id PK
        uuid assignment_id FK
        string text
        enum question_type "SINGLE, MULTI, TF"
        int order_idx
        float score
    }

    QUIZ_OPTION {
        uuid id PK
        uuid question_id FK
        string text
        bool is_correct
        int order_idx
    }

    SUBMISSION {
        uuid id PK
        uuid assignment_id FK
        uuid student_id FK
        string content_text
        string file_path "MinIO key"
        bool is_late
        timestamp submitted_at
    }

    SUBMISSION_ANSWER {
        uuid id PK
        uuid submission_id FK
        uuid question_id FK
        json selected_option_ids
    }

    GRADE {
        uuid id PK
        uuid submission_id FK,UK
        float score
        string feedback
        uuid graded_by FK
        timestamp graded_at
        timestamp updated_at
    }

    REPORT {
        uuid id PK
        uuid group_id FK
        uuid generated_by FK
        string params_hash "cache key"
        json report_data "SQL data"
        json llm_response "AI text"
        timestamp created_at
    }

    NOTIFICATION {
        uuid id PK
        uuid user_id FK
        string type
        json payload
        string ai_text "LLM personalized"
        bool is_read
        timestamp created_at
    }

    TUTOR_MESSAGE {
        uuid id PK
        uuid student_id FK
        uuid assignment_id FK
        enum role "USER, ASSISTANT"
        string content
        timestamp created_at
    }

    DAILY_QUESTION {
        uuid id PK
        uuid student_id FK
        string date_key "YYYY-MM-DD"
        string topic
        json question
        int selected_option_idx
        bool is_correct
        timestamp created_at
        timestamp answered_at
    }

    METRICS_LOG {
        uuid id PK
        string endpoint
        int duration_ms
        float cpu_pct
        float memory_mb
        bool cache_hit
        timestamp recorded_at
    }
```

### Ключові обмеження цілісності

| Constraint | Сенс |
|---|---|
| `users.email UNIQUE` | Один акаунт на email |
| `groups.student_code UNIQUE`, `groups.teacher_code UNIQUE` | Унікальні коди приєднання |
| `group_members (group_id, user_id) UNIQUE` | Один користувач — одна membership-роль у групі |
| `submissions (assignment_id, student_id) UNIQUE` | Одна здача на студента на завдання |
| `grades.submission_id UNIQUE` | Одна оцінка на здачу |
| `daily_questions (student_id, date_key) UNIQUE` | Одне питання дня на студента на день |
| `quiz_questions.assignment_id CASCADE DELETE` | Видалення quiz-завдання → видалення питань і варіантів |
| `tutor_messages.assignment_id CASCADE DELETE` | Видалення завдання → видалення історії tutor-діалогу |

### Soft delete vs Hard delete

- **`users.is_deleted`** — глобальне soft-видалення користувача
- **`group_members.is_active`** — soft-membership (видалений студент виключається з аналітики)
- **`groups.is_archived`** — soft-архівація групи
- Решта таблиць — hard delete з cascade де релевантно

### Індекси (понад unique constraints)

- `tutor_messages (student_id, assignment_id, created_at)` — швидкий запит історії діалогу
- `daily_questions (student_id, created_at)` — історія питань дня

---

## 2. Deployment Diagram

Фізичне розгортання EduPulse. Усі компоненти виконуються на одній host-машині через Docker Compose.

```mermaid
flowchart TB
    subgraph Client["💻 Client Workstation"]
        Browser["Web Browser<br/>(Chrome / Firefox / Edge)"]
    end

    subgraph Host["🖥️ Host Machine — Windows/Linux, 16 GB RAM, CPU only"]
        subgraph Docker["🐳 Docker Engine"]
            subgraph FE_Container["Frontend Container<br/>(node:20-alpine + nginx)"]
                FE_Artifact["Angular dist/<br/>(static SPA)"]
            end

            subgraph BE_Container["Backend Container<br/>(node:20-alpine)"]
                BE_Artifact["NestJS dist/<br/>(REST API server)"]
            end

            subgraph DB_Container["Postgres Container<br/>(postgres:16-alpine)"]
                DB_Engine["PostgreSQL 16<br/>engine"]
            end

            subgraph LLM_Container["Ollama Container<br/>(ollama/ollama:latest)"]
                LLM_Engine["Ollama runtime"]
                LLM_Model["llama3.2:3b<br/>(Q4_K_M, ~2 GB)"]
            end

            subgraph MinIO_Container["MinIO Container<br/>(minio/minio:latest)"]
                MinIO_Engine["MinIO server"]
            end

            subgraph Init_Containers["⚙️ Init Containers (one-shot)"]
                MinIO_Init["minio-init<br/>create bucket"]
                Ollama_Init["ollama-init<br/>pull model"]
            end
        end

        subgraph Volumes["💾 Named Volumes (persistent)"]
            V_DB[(postgres_data)]
            V_LLM[(ollama_data)]
            V_MN[(minio_data)]
        end
    end

    Browser <-->|HTTP :4200| FE_Container
    Browser <-->|HTTP :3000/api/v1| BE_Container

    BE_Container <-->|TCP :5432<br/>Prisma| DB_Container
    BE_Container <-->|HTTP :11434<br/>Ollama API| LLM_Container
    BE_Container <-->|S3 :9000| MinIO_Container

    DB_Container -.->|persist| V_DB
    LLM_Container -.->|persist| V_LLM
    MinIO_Container -.->|persist| V_MN

    MinIO_Init -.->|init bucket| MinIO_Container
    Ollama_Init -.->|init model| LLM_Container
```

### Розгортувані артефакти

| Контейнер | Образ | Розмір | Persistent volume | Порти (host) |
|---|---|---|---|---|
| Frontend | node:20-alpine + nginx | ~50 MB build | — | 4200 |
| Backend | node:20-alpine | ~150 MB build | — | 3000 |
| PostgreSQL | postgres:16-alpine | ~80 MB | `postgres_data` | 5433 (host → 5432 ctr) |
| Ollama | ollama/ollama:latest | ~500 MB + 2 GB модель | `ollama_data` | 11434 |
| MinIO | minio/minio:latest | ~100 MB | `minio_data` | 9000, 9001 (console) |
| minio-init | minio/mc:latest | one-shot | — | — |
| ollama-init | ollama/ollama:latest | one-shot | — | — |

### Послідовність запуску (`docker compose up`)

1. **PostgreSQL** старт → healthcheck `pg_isready`
2. **MinIO** старт → healthcheck `mc ready local`
3. **minio-init** виконує `mc mb` (create bucket) → exit 0
4. **Ollama** старт → healthcheck `GET /`
5. **ollama-init** виконує `ollama pull llama3.2:3b` → exit 0 (~5 хв при першому запуску)
6. **Backend** старт → міграції Prisma → warmup LLM (1-token request)
7. **Frontend** — статика, nginx

---

## 3. Network Diagram

Мережева топологія, порти, протоколи, межі безпеки.

```mermaid
flowchart LR
    Internet([🌐 Internet / LAN])

    subgraph DockerNet["Docker bridge network: edupulse_default"]
        FE["Frontend<br/>nginx :80<br/>(host :4200)"]
        BE["Backend<br/>NestJS :3000<br/>(host :3000)"]
        DB["PostgreSQL<br/>:5432<br/>(host :5433)"]
        OL["Ollama<br/>:11434<br/>(host :11434)"]
        MN["MinIO API<br/>:9000<br/>(host :9000)"]
        MNC["MinIO Console<br/>:9001<br/>(host :9001)"]
    end

    Internet <-.->|"HTTP/HTTPS<br/>📤 public"| FE
    Internet <-.->|"REST + JWT<br/>📤 public"| BE
    Internet <-.->|"S3 API<br/>📤 public (file download)"| MN
    Internet <-.->|"🔒 admin only"| MNC
    Internet -.->|"⚠️ exposed in dev<br/>🔒 close in prod"| DB
    Internet -.->|"⚠️ exposed in dev<br/>🔒 close in prod"| OL

    FE -->|"static files<br/>(HTTP)"| FE
    BE -->|"Prisma<br/>TCP/5432<br/>🔒 internal"| DB
    BE -->|"Ollama API<br/>HTTP/11434<br/>🔒 internal"| OL
    BE -->|"S3 PUT/GET<br/>HTTP/9000<br/>🔒 internal"| MN

    classDef public fill:#ffe4e1,stroke:#c00
    classDef internal fill:#e0f2fe,stroke:#0369a1
    classDef admin fill:#fef3c7,stroke:#d97706

    class FE,BE public
    class DB,OL internal
    class MN,MNC admin
```

### Порти і протоколи

| Сервіс | Внутр. порт | Host порт | Протокол | Доступ |
|---|---|---|---|---|
| Frontend (nginx) | 80 | 4200 | HTTP/1.1 | 🟢 публічний |
| Backend API | 3000 | 3000 | HTTP/1.1, REST + JWT Bearer | 🟢 публічний |
| Backend (file stream) | 3000 | 3000 | HTTP/1.1, octet-stream | 🟢 публічний |
| PostgreSQL | 5432 | 5433 | TCP, Postgres wire protocol | 🔴 тільки внутрішньо |
| Ollama API | 11434 | 11434 | HTTP/1.1, JSON | 🔴 тільки внутрішньо |
| MinIO API | 9000 | 9000 | HTTP/1.1, S3-compatible | 🟡 тільки backend |
| MinIO Console | 9001 | 9001 | HTTPS | 🟡 admin only |

### Аутентифікація та авторизація

| Канал | Метод |
|---|---|
| Browser → Frontend | без аутентифікації (статика) |
| Browser → Backend | JWT Bearer token в заголовку `Authorization` |
| Backend → Postgres | username + password з env (`DATABASE_URL`) |
| Backend → Ollama | відсутня (закрита внутрішня мережа) |
| Backend → MinIO | AccessKey + SecretKey з env (`MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`) |

### Захист в продакшн-розгортанні (Future Work)

```
Internet ⇄ [HTTPS only] ⇄ [Traefik / Nginx reverse proxy] ⇄ внутрішня мережа
                                    ↓
                          ┌─────────┼──────────┐
                          ↓         ↓          ↓
                     Frontend   Backend    MinIO API
                     :80/HTTP   :3000/HTTP :9000/HTTP
```

- HTTPS termination на reverse proxy (Let's Encrypt)
- Postgres / Ollama — НЕ експонуються назовні
- MinIO Console — закривається IP-allowlist
- WAF + rate limiting на reverse proxy додатково до `@nestjs/throttler`

---

## 4. Use Case Diagram

Сценарії використання для двох ролей: **Студент** і **Викладач**.

```mermaid
flowchart LR
    Student(("👨‍🎓<br/>Студент"))
    Teacher(("👨‍🏫<br/>Викладач"))

    subgraph Auth["🔐 Authentication"]
        UC1[Зареєструватись]
        UC2[Увійти / вийти]
        UC3[Оновити токен]
    end

    subgraph Groups["👥 Управління групами"]
        UC4[Створити групу]
        UC5[Приєднатись за кодом студента]
        UC6[Запросити викладача за кодом]
        UC7[Переглянути учасників]
        UC8[Видалити учасника]
        UC9[Передати роль admin]
        UC10[Архівувати групу]
        UC11[Регенерувати коди]
    end

    subgraph Assignments["📚 Робота із завданнями"]
        UC12[Створити завдання<br/>TEXT/FILE/QUIZ]
        UC13[Згенерувати quiz з тексту 🤖]
        UC14[Редагувати завдання]
        UC15[Видалити завдання]
        UC16[Переглянути завдання]
        UC17[Здати текстове рішення]
        UC18[Завантажити файл]
        UC19[Пройти quiz]
    end

    subgraph Grading["✅ Оцінювання"]
        UC20[Переглянути здачі]
        UC21[Поставити оцінку]
        UC22[Переглянути свої оцінки]
    end

    subgraph AI["🤖 AI-функції"]
        UC23[Згенерувати AI-звіт по групі 🤖]
        UC24[Згенерувати персональний звіт 🤖]
        UC25[Спілкуватися з AI-репетитором 🤖]
        UC26[Відповісти на питання дня 🤖]
    end

    subgraph Notify["🔔 Сповіщення"]
        UC27[Переглянути сповіщення]
        UC28[Позначити прочитаним]
    end

    Student --- UC1
    Student --- UC2
    Student --- UC3
    Student --- UC5
    Student --- UC7
    Student --- UC16
    Student --- UC17
    Student --- UC18
    Student --- UC19
    Student --- UC22
    Student --- UC24
    Student --- UC25
    Student --- UC26
    Student --- UC27
    Student --- UC28

    Teacher --- UC1
    Teacher --- UC2
    Teacher --- UC3
    Teacher --- UC4
    Teacher --- UC6
    Teacher --- UC7
    Teacher --- UC8
    Teacher --- UC9
    Teacher --- UC10
    Teacher --- UC11
    Teacher --- UC12
    Teacher --- UC13
    Teacher --- UC14
    Teacher --- UC15
    Teacher --- UC16
    Teacher --- UC20
    Teacher --- UC21
    Teacher --- UC23
    Teacher --- UC27
    Teacher --- UC28

    classDef ai fill:#e0f2fe,stroke:#0369a1,stroke-width:2px
    class UC13,UC23,UC24,UC25,UC26 ai
```

### Розподіл функціоналу за ролями

| Use case | Студент | Викладач | Тип |
|---|:---:|:---:|---|
| Реєстрація / Логін / Refresh | ✅ | ✅ | Auth |
| Створити групу | ❌ | ✅ | Group (Owner only) |
| Приєднатись до групи за student-кодом | ✅ | ❌ | Group |
| Приєднатись як admin за teacher-кодом | ❌ | ✅ | Group |
| Видалити учасника | ❌ | ✅ (Admin/Owner) | Group |
| Регенерувати коди | ❌ | ✅ (Admin/Owner) | Group |
| Створити/редагувати/видалити завдання | ❌ | ✅ | Assignment |
| **Згенерувати quiz з тексту (AI)** | ❌ | ✅ | AI |
| Здати текст/файл/quiz | ✅ | ❌ | Submission |
| Переглянути всі здачі по завданню | ❌ | ✅ | Grading |
| Поставити оцінку | ❌ | ✅ | Grading |
| Переглянути свої оцінки | ✅ | ❌ | Grading |
| **AI-звіт по групі** | ❌ | ✅ | AI |
| **Персональний AI-звіт** | ✅ | ❌ | AI |
| **AI-репетитор (чат)** | ✅ | ❌ | AI |
| **Питання дня** | ✅ | ❌ | AI |
| Сповіщення (читати, позначати) | ✅ | ✅ | Notification |

### Передумови та обмеження

| Use case | Передумова |
|---|---|
| UC5 (приєднатись студентом) | Студент знає `student_code` групи; група не архівована; не є вже учасником |
| UC13 (quiz з тексту) | Викладач у групі (Admin/Owner); текст 50-3000 символів; ліміт 5 запитів/хв |
| UC23/UC24 (AI-звіти) | Кеш через `params_hash`; повторна генерація з тими ж даними поверне кешований звіт |
| UC25 (tutor) | Студент має активну membership у групі завдання; ліміт 15 повідомлень/хв |
| UC26 (питання дня) | Одне питання на студента на день; для нових студентів — fallback на випадкову тему |

---

## Висновки

Чотири діаграми покривають проект з різних кутів:

- **ER** — структура даних (для секції "Розробка бази даних" у дипломі)
- **Deployment** — як це фізично запускається (для секції "Розгортання")
- **Network** — як компоненти спілкуються і де межі безпеки (для секції "Безпека")
- **Use Case** — функціональні вимоги (для секції "Аналіз вимог")

Доповнюють діаграми C4 з `c4-diagrams.md`, які описують архітектурний рівень.
