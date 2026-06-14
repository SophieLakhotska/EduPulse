export interface QuizAnswer {
  questionId: string;
  selectedOptionIds: string[];
}

export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  contentText: string | null;
  filePath: string | null;
  isLate: boolean;
  submittedAt: string;
  student?: { id: string; fullName: string; email: string };
  grade?: Grade | null;
  answers?: QuizAnswer[];
}

export interface Grade {
  id: string;
  submissionId: string;
  score: number;
  feedback: string | null;
  gradedBy: string;
  grader?: { id: string; fullName: string };
  gradedAt: string;
  updatedAt: string;
}

export interface MyGradeEntry {
  id: string;
  assignment: {
    id: string;
    title: string;
    type: string;
    topic: string | null;
    maxScore: number;
    groupId: string;
    group: { id: string; name: string };
  };
  isLate: boolean;
  submittedAt: string;
  grade: Grade | null;
}
