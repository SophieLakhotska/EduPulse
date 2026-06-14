import {
  AssignmentType,
  GlobalRole,
  GroupRole,
  PrismaClient,
  QuestionType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

const TOPICS = [
  'Algebra',
  'Geometry',
  'Trigonometry',
  'Calculus',
  'Discrete Math',
];

function code() {
  return randomBytes(4).toString('hex').toUpperCase();
}

function pickWeighted<T>(items: Array<{ value: T; weight: number }>): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it.value;
  }
  return items[items.length - 1].value;
}

async function main() {
  console.log('Cleaning existing data...');
  await prisma.dailyQuestion.deleteMany();
  await prisma.tutorMessage.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.metricsLog.deleteMany();
  await prisma.report.deleteMany();
  await prisma.grade.deleteMany();
  await prisma.submissionAnswer.deleteMany();
  await prisma.submission.deleteMany();
  await prisma.quizOption.deleteMany();
  await prisma.quizQuestion.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.groupMember.deleteMany();
  await prisma.group.deleteMany();
  await prisma.user.deleteMany();

  console.log('Creating users...');
  const passwordHash = await bcrypt.hash('password123', 10);

  const teachers = await Promise.all(
    [
      { fullName: 'Olena Ivanchuk', email: 'olena@edu.com' },
      { fullName: 'Mykhailo Petrenko', email: 'mykhailo@edu.com' },
    ].map((t) =>
      prisma.user.create({
        data: {
          email: t.email,
          fullName: t.fullName,
          passwordHash,
          globalRole: GlobalRole.TEACHER,
        },
      }),
    ),
  );

  const studentNames = [
    'Andrii Bondar',
    'Sofiia Kovalenko',
    'Dmytro Shevchenko',
    'Anna Melnyk',
    'Oleksii Kravchenko',
    'Mariia Lysenko',
    'Nazar Honchar',
    'Yuliia Tkachenko',
    'Bohdan Humeniuk',
    'Kateryna Polishchuk',
    'Yaroslav Kucher',
    'Viktoriia Biletska',
    'Serhii Romaniuk',
    'Olha Lytvyn',
    'Taras Havryliuk',
  ];
  const students = await Promise.all(
    studentNames.map((name, i) =>
      prisma.user.create({
        data: {
          email: `student${i + 1}@edu.com`,
          fullName: name,
          passwordHash,
          globalRole: GlobalRole.STUDENT,
        },
      }),
    ),
  );

  console.log('Creating groups...');
  // One Ukrainian-language group to demo group-language-driven AI content.
  const groupConfigs = [
    { name: 'IP-31 Math', studentSlice: [0, 8], language: 'EN' as const },
    { name: 'IP-32 Algorithms', studentSlice: [5, 13], language: 'UK' as const },
    { name: 'FB-31 Analysis', studentSlice: [8, 15], language: 'EN' as const },
  ];

  for (let gi = 0; gi < groupConfigs.length; gi++) {
    const cfg = groupConfigs[gi];
    const owner = teachers[gi % teachers.length];
    const group = await prisma.group.create({
      data: {
        name: cfg.name,
        description: `Study group ${cfg.name}`,
        language: cfg.language,
        ownerId: owner.id,
        studentCode: code(),
        teacherCode: code(),
        members: {
          create: [
            {
              userId: owner.id,
              roleInGroup: GroupRole.OWNER,
              isActive: true,
            },
            ...students
              .slice(cfg.studentSlice[0], cfg.studentSlice[1])
              .map((s) => ({
                userId: s.id,
                roleInGroup: GroupRole.STUDENT,
                isActive: true,
              })),
          ],
        },
      },
      include: { members: true },
    });

    const groupStudents = group.members
      .filter((m) => m.roleInGroup === 'STUDENT')
      .map((m) => m.userId);

    console.log(`  Group ${group.name}: ${groupStudents.length} students`);

    const now = new Date();
    for (let ai = 0; ai < 8; ai++) {
      const topic = TOPICS[ai % TOPICS.length];
      const type = pickWeighted<AssignmentType>([
        { value: AssignmentType.TEXT, weight: 3 },
        { value: AssignmentType.FILE, weight: 1 },
        { value: AssignmentType.QUIZ, weight: 2 },
      ]);
      const maxScore = type === AssignmentType.QUIZ ? 10 : 100;
      const past = ai < 6;
      const dueDate = past
        ? new Date(now.getTime() - (6 - ai) * 7 * 24 * 60 * 60 * 1000)
        : new Date(now.getTime() + (ai - 5) * 3 * 24 * 60 * 60 * 1000);

      const isProblemTopic = topic === 'Trigonometry' || topic === 'Calculus';

      const assignment = await prisma.assignment.create({
        data: {
          groupId: group.id,
          type,
          title: `${topic}: assignment ${ai + 1}`,
          description: `Assignment on the topic "${topic}"`,
          topic,
          maxScore,
          dueDate,
          createdBy: owner.id,
          ...(type === AssignmentType.QUIZ
            ? {
                questions: {
                  create: [0, 1, 2].map((qi) => ({
                    text: `Question ${qi + 1} on topic ${topic}`,
                    questionType: QuestionType.SINGLE_CHOICE,
                    orderIdx: qi,
                    score: maxScore / 3,
                    options: {
                      create: [
                        { text: 'Option A', isCorrect: true, orderIdx: 0 },
                        { text: 'Option B', isCorrect: false, orderIdx: 1 },
                        { text: 'Option C', isCorrect: false, orderIdx: 2 },
                      ],
                    },
                  })),
                },
              }
            : {}),
        },
      });

      if (!past) continue;

      for (const studentId of groupStudents) {
        const submitProb = isProblemTopic ? 0.55 : 0.85;
        if (Math.random() > submitProb) continue;

        const isLate = Math.random() < 0.15;
        const submission = await prisma.submission.create({
          data: {
            assignmentId: assignment.id,
            studentId,
            contentText:
              type === AssignmentType.TEXT
                ? `Student's solution to the assignment`
                : null,
            filePath:
              type === AssignmentType.FILE
                ? `submissions/seed-${assignment.id}-${studentId}.pdf`
                : null,
            isLate,
          },
        });

        const baseRatio = isProblemTopic ? 0.5 : 0.75;
        const ratio = Math.max(
          0.2,
          Math.min(1, baseRatio + (Math.random() - 0.5) * 0.4),
        );
        const score = Math.round(maxScore * ratio * 100) / 100;

        await prisma.grade.create({
          data: {
            submissionId: submission.id,
            score,
            feedback: 'Well done',
            gradedBy: owner.id,
          },
        });
      }
    }
  }

  console.log('Seed complete.');
  console.log('');
  console.log('Test users (password: password123):');
  console.log('  Teachers:');
  teachers.forEach((t) => console.log(`    ${t.email} — ${t.fullName}`));
  console.log('  Students:');
  students.slice(0, 3).forEach((s) => console.log(`    ${s.email} — ${s.fullName}`));
  console.log(`    ... and ${students.length - 3} more`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
