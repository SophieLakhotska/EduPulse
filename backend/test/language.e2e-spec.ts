import { createTestApp, resetDb, TestApp } from './helpers/test-app';
import { api, authHeader, signTokenFor } from './helpers/http';
import { createStudent } from './helpers/factories';

// Verifies the Accept-Language header reaches the LLM layer through
// @RequestLanguage(): controller -> service -> llm mock.
describe('Accept-Language handling (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.llm.generateDailyQuestion.mockClear();
  });

  it('daily question follows Accept-Language: uk', async () => {
    const student = await createStudent(ctx.prisma);
    const token = await signTokenFor(ctx.app, student);

    const res = await api(ctx.app)
      .get('/api/v1/users/me/daily-question')
      .set(authHeader(token))
      .set('Accept-Language', 'uk');
    expect(res.status).toBe(200);
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledWith(
      expect.any(String),
      'UK',
    );
  });

  it('browser-style header (uk-UA,uk;q=0.9) normalizes to UK', async () => {
    const student = await createStudent(ctx.prisma);
    const token = await signTokenFor(ctx.app, student);

    await api(ctx.app)
      .get('/api/v1/users/me/daily-question')
      .set(authHeader(token))
      .set('Accept-Language', 'uk-UA,uk;q=0.9,en;q=0.8');
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledWith(
      expect.any(String),
      'UK',
    );
  });

  it('missing or non-Ukrainian header falls back to EN', async () => {
    const student = await createStudent(ctx.prisma);
    const token = await signTokenFor(ctx.app, student);

    await api(ctx.app)
      .get('/api/v1/users/me/daily-question')
      .set(authHeader(token));
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledWith(
      expect.any(String),
      'EN',
    );

    ctx.llm.generateDailyQuestion.mockClear();
    await api(ctx.app)
      .post('/api/v1/users/me/daily-question/regenerate')
      .set(authHeader(token))
      .set('Accept-Language', 'de-DE');
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledWith(
      expect.any(String),
      'EN',
    );
  });
});
