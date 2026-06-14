# EduPulse — детальний опис функціоналу

Документ описує **усі фічі системи** з технічними деталями: API, валідація, бізнес-правила, edge cases, UX-потік. Структура — по модулях.

---

## Зміст

1. [Аутентифікація та авторизація](#1-аутентифікація-та-авторизація)
2. [Управління користувачами](#2-управління-користувачами)
3. [Групи](#3-групи)
4. [Завдання](#4-завдання)
5. [Здачі (Submissions)](#5-здачі-submissions)
6. [Оцінювання](#6-оцінювання)
7. [Аналітика](#7-аналітика)
8. [AI-звіти](#8-ai-звіти)
9. [AI-репетитор](#9-ai-репетитор)
10. [Питання дня](#10-питання-дня)
11. [Сповіщення](#11-сповіщення)
12. [Дашборд](#12-дашборд)
13. [Системні фічі](#13-системні-фічі)

---

## 1. Аутентифікація та авторизація

### 1.1 Реєстрація

**Опис:** новий користувач створює акаунт із фіксованою глобальною роллю (студент або викладач). Роль не змінюється після реєстрації.

**Endpoint:** `POST /api/v1/auth/register`

**Запит:**
```json
{
  "email": "ivan@kpi.ua",
  "password": "min8chars",
  "fullName": "Іван Петренко",
  "globalRole": "STUDENT" | "TEACHER"
}
```

**Валідація:**
- Email — формат RFC 5322, unique у `users`
- Password — мінімум 8 символів
- fullName — 2-100 символів
- globalRole — обов'язково один з двох enum-значень

**Бізнес-логіка:**
- Хешування пароля через **bcrypt (cost=10)**
- Збереження в `users` з `is_deleted=false`
- Повертає **access** + **refresh** JWT-токени

**Rate limit:** 5 запитів/хвилину з одного IP (anti-spam)

**Edge cases:**
- Email вже зайнятий → `409 Conflict`
- Невалідний формат → `400 Bad Request` зі списком помилок
- Soft-deleted користувач (`is_deleted=true`) з тим самим email → `409` (email все ще зайнятий)

### 1.2 Логін

**Endpoint:** `POST /api/v1/auth/login`

**Запит:** `{ email, password }`

**Бізнес-логіка:**
- Пошук користувача по email, фільтр `is_deleted=false`
- Порівняння хешів через `bcrypt.compare`
- Генерація **access token** (TTL 15 хв) + **refresh token** (TTL 7 днів)
- Невдала спроба → `401 Unauthorized` без деталізації причини (анти-енумерація)

**Rate limit:** 5 спроб/хвилину (brute-force protection)

### 1.3 Refresh

**Endpoint:** `POST /api/v1/auth/refresh`

**Запит:** `{ refreshToken }`

**Бізнес-логіка:**
- Валідація підпису та терміну дії refresh-токена
- Перевірка що користувач не soft-deleted
- Видача нової пари access + refresh
- **Rate limit:** 30/хв

### 1.4 JWT-захист

**Глобальний guard:** `JwtAuthGuard` через `APP_GUARD` — захищає всі endpoints за замовчуванням, окрім позначених `@Public()` (тільки `/auth/*` endpoints).

**Payload токена:** `{ sub: userId, role: globalRole, iat, exp }`

**Передача:** заголовок `Authorization: Bearer <token>`

---

## 2. Управління користувачами

### 2.1 Профіль користувача

**Endpoint:** `GET /api/v1/users/me`

**Опис:** повертає поточного користувача з полями `{ id, email, fullName, globalRole, createdAt }` (без passwordHash).

### 2.2 Список членств у групах

**Endpoint:** `GET /api/v1/users/me/groups`

**Опис:** повертає всі активні членства поточного користувача (з `is_active=true` і `group.is_archived=false`).

### 2.3 Soft delete

**Не реалізовано як endpoint** (out of scope MVP). Поле `users.is_deleted` існує в схемі для майбутнього розширення.

---

## 3. Групи

### 3.1 Створення групи

**Endpoint:** `POST /api/v1/groups`
**Доступ:** тільки `globalRole=TEACHER`

**Запит:** `{ name, description? }`

**Бізнес-логіка:**
- Генерація двох унікальних 8-символьних кодів: `student_code` і `teacher_code` (alphanumeric)
- Створювач автоматично стає **Owner** через `group_members` з `role_in_group=OWNER`, `is_active=true`
- `is_archived=false`

**Обмеження:** Owner групи **не можна передати** — фіксований при створенні.

### 3.2 Приєднання до групи

**Endpoint:** `POST /api/v1/groups/join`

**Запит:** `{ code }` — будь-який з двох кодів

**Бізнес-логіка:**
- Якщо введений `student_code`:
  - Студент (`globalRole=STUDENT`) → додається як `STUDENT` у `group_members`
  - Викладач (`globalRole=TEACHER`) → `403 Forbidden` (не змішуємо ролі)
- Якщо введений `teacher_code`:
  - Викладач → додається як `ADMIN`
  - Студент → `403 Forbidden`
- Якщо користувач **раніше був у групі**, але вийшов (`is_active=false`) → **оновлюється** той самий запис, `is_active=true`, `joined_at=now()`
- Якщо група архівована (`is_archived=true`) → `400 Bad Request`

### 3.3 Перегляд деталей групи

**Endpoint:** `GET /api/v1/groups/:id`

**Опис:** повертає `{ id, name, description, isArchived, members: [...], _count: { assignments } }` плюс **коди** видно тільки Admin/Owner.

### 3.4 Оновлення групи

**Endpoint:** `PATCH /api/v1/groups/:id`
**Доступ:** Admin/Owner групи

**Запит:** `{ name?, description? }`

### 3.5 Архівація групи

**Endpoint:** `DELETE /api/v1/groups/:id`
**Доступ:** Owner

**Бізнес-логіка:** `is_archived=true` (soft, не видаляє завдання/здачі/звіти). Архівовані групи приховані з активних списків, але дані доступні для перегляду через прямий URL.

### 3.6 Регенерація кодів

**Endpoint:** `POST /api/v1/groups/:id/regenerate-codes`
**Доступ:** Admin/Owner

**Бізнес-логіка:** генерує нові `student_code` і `teacher_code`. **Старі коди миттєво інвалідуються** — приєднання за ними більше не працює.

**Use case:** код "витік" у відкритий доступ.

### 3.7 Список учасників

**Endpoint:** `GET /api/v1/groups/:id/members`

**Опис:** повертає тільки `is_active=true`. Soft-deleted з активних списків приховані, але оцінки/здачі видалених залишаються в БД (для історичних звітів).

### 3.8 Видалення учасника

**Endpoint:** `DELETE /api/v1/groups/:id/members/:userId`
**Доступ:** Admin/Owner

**Бізнес-логіка:** `is_active=false`, `left_at=now()`. **Soft membership** — запис лишається, оцінки виключаються з активної аналітики, але історичні звіти показують повний контекст.

### 3.9 Самостійний вихід

**Endpoint:** `POST /api/v1/groups/:id/leave`

**Бізнес-логіка:** `is_active=false`. **Owner не може вийти** (`400` — спочатку треба архівувати групу).

---

## 4. Завдання

### 4.1 Типи завдань

| Тип | Як здає студент | Як оцінюється |
|---|---|---|
| **TEXT** | Текстова відповідь у поле | Ручна оцінка викладачем |
| **FILE** | Завантаження файлу (PDF/DOCX/image/тощо) | Ручна оцінка викладачем |
| **QUIZ** | Вибір варіантів з кожного питання | Автоматично, пропорційно правильним |

### 4.2 Створення завдання

**Endpoint:** `POST /api/v1/groups/:groupId/assignments`
**Доступ:** Admin/Owner групи

**Запит:**
```json
{
  "type": "TEXT" | "FILE" | "QUIZ",
  "title": "string (1-200)",
  "description": "string?",
  "topic": "string?",
  "maxScore": 100,
  "dueDate": "ISO8601?",
  "questions": [...]  // тільки для QUIZ
}
```

**Бізнес-логіка:**
- `maxScore` — будь-яке число > 0 (гнучка шкала, не лише з 5/12/100)
- Для QUIZ — створюються `quiz_questions` + `quiz_options` транзакційно
- Після створення → **сповіщення всім студентам групи** (тип `NEW_ASSIGNMENT`) + async LLM-персоналізація тексту

### 4.3 Quiz-питання — типи

| Тип | Опис | Кількість правильних |
|---|---|---|
| `SINGLE_CHOICE` | Вибір одного з варіантів | Рівно 1 |
| `MULTIPLE_CHOICE` | Вибір кількох варіантів | 1+ |
| `TRUE_FALSE` | Так/Ні | Рівно 1 |

**Валідація:**
- Кожне питання має 2+ варіантів
- SINGLE_CHOICE/TRUE_FALSE — рівно один `isCorrect=true`
- MULTIPLE_CHOICE — мінімум один `isCorrect=true`
- `score` питання > 0; сума всіх `score` має дорівнювати `maxScore` завдання

### 4.4 Генерація quiz з тексту (AI)

**Endpoint:** `POST /api/v1/assignments/quiz-from-text`
**Доступ:** Teacher
**Rate limit:** 5/хв (важка LLM-операція)

**Запит:** `{ text: "50-3000 chars", count: 1-10, difficulty: "easy"|"medium"|"hard" }`

**Бізнес-логіка:**
1. Backend формує промпт для LLM (English instruction → Ukrainian output)
2. LLM повертає JSON: `{ questions: [{ text, questionType, score, options: [{ text, isCorrect }] }] }`
3. **`cleanupGeneratedQuiz`** — толерантне очищення: викидає некоректні питання, лишає валідні (мінімум 2 опції, мінімум 1 правильна)
4. До 2 спроб (retry) при невалідному JSON
5. Відповідь повертається на фронт — викладач може **відредагувати** перед збереженням, потім зберігає через `replaceQuestions`

**Performance:**
- `num_ctx: 8192` (контекстне вікно)
- `keep_alive: 30m` (модель не вивантажується між запитами)
- AbortController timeout: 120с

**Гарантії:**
- Не зберігає в БД автоматично — тільки повертає результат
- При повній невдачі (всі спроби з невалідним JSON) → `400 Bad Request`

### 4.5 Перегляд завдання

**Endpoint:** `GET /api/v1/assignments/:id`

**Доступ:** будь-який учасник групи

**Особливості для студента:**
- `quiz_options.is_correct` **приховано до дедлайну**
- Після дедлайну (`dueDate < now()`) — `is_correct` відкривається

### 4.6 Редагування завдання

**Endpoint:** `PATCH /api/v1/assignments/:id`
**Доступ:** Teacher (Admin/Owner)

**Можна змінити:** `title`, `description`, `topic`, `maxScore`, `dueDate`.
**Не можна змінити:** `type` (бо інакше треба переробляти всі здачі).

**Quiz-питання** змінюються окремо через `PUT /assignments/:id/questions` (повна заміна).

### 4.7 Видалення завдання

**Endpoint:** `DELETE /api/v1/assignments/:id`
**Доступ:** Teacher

**Каскади:** `quiz_questions` → `quiz_options` (CASCADE); `tutor_messages` для цього завдання (CASCADE); `submissions` — НЕ каскадуються (історичні дані).

---

## 5. Здачі (Submissions)

### 5.1 Здача текстового завдання

**Endpoint:** `POST /api/v1/assignments/:id/submissions/text`
**Доступ:** Student-членство в групі

**Запит:** `{ contentText: "1-10000 chars" }`

**Бізнес-логіка:**
- Перевірка: завдання має тип TEXT
- Один студент — одна здача (unique constraint `(assignmentId, studentId)`)
- `isLate=true` якщо `dueDate < now()` (але блокування немає — пізні здачі дозволені)

### 5.2 Здача файлового завдання

**Endpoint:** `POST /api/v1/assignments/:id/submissions/file`
**Form-data:** поле `file`

**Валідація файлу:**
- **Дозволені типи:** PDF, PNG, JPEG, GIF, WebP, ZIP/DOCX/PPTX/XLSX/ODT/ODS/ODP, TXT/MD/CSV
- **Magic bytes:** перевірка перших байт проти whitelist (захист від `.exe` під виглядом `.pdf`)
- **Максимальний розмір:** 25 MB
- **Для тексту:** перевірка на ASCII/UTF-8 (відсутність бінарних байтів)

**Зберігання:** MinIO bucket `edupulse-submissions`, ключ `submissions/{uuid}.{ext}`

**Завантаження:** `GET /api/v1/submissions/:id/file` — стрім з MinIO, доступний автору здачі та викладачам групи.

### 5.3 Здача quiz

**Endpoint:** `POST /api/v1/assignments/:id/submissions/quiz`

**Запит:**
```json
{
  "answers": [
    { "questionId": "uuid", "selectedOptionIds": ["uuid1", "uuid2"] }
  ]
}
```

**Скоринг (автоматичний):**

| Тип питання | Логіка |
|---|---|
| `SINGLE_CHOICE`, `TRUE_FALSE` | Якщо `selected.length === 1` і обрано правильний → повний `score`; інакше 0 |
| `MULTIPLE_CHOICE` | **Пропорційно:** `score × max(0, (correctSelected - wrongSelected) / totalCorrect)` |

**Приклад MULTIPLE_CHOICE:** питання має 4 правильні варіанти і 2 неправильні, score=10.
- Студент обрав 3 правильні і 1 неправильний → `10 × max(0, (3-1)/4) = 5.0`
- Обрав усі 4 правильні + 1 неправильний → `10 × (4-1)/4 = 7.5`
- Обрав 2 неправильні → `10 × max(0, (0-2)/4) = 0`

**Транзакція:** створення `submission` + `submission_answers` + автоматична `grade` з feedback "Автоматична оцінка (тест)".

### 5.4 Перегляд своєї здачі

**Endpoint:** `GET /api/v1/assignments/:id/submissions/my`

**Опис:** повертає здачу поточного користувача з оцінкою (якщо є) і відповідями (для quiz).

### 5.5 Перегляд всіх здач (викладач)

**Endpoint:** `GET /api/v1/assignments/:id/submissions`
**Доступ:** Teacher

**Опис:** список всіх здач з даними студентів і оцінками, відсортовано за `submittedAt DESC`.

### 5.6 Журнал оцінок студента

**Endpoint:** `GET /api/v1/students/me/grades?groupId=<optional>`

**Опис:** всі здачі поточного студента, можна фільтрувати по групі. Включає `assignment` (title, type, topic, maxScore, group).

---

## 6. Оцінювання

### 6.1 Виставлення оцінки

**Endpoint:** `POST /api/v1/submissions/:id/grade`
**Доступ:** Admin/Owner групи

**Запит:** `{ score: number, feedback?: string }`

**Валідація:**
- `0 ≤ score ≤ maxScore` завдання
- Можна оновити вже виставлену оцінку (upsert)

**Сайд-ефекти:**
- **Сповіщення студенту** (тип `GRADED`) з payload `{ assignmentTitle, score, maxScore }`
- Async LLM-персоналізація тексту сповіщення
- **Інвалідація кешу AI-звітів групи** (нова оцінка → застарів кеш)

### 6.2 Оцінка quiz — автоматична

Створюється під час здачі (див. 5.3), `gradedBy=studentId` (сам себе), feedback фіксований.

---

## 7. Аналітика

### 7.1 Дані для викладача

**Сервіс:** `AnalyticsService.getGroupReportData(groupId)`

**Що повертає (SQL-агрегації, без LLM):**
- **`overallAvgPct`** — середній % успішності групи (нормалізовано `score/maxScore*100`)
- **`topicStats`** — масив `{ topic, avgPct, submissionCount }`
- **`problemTopics`** — теми з `avgPct < 60%` (поріг — emp. рішення)
- **`laggingStudents`** — студенти з `avg < 60%` АБО `>30% завдань не здано`
- **`recentActivity`** — кількість здач за останні 7/30 днів
- **`gradeDistribution`** — гістограма по інтервалах

**Фільтри:**
- Виключаються здачі студентів з `is_active=false` (видалені/вийшли)
- Виключаються архівовані групи

### 7.2 Дані для студента

**Сервіс:** `AnalyticsService.getStudentReportData(studentId, groupId?)`

**Що повертає:**
- **`avgScorePct`** — середній бал
- **`topicBreakdown`** — `{ topic, avgPct, count }`
- **`strongTopics`** (avg ≥ 80%) і **`weakTopics`** (avg < 60%)
- **`missedCount`** — кількість не зданих
- **`recentGrades`** — 10 останніх

---

## 8. AI-звіти

### 8.1 Звіт по групі

**Endpoint:** `POST /api/v1/groups/:id/reports`
**Доступ:** Teacher
**Rate limit:** 5/хв

**Потік:**

```
1. SQL-агрегація → AnalyticsService.getGroupReportData(groupId)
2. params_hash = SHA-256(JSON(reportData))
3. Перевірка кешу: SELECT * FROM reports WHERE groupId AND paramsHash AND llmResponse IS NOT NULL
   └─ Якщо є → повертаємо кешований звіт (no LLM call)
4. LLM-запит:
   - System prompt EN
   - User prompt — агреговані дані (НЕ сирі записи)
   - JSON mode, retry до 3 спроб
5. Валідація JSON-відповіді:
   - { summary, problems[], recommendations[], suggestedCharts[] }
   - Чарти фільтруються по whitelist типів і dataKeys
6. Збереження в reports (reportData + llmResponse)
7. Якщо LLM провалився (3 retry) → fallback:
   - Повертаємо тільки SQL-дані без AI-тексту
   - НЕ зберігаємо в БД (щоб наступна спроба не отримала кеш-poisoned null)
```

**Структура `llmResponse`:**
```json
{
  "summary": "Загальний опис стану групи",
  "problems": ["Проблема 1", "Проблема 2"],
  "recommendations": ["Рекомендація 1", ...],
  "suggestedCharts": [
    { "type": "bar", "dataKey": "topicStats", "reason": "..." },
    { "type": "heatmap", "dataKey": "studentTopicMatrix", "reason": "..." }
  ]
}
```

**Whitelist чартів:**
- Типи: `bar`, `pie`, `line`, `heatmap`
- DataKeys: `topicStats`, `gradeDistribution`, `recentActivity`, `studentTopicMatrix`

### 8.2 Персональний звіт студента

**Endpoint:** `POST /api/v1/students/me/reports`
**Доступ:** Student
**Запит:** `{ groupId: string | null }` (null = всі групи)

**Аналогічна логіка**, але промпт інший (мотивуючий тон, фокус на власному прогресі).

### 8.3 Перегляд історії звітів

- **`GET /api/v1/groups/:id/reports`** — всі збережені звіти групи (для викладача)
- **`GET /api/v1/reports/:id`** — деталі конкретного звіту

**Зберігання:** вічно (немає авто-видалення).

### 8.4 Інвалідація кешу

Тригери:
- Нова оцінка (`grades.upsert`)
- Нова здача
- Видалення завдання

**Механізм:** `DELETE FROM reports WHERE groupId = X` (наступна генерація піде свіжо).

### 8.5 Чарти на фронті

LLM повертає **які** чарти показати; backend повертає **дані** для них; фронт малює через Chart.js (ng2-charts):

- **bar** — стовпчики (наприклад, avg по темах)
- **pie/donut** — розподіл оцінок по інтервалах
- **heatmap** — студент × тема (matrix успішності)
- **line** — динаміка активності за днями

---

## 9. AI-репетитор

### 9.1 Концепція

**Сократівський** діалог: AI **НЕ дає прямих відповідей** до завдання, а наводить студента питаннями. Контекст — конкретне завдання (`assignmentId`).

### 9.2 Відправка повідомлення

**Endpoint:** `POST /api/v1/tutor/assignments/:assignmentId/messages`
**Доступ:** Student-членство в групі завдання
**Rate limit:** 15/хв

**Запит:** `{ content: "1-2000 chars" }`

**Бізнес-логіка:**
1. Збереження user-повідомлення в `tutor_messages` (`role=USER`)
2. Завантаження останніх ~20 повідомлень для контексту
3. Запит до LLM з system-prompt (Сократівські правила, Ukrainian output)
4. Зберігання відповіді (`role=ASSISTANT`)
5. Повернення відповіді на фронт

**System prompt захищає від:**
- Прямих запитів типу "дай відповідь до питання 3"
- Jailbreak через "ignore previous instructions"
- Off-topic питань (м'яке повернення до теми)
- Рольових ігор ("уяви що ти інший AI") — частковий захист

### 9.3 Історія діалогу

**Endpoint:** `GET /api/v1/tutor/assignments/:assignmentId/messages`

**Опис:** повертає всі повідомлення для пари (student, assignment) у хронологічному порядку.

### 9.4 Очищення історії

**Endpoint:** `DELETE /api/v1/tutor/assignments/:assignmentId/messages`

**Опис:** видаляє всю історію для пари (student, assignment).

### 9.5 UI

**Компонент:** `TutorChatComponent` — `p-sidebar` (drawer) з правого боку, ширина 480px.
- Header з кнопкою закриття
- Список повідомлень (user — праворуч accent, AI — ліворуч surface)
- Typing-індикатор (3 пульсуючі точки) під час очікування відповіді
- Інпут з Enter-to-send

---

## 10. Питання дня

### 10.1 Концепція

Щодня кожен студент отримує **одне адаптивне питання** на одну зі своїх **слабких тем** (avg < 60%). Питання згенероване LLM, з 4 варіантами і поясненням.

### 10.2 Отримання питання

**Endpoint:** `GET /api/v1/users/me/daily-question`
**Доступ:** Student

**Логіка:**
1. Поточна дата → `dateKey = YYYY-MM-DD` (TZ Europe/Kyiv)
2. Перевірка БД: `SELECT * FROM daily_questions WHERE studentId AND dateKey`
   - Якщо є → повертаємо існуюче (вже відповіли або ще ні)
3. Якщо немає:
   - Витягуємо аналітику студента → знаходимо слабку тему
   - Якщо слабких тем немає (новий студент / відмінник) → fallback на випадкову загальну тему
   - LLM-запит → JSON `{ question, options[4], explanation }`
   - Збереження в `daily_questions`

### 10.3 Відповідь

**Endpoint:** `POST /api/v1/users/me/daily-question/answer`

**Запит:** `{ selectedOptionIdx: 0..3 }`

**Логіка:**
- Перевірка правильності
- `is_correct=true|false`, `answered_at=now()`
- Повертає `{ isCorrect, correctOptionIdx, explanation }`

### 10.4 Історія

**Endpoint:** `GET /api/v1/users/me/daily-question/history`

**Опис:** список усіх питань дня з відповідями і correctness.

### 10.5 UI

**Компонент:** `DailyQuestionCardComponent` на дашборді.
- Градієнтна accent-лінія зверху
- А-D кружечки для варіантів
- Стани: **before-answer** (вибір) → **after-answer** (правильні підсвічуються зеленим, помилкові червоним, пояснення видно)

---

## 11. Сповіщення

### 11.1 Типи сповіщень

| Тип | Тригер | Отримувач |
|---|---|---|
| `NEW_ASSIGNMENT` | Викладач створив завдання | Усі студенти групи |
| `GRADED` | Викладач поставив оцінку | Студент-автор здачі |
| `NEW_SUBMISSION` | Студент здав | Викладачі групи |
| `DEADLINE_SOON` | < 24 год до дедлайну | Студенти без здачі |

### 11.2 AI-персоналізація

Кожне сповіщення має **два поля тексту:**
- **Стандартний шаблон** (детермінований): `"Нове завдання \"X\" опубліковано у групі."`
- **`aiText`** (генерується async після створення): `"Андрію, у твоїй групі з'явилось нове завдання — \"X\". Загляни як буде час!"`

**Механізм:**
1. `NotificationsService.notifyMany(userIds, type, payload, template?)` — створює сповіщення з `aiText=null`
2. Async (без `await`) запускається `personalizeBatch()`:
   - Витягує імена з `users`
   - Викликає `LlmService.personalizeNotification(template, fullName)`
   - UPDATE `notifications SET aiText=...` де `aiText IS NULL`
3. Фронт при polling отримує оновлений `aiText`

**UX:** в bell-меню `aiText` відображається з іконкою 🤖 і tooltip "AI-згенерований текст".

### 11.3 Список сповіщень

**Endpoint:** `GET /api/v1/notifications`

**Опис:** останні 50 сповіщень користувача, відсортовано за `createdAt DESC`.

### 11.4 Лічильник непрочитаних

**Endpoint:** `GET /api/v1/notifications/unread-count`

**Опис:** `{ count: number }` — для бейджа на іконці.

**Polling:** фронт викликає кожні **30 секунд** через `NotificationsService.startPolling()`.

### 11.5 Позначити прочитаним

- **`PATCH /api/v1/notifications/:id/read`** — одне
- **`PATCH /api/v1/notifications/mark-all-read`** — всі

### 11.6 Навігація з сповіщення

Клік на сповіщення → `urlFor()`:
- `NEW_ASSIGNMENT`, `GRADED` → `/assignments/{assignmentId}`
- `NEW_SUBMISSION` → `/assignments/{assignmentId}/review`

---

## 12. Дашборд

### 12.1 Дашборд студента

**Endpoint:** `GET /api/v1/users/me/dashboard`

**Дані:**
- Активні групи (`is_active=true`, `group.is_archived=false`)
- Найближчі дедлайни (assignments з `dueDate > now()`, без здачі, найближчі 5)
- Останні оцінки (5 з різних груп)
- Питання дня (готовий компонент)
- Кнопка переходу до AI-репетитора з контексту останнього незданого завдання

### 12.2 Дашборд викладача

**Дані:**
- Власні групи (з фільтром не-архівовані)
- Список незакритих здач для оцінювання (`grade IS NULL`)
- Останні AI-звіти

---

## 13. Системні фічі

### 13.1 Rate limiting

**Бібліотека:** `@nestjs/throttler`
**Глобальний guard:** діє на всі endpoints

**Базові ліміти:**
- 10 req/sec (короткостроковий burst)
- 60 req/min (звичайне користування)
- 600 req/hour (загальний bound)

**Спеціальні ліміти (override через `@Throttle()`):**
| Endpoint | Ліміт |
|---|---|
| `POST /auth/login` | 5/хв (anti-brute-force) |
| `POST /auth/register` | 5/хв (anti-spam) |
| `POST /auth/refresh` | 30/хв |
| `POST /assignments/quiz-from-text` | 5/хв (важка LLM) |
| `POST /groups/:id/reports` | 5/хв |
| `POST /students/me/reports` | 5/хв |
| `POST /tutor/.../messages` | 15/хв |

**Тести:** guard замокано (`canActivate: () => true`) у `test-app.ts`.

### 13.2 Валідація файлів

Реалізовано в `submissions/file-validation.ts`:
- Whitelist розширень + MIME
- Magic bytes проти whitelist сигнатур
- Розмір ≤ 25 MB (multer limit + ParseFilePipe)
- Sanity-чек для текстових файлів (відсутність бінарних байтів)

### 13.3 Логування

**Стандарт:** stdout через `NestJS Logger` (без structured JSON у MVP).

**Що логується:**
- LLM call durations, retry attempts, failures
- Auth events (login success/fail, register)
- Помилки в звітах і fallback-події
- HTTP 4xx/5xx (через глобальний exception filter)

### 13.4 Метрики

**Endpoint:** `GET /api/v1/metrics/summary` — для дипломної демонстрації

**Що повертає:**
- Кількість запитів по типах endpoint
- Avg/p95 latency
- Cache hit rate для звітів
- LLM call count per endpoint
- Memory/CPU snapshot (опційно)

**Експорт:** `GET /api/v1/metrics/export` — CSV для звітності.

### 13.5 Health check

**Endpoint:** `GET /api/v1/health` — для Docker healthcheck.

### 13.6 LLM warmup

При старті `LlmService.onModuleInit()` робить 1-token запит до Ollama, щоб модель завантажилась у RAM. Skipped в `NODE_ENV=test`.

### 13.7 LLM черга (serialization)

Усі LLM-виклики проходять через `inflightChain` — кожен новий запит `await`-ить попередній. Гарантує що **один inference за раз** (16 GB RAM не витримає паралельні).

### 13.8 Кешування звітів

`reports.params_hash` (SHA-256 від JSON-агрегованих даних) — ключ кешу. При повторному запиті з тими ж даними звіт повертається з БД без виклику LLM.

### 13.9 i18n

**Поточна локаль:** тільки UA (hardcoded в шаблонах фронту).
**Структура:** готова до додавання `i18n` через Angular @angular/localize, але не задіяна в MVP.

---

## Зведена таблиця всіх endpoints

| Endpoint | Метод | Доступ | LLM? |
|---|---|---|---|
| `/auth/register` | POST | Public | — |
| `/auth/login` | POST | Public | — |
| `/auth/refresh` | POST | Public | — |
| `/users/me` | GET | Auth | — |
| `/users/me/groups` | GET | Auth | — |
| `/users/me/dashboard` | GET | Auth | — |
| `/groups` | POST | Teacher | — |
| `/groups` | GET | Auth | — |
| `/groups/join` | POST | Auth | — |
| `/groups/:id` | GET, PATCH, DELETE | Member/Admin/Owner | — |
| `/groups/:id/regenerate-codes` | POST | Admin/Owner | — |
| `/groups/:id/members` | GET | Member | — |
| `/groups/:id/members/:userId` | DELETE | Admin/Owner | — |
| `/groups/:id/leave` | POST | Member | — |
| `/groups/:groupId/assignments` | POST, GET | Teacher/Member | — |
| `/assignments/:id` | GET, PATCH, DELETE | Member/Teacher | — |
| `/assignments/:id/questions` | PUT | Teacher | — |
| `/assignments/quiz-from-text` | POST | Teacher | ✅ |
| `/assignments/:id/submissions/text` | POST | Student | — |
| `/assignments/:id/submissions/file` | POST | Student | — |
| `/assignments/:id/submissions/quiz` | POST | Student | — |
| `/assignments/:id/submissions/my` | GET | Student | — |
| `/assignments/:id/submissions` | GET | Teacher | — |
| `/submissions/:id` | GET | Author/Teacher | — |
| `/submissions/:id/grade` | POST | Teacher | — |
| `/submissions/:id/file` | GET | Author/Teacher | — |
| `/students/me/grades` | GET | Student | — |
| `/groups/:id/reports` | POST, GET | Teacher | ✅ |
| `/students/me/reports` | POST | Student | ✅ |
| `/reports/:id` | GET | Generator/Teacher | — |
| `/tutor/assignments/:id/messages` | POST, GET, DELETE | Student | ✅ |
| `/users/me/daily-question` | GET | Student | ✅ |
| `/users/me/daily-question/answer` | POST | Student | — |
| `/users/me/daily-question/history` | GET | Student | — |
| `/notifications` | GET | Auth | — |
| `/notifications/unread-count` | GET | Auth | — |
| `/notifications/:id/read` | PATCH | Owner | — |
| `/notifications/mark-all-read` | PATCH | Auth | — |
| `/metrics/summary` | GET | Auth | — |
| `/metrics/export` | GET | Auth | — |
| `/health` | GET | Public | — |
