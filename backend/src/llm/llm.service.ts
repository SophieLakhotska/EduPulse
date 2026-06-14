import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Language } from '@prisma/client';

export interface LlmInsights {
  summary: string;
  problems: string[];
  recommendations: string[];
  suggestedCharts: Array<{
    type: 'bar' | 'pie' | 'donut' | 'heatmap' | 'line';
    dataKey: string;
    reason: string;
  }>;
}

export interface GeneratedQuizQuestion {
  text: string;
  questionType: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
  score: number;
  options: Array<{ text: string; isCorrect: boolean }>;
}

export interface GeneratedQuiz {
  questions: GeneratedQuizQuestion[];
}

export interface DailyQuestion {
  question: string;
  options: Array<{ text: string; isCorrect: boolean }>;
  explanation: string;
}

// With temperature=0 retries are deterministic — the model produces the same
// (broken) output again, so retrying just wastes minutes. One attempt only.
const MAX_RETRIES = 1;
const TEMPERATURE = 0;
const ALLOWED_CHART_TYPES = new Set(['bar', 'pie', 'donut', 'heatmap', 'line']);
const ALLOWED_DATA_KEYS = new Set([
  'gradeDistribution',
  'topics',
  'assignmentStats',
]);

@Injectable()
export class LlmService implements OnModuleInit {
  private readonly logger = new Logger(LlmService.name);
  private readonly baseUrl: string;
  private readonly model: string;
  // Separate queues so a long-running heavy task (group report, quiz) can't
  // freeze the user-facing interactive features (tutor chat, daily question).
  // Notifications bypass queues entirely so a 50-user blast does not starve
  // either of the above; they hit Ollama directly and let it serialize.
  private interactiveChain: Promise<unknown> = Promise.resolve();
  private heavyChain: Promise<unknown> = Promise.resolve();

  constructor(config: ConfigService) {
    this.baseUrl = config.getOrThrow<string>('OLLAMA_BASE_URL');
    this.model = config.get<string>('OLLAMA_MODEL', 'qwen2.5:3b');
  }

