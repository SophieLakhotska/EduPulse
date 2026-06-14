import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { config } from 'dotenv';
import * as path from 'path';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { LlmService } from '../../src/llm/llm.service';
import { StorageService } from '../../src/storage/storage.service';

config({ path: path.resolve(__dirname, '..', '..', '.env.test') });

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  llm: jest.Mocked<LlmService>;
  storage: jest.Mocked<StorageService>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const llmMock: jest.Mocked<Partial<LlmService>> = {
    generateGroupReport: jest.fn().mockResolvedValue({
      summary: 'Test report',
      problems: ['Problem 1'],
      recommendations: ['Recommendation 1'],
      suggestedCharts: [
        { type: 'bar', dataKey: 'topics', reason: 'distribution by topics' },
      ],
    }),
    generateStudentReport: jest.fn().mockResolvedValue({
      summary: 'Personal report',
      problems: [],
      recommendations: ['Tips'],
      suggestedCharts: [],
    }),
    chatTutor: jest.fn().mockResolvedValue(
      'Great question! Try breaking the problem into smaller steps.',
    ),
    generateQuizFromText: jest.fn().mockResolvedValue({
      questions: [
        {
          text: 'Generated question 1?',
          questionType: 'SINGLE_CHOICE',
          score: 1,
          options: [
            { text: 'A', isCorrect: true },
            { text: 'B', isCorrect: false },
            { text: 'C', isCorrect: false },
          ],
        },
      ],
    }),
    personalizeNotification: jest.fn().mockResolvedValue(
      'Hi! We have something new for you 👋',
    ),
    generateDailyQuestion: jest.fn().mockResolvedValue({
      question: 'What is 2 + 2?',
      options: [
        { text: '3', isCorrect: false },
        { text: '4', isCorrect: true },
        { text: '5', isCorrect: false },
        { text: '22', isCorrect: false },
      ],
      explanation: 'Classic arithmetic.',
    }),
  };

  const storageMock: jest.Mocked<Partial<StorageService>> = {
    upload: jest.fn().mockResolvedValue('submissions/test-file.pdf'),
    getDownloadStream: jest.fn(),
    getStat: jest.fn().mockResolvedValue({ metaData: {} } as any),
    remove: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
  };

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(LlmService)
    .useValue(llmMock)
    .overrideProvider(StorageService)
    .useValue(storageMock)
    .overrideGuard(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  const prisma = app.get(PrismaService);

  return {
    app,
    prisma,
    llm: app.get(LlmService) as jest.Mocked<LlmService>,
    storage: app.get(StorageService) as jest.Mocked<StorageService>,
    close: async () => {
      await prisma.$disconnect();
      await app.close();
    },
  };
}

export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$transaction([
    prisma.notification.deleteMany(),
    prisma.metricsLog.deleteMany(),
    prisma.report.deleteMany(),
    prisma.tutorMessage.deleteMany(),
    prisma.dailyQuestion.deleteMany(),
    prisma.grade.deleteMany(),
    prisma.submissionAnswer.deleteMany(),
    prisma.submission.deleteMany(),
    prisma.quizOption.deleteMany(),
    prisma.quizQuestion.deleteMany(),
    prisma.assignment.deleteMany(),
    prisma.groupMember.deleteMany(),
    prisma.group.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}
