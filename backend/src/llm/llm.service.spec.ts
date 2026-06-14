import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { LlmService } from './llm.service';

describe('LlmService', () => {
  let service: LlmService;
  let fetchMock: jest.Mock;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        LlmService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (k: string) => 'http://test-ollama',
            get: (k: string, d?: any) => d ?? 'test-model',
          },
        },
      ],
    }).compile();

    service = moduleRef.get(LlmService);
    fetchMock = jest.fn();
    (global as any).fetch = fetchMock;
  });

  function mockOllamaJson(content: string) {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: { content } }),
    } as any);
  }

  const VALID_INSIGHTS = JSON.stringify({
    summary: 'A reasonable multi-sentence summary text.',
    problems: ['p1'],
    recommendations: ['r1'],
    suggestedCharts: [{ type: 'bar', dataKey: 'x', reason: 'r' }],
  });

  it('returns insights on first successful response', async () => {
    mockOllamaJson(VALID_INSIGHTS);
    const result = await service.generateGroupReport({ foo: 'bar' });
    expect(result).toMatchObject({
      summary: expect.any(String),
      problems: ['p1'],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry on invalid JSON (temperature=0 means deterministic output)', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ message: { content: 'not json' } }),
    } as any);

    const result = await service.generateGroupReport({});
    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry on HTTP error', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 } as any);
    const result = await service.generateGroupReport({});
    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects insights missing required fields', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ message: { content: JSON.stringify({ summary: 'x' }) } }),
    } as any);
    const result = await service.generateGroupReport({});
    expect(result).toBeNull();
  });

  it('rejects insights with too-short summary', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        message: {
          content: JSON.stringify({
            summary: 'x',
            problems: [],
            recommendations: [],
            suggestedCharts: [],
          }),
        },
      }),
    } as any);
    const result = await service.generateGroupReport({});
    expect(result).toBeNull();
  });

  it('serializes group requests (heavy queue)', async () => {
    let resolveFirst!: (v: any) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolveFirst = r;
        }),
    );
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: { content: VALID_INSIGHTS } }),
    } as any);

    const p1 = service.generateGroupReport({});
    const p2 = service.generateGroupReport({});

    // Second call should not happen yet — queue is blocked by first
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFirst({
      ok: true,
      json: async () => ({ message: { content: VALID_INSIGHTS } }),
    });
    await Promise.all([p1, p2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does NOT block tutor chat while a heavy report is in flight', async () => {
    let resolveReport!: (v: any) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolveReport = r;
        }),
    );
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: { content: 'Hi from tutor.' } }),
    } as any);

    const reportP = service.generateGroupReport({});
    const tutorP = service.chatTutor('sys', [], 'hello');

    // Tutor lives on a separate queue, so it must run even though report is stuck.
    const tutorResult = await tutorP;
    expect(tutorResult).toBe('Hi from tutor.');

    // Now unblock the report.
    resolveReport({
      ok: true,
      json: async () => ({ message: { content: VALID_INSIGHTS } }),
    });
    const reportResult = await reportP;
    expect(reportResult).not.toBeNull();
  });

  it('uses different prompts for group vs student reports', async () => {
    mockOllamaJson(VALID_INSIGHTS);
    await service.generateGroupReport({});
    const groupBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    const groupSystem = groupBody.messages[0].content;

    mockOllamaJson(VALID_INSIGHTS);
    await service.generateStudentReport({});
    const studentBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    const studentSystem = studentBody.messages[0].content;

    expect(groupSystem).not.toBe(studentSystem);
    expect(studentSystem).toMatch(/student|coach|you/i);
  });

  describe('generateDailyQuestion', () => {
    // Drives the two-call flow (generate, then blind self-check) deterministically.
    // The verifier figures out which letter to answer by matching `verifyPicks`
    // against the rendered option text, so tests don't depend on the shuffle order.
    // A `null` pick makes the verify call fail with HTTP 500.
    function mockDailyFlow(
      genContents: string[],
      verifyPicks: Array<string | null>,
    ) {
      let gen = 0;
      let ver = 0;
      fetchMock.mockImplementation((_url: string, init: any) => {
        const body = JSON.parse(init.body);
        const system = body.messages[0].content as string;
        if (system.includes('solving a multiple-choice')) {
          const pick = verifyPicks[Math.min(ver++, verifyPicks.length - 1)];
          if (pick === null) {
            return Promise.resolve({ ok: false, status: 500 } as any);
          }
          const userMsg = body.messages[1].content as string;
          let letter = 'Z';
          for (const line of userMsg.split('\n')) {
            const m = line.match(/^([A-D])\.\s+(.*)$/);
            if (m && m[2].trim() === pick) {
              letter = m[1];
              break;
            }
          }
          return Promise.resolve({
            ok: true,
            json: async () => ({
              message: { content: JSON.stringify({ answer: letter }) },
            }),
          } as any);
        }
        const content = genContents[Math.min(gen++, genContents.length - 1)];
        return Promise.resolve({
          ok: true,
          json: async () => ({ message: { content } }),
        } as any);
      });
    }

    const ANSWER_FIRST = JSON.stringify({
      question: 'What is the capital of France?',
      correctAnswer: 'Paris',
      distractors: ['London', 'Berlin', 'Madrid'],
      explanation: 'Paris is the capital of France.',
    });

    it('assembles 4 options from answer-first output and accepts when the self-check agrees', async () => {
      mockDailyFlow([ANSWER_FIRST], ['Paris']);
      const q = await service.generateDailyQuestion('Geography');
      expect(q).not.toBeNull();
      expect(q!.options).toHaveLength(4);
      const correct = q!.options.filter((o) => o.isCorrect);
      expect(correct).toHaveLength(1);
      expect(correct[0].text).toBe('Paris');
      expect(q!.options.map((o) => o.text).sort()).toEqual([
        'Berlin',
        'London',
        'Madrid',
        'Paris',
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2); // one generate + one verify
    });

    it('never gives the model a fixed isCorrect example (kills positional anchoring)', async () => {
      mockDailyFlow([ANSWER_FIRST], ['Paris']);
      await service.generateDailyQuestion('Geography');
      const genSystem = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0]
        .content as string;
      // The old prompt hardcoded {"isCorrect": true} on option B; that fixed
      // example is what anchored the model. The new prompt must not contain it.
      expect(genSystem).not.toMatch(/"isCorrect"\s*:\s*(true|false)/);
      expect(genSystem).toMatch(/correctAnswer/);
      expect(genSystem).toMatch(/distractors/);
    });

    it('regenerates when the self-check disagrees, then accepts a consistent one', async () => {
      const WRONG = JSON.stringify({
        question: 'What is 2 + 2?',
        correctAnswer: '5', // wrong on purpose
        distractors: ['3', '4', '22'],
        explanation: 'mislabeled',
      });
      // attempt 1: verifier solves it as '4' != marked '5' -> disagree -> regenerate
      // attempt 2: good question, verifier agrees on 'Paris'
      mockDailyFlow([WRONG, ANSWER_FIRST], ['4', 'Paris']);
      const q = await service.generateDailyQuestion('Math');
      expect(q).not.toBeNull();
      expect(q!.options.find((o) => o.isCorrect)!.text).toBe('Paris');
      expect(fetchMock).toHaveBeenCalledTimes(4); // gen1, verify1, gen2, verify2
    });

    it('serves the consistent question (unverified) when the self-check never agrees', async () => {
      // The local 3B verifier is imperfect, so a disagreement must not deny the
      // student a question — the answer-first question is internally consistent.
      mockDailyFlow([ANSWER_FIRST], ['London']); // verifier always picks a distractor
      const q = await service.generateDailyQuestion('Geography');
      expect(q).not.toBeNull();
      expect(q!.options.find((o) => o.isCorrect)!.text).toBe('Paris');
      expect(fetchMock).toHaveBeenCalledTimes(4); // 2 attempts x (gen + verify)
    });

    it('returns null only when no valid question is ever generated', async () => {
      const BAD = JSON.stringify({
        question: 'What is the capital of France?',
        correctAnswer: 'Paris',
        distractors: ['London'], // fewer than 3 -> invalid shape, never verified
        explanation: 'x',
      });
      mockDailyFlow([BAD], ['Paris']);
      const q = await service.generateDailyQuestion('Geography');
      expect(q).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(2); // 2 attempts, generation only
    });

    it('still accepts the legacy {options:[{isCorrect}]} shape', async () => {
      const LEGACY = JSON.stringify({
        question: 'What is 2 + 2?',
        options: [
          { text: '3', isCorrect: false },
          { text: '4', isCorrect: true },
          { text: '5', isCorrect: false },
          { text: '22', isCorrect: false },
        ],
        explanation: 'Arithmetic.',
      });
      mockDailyFlow([LEGACY], ['4']);
      const q = await service.generateDailyQuestion('Math');
      expect(q).not.toBeNull();
      expect(q!.options.find((o) => o.isCorrect)!.text).toBe('4');
    });

    it('accepts the question when the self-check call itself errors (availability over strictness)', async () => {
      mockDailyFlow([ANSWER_FIRST], [null]); // verify -> HTTP 500
      const q = await service.generateDailyQuestion('Geography');
      expect(q).not.toBeNull();
      expect(q!.options.find((o) => o.isCorrect)!.text).toBe('Paris');
    });

    it('UK: generation prompt instructs Ukrainian, blind verifier prompt stays English', async () => {
      mockDailyFlow([ANSWER_FIRST], ['Paris']);
      await service.generateDailyQuestion('Geography', 'UK');
      const genSys = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0]
        .content as string;
      const verSys = JSON.parse(fetchMock.mock.calls[1][1].body).messages[0]
        .content as string;
      expect(genSys).toContain('українською');
      expect(verSys).toContain('solving a multiple-choice');
      expect(verSys).not.toContain('українською');
    });
  });

  describe('language threading in prompts', () => {
    function systemPromptOfCall(idx: number): string {
      return JSON.parse(fetchMock.mock.calls[idx][1].body).messages[0]
        .content as string;
    }

    it('group report: UK adds the Ukrainian instruction, default stays English', async () => {
      mockOllamaJson(VALID_INSIGHTS);
      await service.generateGroupReport({}, 'UK');
      expect(systemPromptOfCall(0)).toContain('українською');
      expect(systemPromptOfCall(0)).not.toContain(
        'Write all human-readable text in English.',
      );

      mockOllamaJson(VALID_INSIGHTS);
      await service.generateGroupReport({});
      expect(systemPromptOfCall(1)).toContain(
        'Write all human-readable text in English.',
      );
    });

    it('student report honours the language argument', async () => {
      mockOllamaJson(VALID_INSIGHTS);
      await service.generateStudentReport({}, 'UK');
      expect(systemPromptOfCall(0)).toContain('українською');
    });

    it('quiz-from-text: UK instruction + Ukrainian True/False labels', async () => {
      const VALID_QUIZ = JSON.stringify({
        questions: [
          {
            text: 'Скільки буде 2+2?',
            questionType: 'SINGLE_CHOICE',
            score: 1,
            options: [
              { text: '4', isCorrect: true },
              { text: '5', isCorrect: false },
            ],
          },
        ],
      });
      mockOllamaJson(VALID_QUIZ);
      await service.generateQuizFromText('a'.repeat(60), 1, 'easy', 'UK');
      const sys = systemPromptOfCall(0);
      expect(sys).toContain('українською');
      expect(sys).toContain('Правда');

      mockOllamaJson(VALID_QUIZ);
      await service.generateQuizFromText('a'.repeat(60), 1, 'easy');
      expect(systemPromptOfCall(1)).toContain('"True","False"');
    });

    it('notification personalization: UK -> Respond in Ukrainian', async () => {
      mockOllamaJson('Привіт, Андрію!');
      await service.personalizeNotification('template', 'Андрій К.', 'UK');
      expect(systemPromptOfCall(0)).toContain('Respond in Ukrainian');

      mockOllamaJson('Hi, Andrii!');
      await service.personalizeNotification('template', 'Andrii K.');
      expect(systemPromptOfCall(1)).toContain('Respond in English.');
    });
  });
});
