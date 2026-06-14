// LLM benchmark harness for EduPulse.
// Runs each (model x scenario) against the local Ollama instance using the exact
// same prompts/options as backend/src/llm/llm.service.ts, then writes a JSON
// report that we score by hand into docs/llm-comparison.md.

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const OLLAMA = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';

const MODELS = [
  'qwen2.5:1.5b',
  'gemma2:2b',
  'llama3.2:3b',
  'qwen2.5:3b',
  'phi3.5:3.8b',
  'qwen2.5:7b',
];

// ---------- Real prompts copied 1:1 from backend/src/llm/llm.service.ts ----------

const GROUP_SYSTEM = `You are an expert educational data analyst. Analyze the provided group performance data and return insights in JSON format.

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
  "summary": "2-4 sentence summary in English",
  "problems": ["problem 1 in English", ...],
  "recommendations": ["recommendation 1 in English", ...],
  "suggestedCharts": [
    { "type": "bar"|"pie"|"donut"|"heatmap"|"line", "dataKey": "gradeDistribution"|"topics"|"assignmentStats", "reason": "why this chart in English" }
  ]
}

Rules:
- Write all text fields in English
- summary must be 2-4 sentences
- problems: 1-5 items, focus on weak topics and lagging students
- recommendations: 3-5 actionable items for the teacher
- suggestedCharts: 2-4 charts; only suggest charts that the data supports
- Do not invent data not present in the input`;

const GROUP_INPUT = {
  groupId: 'g1',
  groupName: 'IP-21',
  studentCount: 24,
  assignmentCount: 12,
  avgScorePct: 68,
  submissionRate: 82,
  topics: [
    { topic: 'Recursion', avgScorePct: 48, isProblem: true, assignmentCount: 3 },
    { topic: 'Dynamic programming', avgScorePct: 54, isProblem: true, assignmentCount: 2 },
    { topic: 'Arrays', avgScorePct: 82, isProblem: false, assignmentCount: 3 },
    { topic: 'Sorting', avgScorePct: 75, isProblem: false, assignmentCount: 4 },
  ],
  laggingStudents: [
    { fullName: 'Oleh Kravets', avgScorePct: 42, missingPct: 50 },
    { fullName: 'Anna Shevchuk', avgScorePct: 51, missingPct: 33 },
    { fullName: 'Dmytro Melnyk', avgScorePct: 48, missingPct: 41 },
  ],
  gradeDistribution: [
    { bucket: '0-59', count: 6 },
    { bucket: '60-74', count: 9 },
    { bucket: '75-89', count: 7 },
    { bucket: '90-100', count: 2 },
  ],
  assignmentStats: [
    { title: 'Lab 1 — Sorting', type: 'TEXT', topic: 'Sorting', avgScorePct: 78, submissionCount: 22 },
    { title: 'Quiz: Recursion', type: 'QUIZ', topic: 'Recursion', avgScorePct: 45, submissionCount: 20 },
    { title: 'Lab 4 — DP', type: 'FILE', topic: 'Dynamic programming', avgScorePct: 54, submissionCount: 18 },
  ],
};

const DAILY_SYSTEM = `Generate ONE short multiple-choice quiz question for a student to practice the given topic.

Return ONLY valid JSON (no markdown, no preamble) with this exact structure:
{
  "question": "the question in English, 1-2 sentences",
  "options": [
    {"text": "option A", "isCorrect": false},
    {"text": "option B", "isCorrect": true},
    {"text": "option C", "isCorrect": false},
    {"text": "option D", "isCorrect": false}
  ],
  "explanation": "1-2 sentence explanation in English of why the correct answer is right"
}

Rules:
- Exactly 4 options, exactly 1 marked isCorrect: true
- Concrete, answerable question (no "what is the meaning of X" vagueness)
- Difficulty: easy-to-medium, takes ~30 seconds
- All text in English`;

const NOTIF_SYSTEM = `You rewrite a dry LMS notification in a friendly, motivating voice (1-2 sentences max).
Address the student by their FIRST name once. Stay short, warm, no emojis at the start.
Return ONLY the rewritten message text, no quotes, no JSON, no preamble.
Respond in English.`;

