export type TutorRole = 'USER' | 'ASSISTANT';

export interface TutorMessage {
  id: string;
  studentId: string;
  assignmentId: string;
  role: TutorRole;
  content: string;
  createdAt: string;
}

export interface SendMessageResponse {
  userMsg: TutorMessage;
  assistantMsg: TutorMessage;
  fallback: boolean;
}
