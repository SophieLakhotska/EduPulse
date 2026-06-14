export interface DailyQuestionOption {
  text: string;
  isCorrect?: boolean;
  idx: number;
}

export interface DailyQuestion {
  id: string;
  dateKey: string;
  topic: string;
  question: string;
  options: DailyQuestionOption[];
  explanation: string | null;
  selectedOptionIdx: number | null;
  isCorrect: boolean | null;
  answeredAt: string | null;
  createdAt: string;
}
