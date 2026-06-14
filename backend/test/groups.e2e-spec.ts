import { createTestApp, resetDb, TestApp } from './helpers/test-app';
import { api, authHeader, signTokenFor } from './helpers/http';
import {
  addMember,
  createGroup,
  createStudent,
  createTeacher,
} from './helpers/factories';

describe('Groups API (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  it('full group lifecycle: create, list, get, regenerate codes, archive', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const token = await signTokenFor(ctx.app, teacher);

    const create = await api(ctx.app)
      .post('/api/v1/groups')
      .set(authHeader(token))
      .send({ name: 'IP-31', description: 'Description' });
    expect(create.status).toBe(201);
    const groupId = create.body.id;

    const list = await api(ctx.app)
      .get('/api/v1/groups')
      .set(authHeader(token));
    expect(list.body).toHaveLength(1);

    const details = await api(ctx.app)
      .get(`/api/v1/groups/${groupId}`)
      .set(authHeader(token));
    expect(details.body.myRole).toBe('OWNER');
    expect(details.body.studentCode).toBeTruthy();

    const oldCode = details.body.studentCode;
    const regen = await api(ctx.app)
      .post(`/api/v1/groups/${groupId}/regenerate-codes`)
      .set(authHeader(token));
    expect(regen.body.studentCode).not.toBe(oldCode);

    const archive = await api(ctx.app)
      .delete(`/api/v1/groups/${groupId}`)
      .set(authHeader(token));
    expect(archive.status).toBe(200);

    const afterArchive = await api(ctx.app)
      .get('/api/v1/groups')
      .set(authHeader(token));
    expect(afterArchive.body).toHaveLength(0);
  });

  it('forbids student from creating group', async () => {
    const student = await createStudent(ctx.prisma);
    const token = await signTokenFor(ctx.app, student);
    const res = await api(ctx.app)
      .post('/api/v1/groups')
      .set(authHeader(token))
      .send({ name: 'Valid Group Name' });
    expect(res.status).toBe(403);
  });

  it('join + members listing + remove flow', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    const tToken = await signTokenFor(ctx.app, teacher);
    const sToken = await signTokenFor(ctx.app, student);

    const join = await api(ctx.app)
      .post('/api/v1/groups/join')
      .set(authHeader(sToken))
      .send({ code: group.studentCode });
    expect(join.status).toBe(201);

    const members = await api(ctx.app)
      .get(`/api/v1/groups/${group.id}/members`)
      .set(authHeader(tToken));
    expect(members.body).toHaveLength(2);

    const remove = await api(ctx.app)
      .delete(`/api/v1/groups/${group.id}/members/${student.id}`)
      .set(authHeader(tToken));
    expect(remove.status).toBe(200);

    const afterRemove = await api(ctx.app)
      .get(`/api/v1/groups/${group.id}/members`)
      .set(authHeader(tToken));
    expect(afterRemove.body).toHaveLength(1);
  });

  it('join rejects invalid code', async () => {
    const student = await createStudent(ctx.prisma);
    const token = await signTokenFor(ctx.app, student);
    const res = await api(ctx.app)
      .post('/api/v1/groups/join')
      .set(authHeader(token))
      .send({ code: 'NOPECODE' });
    expect(res.status).toBe(404);
  });

  it('leave removes membership', async () => {
    const owner = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, owner.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
    const token = await signTokenFor(ctx.app, student);

    const res = await api(ctx.app)
      .post(`/api/v1/groups/${group.id}/leave`)
      .set(authHeader(token));
    expect(res.status).toBe(201);

    const m = await ctx.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: group.id, userId: student.id } },
    });
    expect(m!.isActive).toBe(false);
  });

  it('owner cannot leave', async () => {
    const owner = await createTeacher(ctx.prisma);
    const group = await createGroup(ctx.prisma, owner.id);
    const token = await signTokenFor(ctx.app, owner);

    const res = await api(ctx.app)
      .post(`/api/v1/groups/${group.id}/leave`)
      .set(authHeader(token));
    expect(res.status).toBe(403);
  });

  it('non-member cannot view group', async () => {
    const owner = await createTeacher(ctx.prisma);
    const outsider = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, owner.id);
    const token = await signTokenFor(ctx.app, outsider);

    const res = await api(ctx.app)
      .get(`/api/v1/groups/${group.id}`)
      .set(authHeader(token));
    expect(res.status).toBe(403);
  });

  it('language: defaults to EN, accepts UK at creation, shows up in list/details', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const token = await signTokenFor(ctx.app, teacher);

    const defaulted = await api(ctx.app)
      .post('/api/v1/groups')
      .set(authHeader(token))
      .send({ name: 'Default Lang Group' });
    expect(defaulted.status).toBe(201);
    expect(defaulted.body.language).toBe('EN');

    const ukrainian = await api(ctx.app)
      .post('/api/v1/groups')
      .set(authHeader(token))
      .send({ name: 'Українська група', language: 'UK' });
    expect(ukrainian.status).toBe(201);

    const details = await api(ctx.app)
      .get(`/api/v1/groups/${ukrainian.body.id}`)
      .set(authHeader(token));
    expect(details.body.language).toBe('UK');

    const list = await api(ctx.app)
      .get('/api/v1/groups')
      .set(authHeader(token));
    const langs = list.body.map((g: { language: string }) => g.language).sort();
    expect(langs).toEqual(['EN', 'UK']);
  });

  it('language is immutable: PATCH with language is rejected with 400', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id, { language: 'EN' });
    const token = await signTokenFor(ctx.app, teacher);

    const direct = await api(ctx.app)
      .patch(`/api/v1/groups/${group.id}`)
      .set(authHeader(token))
      .send({ language: 'UK' });
    expect(direct.status).toBe(400);

    // Smuggling it alongside valid fields must fail too.
    const mixed = await api(ctx.app)
      .patch(`/api/v1/groups/${group.id}`)
      .set(authHeader(token))
      .send({ name: 'Renamed', language: 'UK' });
    expect(mixed.status).toBe(400);

    const unchanged = await ctx.prisma.group.findUniqueOrThrow({
      where: { id: group.id },
    });
    expect(unchanged.language).toBe('EN');
    expect(unchanged.name).toBe(group.name);
  });

  it('validation: invalid language value rejected at creation', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const token = await signTokenFor(ctx.app, teacher);
    const res = await api(ctx.app)
      .post('/api/v1/groups')
      .set(authHeader(token))
      .send({ name: 'Bad Lang Group', language: 'FR' });
    expect(res.status).toBe(400);
  });

  it('validation: short name rejected', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const token = await signTokenFor(ctx.app, teacher);
    const res = await api(ctx.app)
      .post('/api/v1/groups')
      .set(authHeader(token))
      .send({ name: 'X' });
    expect(res.status).toBe(400);
  });
});