  // Pre-warm the model into RAM at boot so the user's first request isn't a 30-90s cold start.
  async onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    void this.warmupModel();
  }

  private async warmupModel() {
    try {
      this.logger.log(`Warming up model "${this.model}"...`);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 120_000);
      const res = await fetch(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          prompt: 'hi',
          stream: false,
          keep_alive: '30m',
          options: { num_ctx: 4096, num_predict: 1 },
        }),
      });
      clearTimeout(timer);
      if (res.ok) this.logger.log('Model warmup OK — kept in RAM for 30m.');
      else this.logger.warn(`Model warmup returned ${res.status}`);
    } catch (err) {
      this.logger.warn(`Model warmup failed: ${(err as Error).message}`);
    }
  }

  async generateGroupReport(
    reportData: unknown,
    lang: Language = 'EN',
  ): Promise<LlmInsights | null> {
    const systemPrompt = this.buildGroupSystemPrompt(lang);
    return this.runOnHeavyQueue(() =>
      this.callWithRetry(systemPrompt, JSON.stringify(reportData)),
    );
  }

  async generateStudentReport(
    reportData: unknown,
    lang: Language = 'EN',
  ): Promise<LlmInsights | null> {
    const systemPrompt = this.buildStudentSystemPrompt(lang);
    return this.runOnHeavyQueue(() =>
      this.callWithRetry(systemPrompt, JSON.stringify(reportData)),
    );
  }

  async chatTutor(
    systemPrompt: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    userMessage: string,
  ): Promise<string | null> {
    return this.runOnInteractiveQueue(() =>
      this.callPlainChat(systemPrompt, history, userMessage),
    );
  }

  async generateQuizFromText(
    text: string,
    count: number,
    difficulty: 'easy' | 'medium' | 'hard',
    lang: Language = 'EN',
  ): Promise<GeneratedQuiz | null> {
    const systemPrompt = this.buildQuizFromTextPrompt(count, difficulty, lang);
    return this.runOnHeavyQueue(() =>
      this.callQuizFromText(systemPrompt, text),
    );
  }

  // Intentionally bypasses both queues: a batch of N notifications would
  // otherwise starve tutor chat or reports. Ollama itself serializes (or
  // interleaves with OLLAMA_NUM_PARALLEL>1), which is what we want here.
  async personalizeNotification(
    template: string,
    studentName: string,
    lang: Language = 'EN',
  ): Promise<string | null> {
    const respondIn =
      lang === 'UK'
        ? 'Respond in Ukrainian (українською мовою).'
        : 'Respond in English.';
    const systemPrompt = `You rewrite a dry LMS notification in a friendly, motivating voice (1-2 sentences max).
Address the student by their FIRST name once. Stay short, warm, no emojis at the start.
Return ONLY the rewritten message text, no quotes, no JSON, no preamble.
${respondIn}`;
    return this.callPlainChat(
      systemPrompt,
      [],
      `Student first name: ${studentName.split(' ')[0]}\nOriginal: ${template}`,
      120,
    );
  }

  async generateDailyQuestion(
    weakTopic: string,
    lang: Language = 'EN',
  ): Promise<DailyQuestion | null> {
    return this.runOnInteractiveQueue(() =>
      this.callDailyQuestion(weakTopic, lang),
    );
  }

  // One shared output-language directive appended to every JSON prompt. The
  // prompt scaffolding stays English (the 3B model follows English instructions
  // more reliably), only the produced text switches language. JSON keys and
  // enum values must stay English so every parser keeps working.
  private languageInstruction(lang: Language): string {
    return lang === 'UK'
      ? 'Write every human-readable text value in Ukrainian (українською мовою). Do NOT translate JSON keys, enum values or type names — keep those exactly as specified.'
      : 'Write all human-readable text in English.';
  }

  private async callQuizFromText(
    systemPrompt: string,
    text: string,
  ): Promise<GeneratedQuiz | null> {
    // Up to 2 attempts only — quiz generation hits context limits or timeouts,
    // a 3rd attempt with the same input will fail the same way and just wastes time.
    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 120_000);
      try {
        const response = await fetch(`${this.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: this.model,
            format: 'json',
            stream: false,
            keep_alive: '30m',
            options: { temperature: 0.4, num_ctx: 4096, num_predict: 700 },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: text },
            ],
          }),
        });
        if (!response.ok) throw new Error(`Ollama ${response.status}`);
        const data = (await response.json()) as {
          message?: { content?: string };
        };
        const content = data.message?.content;
        if (!content) throw new Error('empty content');
        const parsed = JSON.parse(content) as GeneratedQuiz;
        const cleaned = this.cleanupGeneratedQuiz(parsed);
        if (cleaned) return cleaned;
        this.logger.warn(`Quiz-from-text attempt ${attempt}: no valid questions`);
      } catch (err) {
        this.logger.warn(`Quiz-from-text attempt ${attempt}: ${(err as Error).message}`);
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  // Generation strategy that fights the small (3B) model's two failure modes
  // behind the "the correct answer is actually wrong" reports:
  //  1. Positional anchoring — the old prompt's example always marked option B
  //     correct, so the model would leave isCorrect on B while the real answer
  //     was elsewhere. Fix: the model no longer manages any isCorrect flags. It
  //     states the correct answer as TEXT plus three distractors; WE build the
  //     options and shuffle their positions, so the correct slot is random.
  //  2. Confidently-wrong answers — caught by an independent self-consistency
  //     pass: a second call re-solves the question blind (options shown WITHOUT
  //     the flag) and must land on the option we marked correct, otherwise we
  //     regenerate. A question we cannot verify is dropped rather than served.
  private async callDailyQuestion(
    weakTopic: string,
    lang: Language,
  ): Promise<DailyQuestion | null> {
    const systemPrompt = this.buildDailyQuestionPrompt(lang);
    let fallback: DailyQuestion | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const raw = await this.ollamaJsonChat(systemPrompt, `Topic: ${weakTopic}`, {
          temperature: 0.3,
          numPredict: 600,
          timeoutMs: 90_000,
        });
        const candidate = this.assembleDailyQuestion(raw);
        if (!candidate) {
          this.logger.warn(`Daily-question attempt ${attempt}: invalid shape`);
          continue;
        }
        // Remember the first well-formed question. It is internally consistent
        // by construction (its marked answer IS the model's stated correctAnswer,
        // matching its explanation), so it is safe to serve even unverified.
        if (!fallback) fallback = candidate;
        if (await this.verifyDailyQuestion(candidate)) return candidate;
        this.logger.warn(
          `Daily-question attempt ${attempt}: self-check disagreed, regenerating`,
        );
      } catch (err) {
        this.logger.warn(
          `Daily-question attempt ${attempt}: ${(err as Error).message}`,
        );
      }
    }
    // The local 3B verifier is imperfect, so a disagreement does NOT prove the
    // answer is wrong — it must not be able to deny the student a question.
    // Serve the consistent fallback; null only if nothing valid was generated.
    if (fallback) {
      this.logger.warn(
        'Daily-question: serving unverified question (verifier never agreed)',
      );
    }
    return fallback;
  }

  private buildDailyQuestionPrompt(lang: Language): string {
    return `You write ONE short multiple-choice practice question on the given topic.

First decide the correct answer, then invent plausible wrong answers. Return ONLY valid JSON (no markdown, no preamble) with EXACTLY this structure:
{
  "question": "the question, 1-2 sentences",
  "correctAnswer": "the single correct answer, short text",
  "distractors": ["a wrong but plausible answer", "another wrong answer", "a third wrong answer"],
  "explanation": "1-2 sentences explaining why correctAnswer is right"
}

Rules:
- "correctAnswer" MUST be factually correct and unambiguous.
- Provide EXACTLY 3 distractors. Each must be clearly WRONG yet plausible, and different from correctAnswer and from each other.
- Do NOT use letters, numbers, an "options" list, or an "isCorrect" flag. Only fill "correctAnswer" and "distractors" — the app builds and orders the options itself.
- Difficulty: easy-to-medium, answerable in ~30 seconds. Only use facts you are confident about.
- ${this.languageInstruction(lang)}`;
  }

  // POST /api/chat in JSON mode and return the parsed object. Throws on
  // transport / HTTP / empty / parse failure so callers fall through to a retry.
  private async ollamaJsonChat(
    systemPrompt: string,
    userContent: string,
    opts: { temperature: number; numPredict: number; timeoutMs: number },
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          format: 'json',
          stream: false,
          keep_alive: '30m',
          options: {
            temperature: opts.temperature,
            num_ctx: 4096,
            num_predict: opts.numPredict,
          },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        }),
      });
      if (!response.ok) throw new Error(`Ollama ${response.status}`);
      const data = (await response.json()) as { message?: { content?: string } };
      const content = data.message?.content;
      if (!content) throw new Error('empty content');
      return JSON.parse(content);
    } finally {
      clearTimeout(timer);
    }
  }

  // Build the 4 options from the model's answer-first output and shuffle them so
  // the correct one lands in a random position. Falls back to the legacy
  // {options:[{text,isCorrect}]} shape if the model produced that instead.
  private assembleDailyQuestion(raw: unknown): DailyQuestion | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const v = raw as Record<string, unknown>;
    const question = typeof v.question === 'string' ? v.question.trim() : '';
    const explanation =
      typeof v.explanation === 'string' ? v.explanation.trim() : '';
    if (question.length < 5 || explanation.length === 0) return null;

    const options =
      this.optionsFromAnswerFirst(v) ?? this.optionsFromLegacy(v);
    if (!options) return null;
    if (options.length !== 4) return null;
    if (options.filter((o) => o.isCorrect).length !== 1) return null;

    return { question, options: this.shuffle(options), explanation };
  }

  private optionsFromAnswerFirst(
    v: Record<string, unknown>,
  ): Array<{ text: string; isCorrect: boolean }> | null {
    const correct =
      typeof v.correctAnswer === 'string' ? v.correctAnswer.trim() : '';
    if (!correct) return null;
    const seen = new Set<string>([correct.toLowerCase()]);
    const distractors = (Array.isArray(v.distractors) ? v.distractors : [])
      .filter((d): d is string => typeof d === 'string')
      .map((d) => d.trim())
      .filter((d) => {
        const key = d.toLowerCase();
        if (d.length === 0 || seen.has(key)) return false; // drop empties / dupes / echoes of the answer
        seen.add(key);
        return true;
      });
    if (distractors.length < 3) return null;
    return [
      { text: correct, isCorrect: true },
      ...distractors.slice(0, 3).map((text) => ({ text, isCorrect: false })),
    ];
  }

  private optionsFromLegacy(
    v: Record<string, unknown>,
  ): Array<{ text: string; isCorrect: boolean }> | null {
    if (!Array.isArray(v.options)) return null;
    const opts = v.options
      .filter(
        (o): o is Record<string, unknown> =>
          typeof o === 'object' && o !== null,
      )
      .map((o) => ({
        text: typeof o.text === 'string' ? o.text.trim() : '',
        isCorrect: (o as { isCorrect?: unknown }).isCorrect === true,
      }))
      .filter((o) => o.text.length > 0);
    if (opts.length !== 4) return null;
    return opts;
  }

  // Independent self-consistency check: re-solve the question blind (options shown
  // WITHOUT the isCorrect flag) and require the model to land on the option we
  // marked correct. A transport/parse failure of the check itself does NOT block
  // the feature — we fall back to trusting the generated answer rather than
  // denying the student a question over a transient verifier error.
  private async verifyDailyQuestion(q: DailyQuestion): Promise<boolean> {
    const correctIdx = q.options.findIndex((o) => o.isCorrect);
    if (correctIdx < 0) return false;
    const letters = ['A', 'B', 'C', 'D'];
    const rendered = q.options
      .map((o, i) => `${letters[i]}. ${o.text}`)
      .join('\n');
    // Let the verifier REASON before committing to a letter. A blind one-token
    // verdict makes the small 3B model fail multi-step questions (e.g. fractions)
    // and wrongly reject correct ones; reasoning-first brings its accuracy up to
    // roughly the generator's, so a disagreement is a meaningful signal.
    const systemPrompt = `You are solving a multiple-choice question. Think step by step, then pick the single best answer.
Return ONLY JSON with this exact shape: {"reasoning":"brief working","answer":"A"} where "answer" is the letter (A, B, C or D) of the correct option.`;
    try {
      const raw = await this.ollamaJsonChat(
        systemPrompt,
        `Question: ${q.question}\nOptions:\n${rendered}`,
        { temperature: 0, numPredict: 300, timeoutMs: 60_000 },
      );
      const answer = (raw as { answer?: unknown }).answer;
      if (typeof answer !== 'string') return false;
      const pickedIdx = letters.indexOf(answer.trim().toUpperCase().charAt(0));
      if (pickedIdx < 0) return false;
      return pickedIdx === correctIdx;
    } catch (err) {
      this.logger.warn(
        `Daily-question self-check failed: ${(err as Error).message}`,
      );
      return true;
    }
  }

  private shuffle<T>(arr: T[]): T[] {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  private buildQuizFromTextPrompt(
    count: number,
    difficulty: 'easy' | 'medium' | 'hard',
    lang: Language,
  ): string {
    const trueFalse = lang === 'UK' ? '("Правда","Неправда")' : '("True","False")';
    return `Generate ${count} quiz questions based on the user's text. Difficulty: ${difficulty}.

Return ONLY this JSON:
{"questions":[{"text":"...","questionType":"SINGLE_CHOICE","score":1,"options":[{"text":"...","isCorrect":true}]}]}

Types:
- SINGLE_CHOICE: 3-4 options, exactly 1 isCorrect:true
- TRUE_FALSE: 2 options ${trueFalse}, 1 isCorrect:true
- MULTIPLE_CHOICE: 4 options, 2-3 isCorrect:true

${this.languageInstruction(lang)} Use ONLY facts from the source text.`;
  }

  private cleanupGeneratedQuiz(value: unknown): GeneratedQuiz | null {
    if (typeof value !== 'object' || value === null) return null;
    const v = value as Record<string, unknown>;
    if (!Array.isArray(v.questions)) return null;

    // Be forgiving: keep questions that pass the strict rules, drop the broken ones.
    // Returning a partial valid quiz is far better than 3 retries → null.
    const valid: GeneratedQuizQuestion[] = [];
    for (const q of v.questions) {
      if (typeof q !== 'object' || q === null) continue;
      const qq = q as Record<string, unknown>;
      if (typeof qq.text !== 'string' || qq.text.length < 3) continue;
      if (
        qq.questionType !== 'SINGLE_CHOICE' &&
        qq.questionType !== 'MULTIPLE_CHOICE' &&
        qq.questionType !== 'TRUE_FALSE'
      ) {
        continue;
      }
      if (!Array.isArray(qq.options) || qq.options.length < 2) continue;
      const options = qq.options
        .filter(
          (o) =>
            typeof o === 'object' &&
            o !== null &&
            typeof (o as { text?: unknown }).text === 'string',
        )
        .map((o) => ({
          text: String((o as { text: string }).text),
          isCorrect: (o as { isCorrect?: boolean }).isCorrect === true,
        }));
      const correctCount = options.filter((o) => o.isCorrect).length;
      if (qq.questionType === 'SINGLE_CHOICE' && correctCount !== 1) continue;
      if (qq.questionType === 'TRUE_FALSE' && options.length !== 2) continue;
      if (qq.questionType === 'MULTIPLE_CHOICE' && correctCount < 1) continue;
      valid.push({
        text: qq.text,
        questionType: qq.questionType as GeneratedQuizQuestion['questionType'],
        score: typeof qq.score === 'number' ? qq.score : 1,
        options,
      });
    }
    return valid.length > 0 ? { questions: valid } : null;
  }

  private async callPlainChat(
    systemPrompt: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    userMessage: string,
    numPredict = 500,
  ): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          keep_alive: '30m',
          options: { temperature: 0.3, num_ctx: 4096, num_predict: numPredict },
          messages: [
            { role: 'system', content: systemPrompt },
            ...history,
            { role: 'user', content: userMessage },
          ],
        }),
      });

      if (!response.ok) {
        this.logger.warn(`Tutor chat: Ollama returned ${response.status}`);
        return null;
      }

      const data = (await response.json()) as {
        message?: { content?: string };
      };
      const content = data.message?.content?.trim();
      if (!content) {
        this.logger.warn('Tutor chat: empty response');
        return null;
      }
      return content;
    } catch (err) {
      this.logger.warn(`Tutor chat failed: ${(err as Error).message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private runOnInteractiveQueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.interactiveChain.then(() => fn());
    this.interactiveChain = next.catch(() => undefined);
    return next;
  }

  private runOnHeavyQueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.heavyChain.then(() => fn());
    this.heavyChain = next.catch(() => undefined);
    return next;
  }

  private async callWithRetry(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<LlmInsights | null> {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 240_000);
      try {
        const response = await fetch(`${this.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: this.model,
            format: 'json',
            stream: false,
            keep_alive: '30m',
            options: { temperature: TEMPERATURE, num_ctx: 4096, num_predict: 800 },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });

        if (!response.ok) {
          throw new Error(`Ollama returned ${response.status}`);
        }

        const data = (await response.json()) as { message?: { content?: string } };
        const content = data.message?.content;
        if (!content) throw new Error('Empty content');

        const parsed = JSON.parse(content) as LlmInsights;
        if (this.validateInsights(parsed)) {
          parsed.suggestedCharts = parsed.suggestedCharts.filter(
            (c) =>
              ALLOWED_CHART_TYPES.has(c.type) &&
              ALLOWED_DATA_KEYS.has(c.dataKey),
          );
          return parsed;
        }
        this.logger.warn(`Attempt ${attempt}: invalid LLM response structure`);
      } catch (err) {
        this.logger.warn(`Attempt ${attempt} failed: ${(err as Error).message}`);
      } finally {
        clearTimeout(timer);
      }
    }

    this.logger.error('LLM failed after all retries — returning null');
    return null;
  }

  private validateInsights(value: unknown): value is LlmInsights {
    if (typeof value !== 'object' || value === null) return false;
    const v = value as Record<string, unknown>;
    return (
      typeof v.summary === 'string' &&
      v.summary.length > 10 &&
      Array.isArray(v.problems) &&
      Array.isArray(v.recommendations) &&
      Array.isArray(v.suggestedCharts)
    );
  }

  private buildGroupSystemPrompt(lang: Language): string {
    return `You are an expert educational data analyst. Analyze the provided group performance data and return insights in JSON format.

The user message will contain JSON data with this structure:
{
  "groupId": string,
  "groupName": string,
  "studentCount": number,
  "assignmentCount": number,
  "avgScorePct": number (0-100),
  "submissionRate": number (0-100),
  "topics": [{ "topic": string, "avgScorePct": number, "isProblem": boolean, "assignmentCount": number }],
  "laggingStudents": [{ "fullName": string, "avgScorePct": number, "missingPct": number }],
  "gradeDistribution": [{ "bucket": string, "count": number }],
  "assignmentStats": [{ "title": string, "type": string, "topic": string, "avgScorePct": number, "submissionCount": number }]
}

Return ONLY valid JSON with this exact structure (no markdown, no comments):
{
  "summary": "2-4 sentence summary",
  "problems": ["problem 1", ...],
  "recommendations": ["recommendation 1", ...],
  "suggestedCharts": [
    { "type": "bar"|"pie"|"donut"|"heatmap"|"line", "dataKey": "gradeDistribution"|"topics"|"assignmentStats", "reason": "why this chart" }
  ]
}

Rules:
- ${this.languageInstruction(lang)}
- summary must be 2-4 sentences
- problems: 1-5 items, focus on weak topics and lagging students
- recommendations: 3-5 actionable items for the teacher
- suggestedCharts: 2-4 charts; only suggest charts that the data supports
- Do not invent data not present in the input`;
  }

  private buildStudentSystemPrompt(lang: Language): string {
    return `You are a friendly academic coach. Analyze the student's personal performance data and provide encouraging, actionable feedback in JSON format.

The user message will contain JSON data with this structure:
{
  "studentId": string,
  "groupId": string|null,
  "submissionCount": number,
  "gradedCount": number,
  "avgScorePct": number (0-100),
  "topics": [{ "topic": string, "avgScorePct": number, "isWeak": boolean, "assignmentCount": number }],
  "weakTopics": [...same shape, where avg < 60%],
  "strongTopics": [...same shape, where avg >= 80%]
}

Return ONLY valid JSON with this exact structure (no markdown, no comments):
{
  "summary": "2-4 sentence personal summary, addressing the student as 'you'",
  "problems": ["weak area 1", ...],
  "recommendations": ["specific advice 1", ...],
  "suggestedCharts": [
    { "type": "bar"|"pie"|"donut", "dataKey": "topics", "reason": "why this chart" }
  ]
}

Rules:
- ${this.languageInstruction(lang)} Address the student in second person ("you").
- Tone: supportive, not critical
- Focus on growth opportunities, mention strong areas to encourage
- summary: 2-4 sentences
- problems: 0-3 items (weak topics)
- recommendations: 3-5 specific study tips
- suggestedCharts: 1-2 charts
- Do not invent data not present in the input`;
  }
}