const SCENARIOS = [
  {
    name: 'group-report',
    endpoint: '/api/chat',
    payload: (model) => ({
      model,
      format: 'json',
      stream: false,
      keep_alive: '30m',
      options: { temperature: 0, num_ctx: 4096, num_predict: 800 },
      messages: [
        { role: 'system', content: GROUP_SYSTEM },
        { role: 'user', content: JSON.stringify(GROUP_INPUT) },
      ],
    }),
    expectJson: true,
    requiredFields: ['summary', 'problems', 'recommendations', 'suggestedCharts'],
  },
  {
    name: 'daily-question',
    endpoint: '/api/chat',
    payload: (model) => ({
      model,
      format: 'json',
      stream: false,
      keep_alive: '30m',
      options: { temperature: 0.5, num_ctx: 4096, num_predict: 600 },
      messages: [
        { role: 'system', content: DAILY_SYSTEM },
        { role: 'user', content: 'Topic: Recursion' },
      ],
    }),
    expectJson: true,
    requiredFields: ['question', 'options', 'explanation'],
  },
  {
    name: 'notification',
    endpoint: '/api/chat',
    payload: (model) => ({
      model,
      stream: false,
      keep_alive: '30m',
      options: { temperature: 0.3, num_ctx: 4096, num_predict: 120 },
      messages: [
        { role: 'system', content: NOTIF_SYSTEM },
        { role: 'user', content: 'Student first name: Oleh\nOriginal: Reminder: the deadline for Lab #4 is tomorrow at 23:59. Please don\'t forget to submit your file.' },
      ],
    }),
    expectJson: false,
  },
];

// ---------- Helpers ----------

async function callOllama(endpoint, payload) {
  const t0 = performance.now();
  const res = await fetch(`${OLLAMA}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const elapsedMs = performance.now() - t0;
  const status = res.status;
  let body;
  try {
    body = await res.json();
  } catch {
    body = { error: 'non-json response' };
  }
  return { status, elapsedMs, body };
}

function extractContent(body) {
  // /api/chat → { message: { content } }, /api/generate → { response }
  return body?.message?.content ?? body?.response ?? null;
}

function tryParseJson(text) {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function detectNonEnglish(text) {
  if (typeof text !== 'string') return { hasCyrillic: false };
  // Any Cyrillic character in a response that should be English is a red flag.
  const cyrillicChars = (text.match(/[Ѐ-ӿ]/g) || []).length;
  return { hasCyrillic: cyrillicChars > 0, cyrillicCount: cyrillicChars };
}

// ---------- Main ----------

async function main() {
  const results = [];
  for (const model of MODELS) {
    console.log(`\n=== ${model} ===`);
    // Warmup: load model into RAM with the same num_ctx the scenarios use
    process.stdout.write('  warmup... ');
    const warm = await callOllama('/api/generate', {
      model, prompt: 'hi', stream: false, keep_alive: '30m',
      options: { num_ctx: 4096, num_predict: 1 },
    });
    console.log(`${(warm.elapsedMs / 1000).toFixed(1)}s (status ${warm.status})`);
    if (warm.status !== 200) {
      console.log(`  SKIP — warmup failed`);
      results.push({ model, error: 'warmup failed', warmupBody: warm.body });
      continue;
    }

    for (const sc of SCENARIOS) {
      process.stdout.write(`  ${sc.name}... `);
      const { status, elapsedMs, body } = await callOllama(sc.endpoint, sc.payload(model));
      const content = extractContent(body);
      const parsed = sc.expectJson ? tryParseJson(content) : null;
      const langCheck = detectNonEnglish(typeof content === 'string' ? content : '');
      const tokensPerSec = body?.eval_count && body?.eval_duration
        ? (body.eval_count / (body.eval_duration / 1e9)).toFixed(1)
        : null;
      const fieldsOk = sc.expectJson && parsed
        ? sc.requiredFields.every((f) => f in parsed)
        : null;
      console.log(
        `${(elapsedMs / 1000).toFixed(1)}s | ${tokensPerSec ?? '?'} tok/s | ` +
        `${sc.expectJson ? (parsed ? (fieldsOk ? 'json OK' : 'json missing fields') : 'json FAIL') : 'text'}` +
        `${langCheck.hasCyrillic ? ` | CYRILLIC(${langCheck.cyrillicCount})` : ''}`
      );
      results.push({
        model,
        scenario: sc.name,
        status,
        elapsedMs: Math.round(elapsedMs),
        tokensPerSec: tokensPerSec ? Number(tokensPerSec) : null,
        evalCount: body?.eval_count ?? null,
        promptEvalCount: body?.prompt_eval_count ?? null,
        loadDurationMs: body?.load_duration ? Math.round(body.load_duration / 1e6) : null,
        jsonValid: sc.expectJson ? Boolean(parsed) : null,
        fieldsOk,
        langHasCyrillic: langCheck.hasCyrillic,
        langCyrillicCount: langCheck.cyrillicCount,
        rawContent: content,
        parsed,
      });
    }
  }

  const outPath = 'scripts/bench-llm-results.json';
  writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(`\nWrote ${outPath} (${results.length} entries)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
