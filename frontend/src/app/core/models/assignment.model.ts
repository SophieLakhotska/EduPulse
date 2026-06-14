export type AssignmentType = 'TEXT' | 'FILE' | 'QUIZ';
export type QuestionType = 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';

export interface QuizOption {
  id?: string;
  text: string;
  isCorrect: boolean;
  orderIdx: number;
}

export interface QuizOptionPublic {
  id?: string;
  text: string;
  orderIdx: number;
}

export interface QuizQuestion {
  id?: string;
  text: string;
  questionType: QuestionType;
  orderIdx: number;
  score: number;
  options: QuizOption[];
}

export interface AssignmentSummary {
  id: string;
  groupId: string;
  type: AssignmentType;
  title: string;
  description: string | null;
  topic: string | null;
  maxScore: number;
  dueDate: string | null;
  createdBy: string;
  creator: { id: string; fullName: string };
  createdAt: string;
  _count: { submissions: number; questions: number };
}

export interface AssignmentDetails extends AssignmentSummary {
  questions: Array<QuizQuestion | (Omit<QuizQuestion, 'options'> & { options: QuizOptionPublic[] })>;
}

export interface CreateAssignmentPayload {
  type: AssignmentType;
  title: string;
  description?: string;
  topic?: string;
  maxScore: number;
  dueDate?: string;
  questions?: QuizQuestion[];
}
