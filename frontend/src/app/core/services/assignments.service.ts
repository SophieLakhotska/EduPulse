import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AssignmentDetails,
  AssignmentSummary,
  CreateAssignmentPayload,
  QuizQuestion,
} from '../models/assignment.model';

@Injectable({ providedIn: 'root' })
export class AssignmentsService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  listByGroup(groupId: string): Observable<AssignmentSummary[]> {
    return this.http.get<AssignmentSummary[]>(
      `${this.base}/groups/${groupId}/assignments`,
    );
  }

  create(
    groupId: string,
    payload: CreateAssignmentPayload,
  ): Observable<AssignmentDetails> {
    return this.http.post<AssignmentDetails>(
      `${this.base}/groups/${groupId}/assignments`,
      payload,
    );
  }

  getById(id: string): Observable<AssignmentDetails> {
    return this.http.get<AssignmentDetails>(`${this.base}/assignments/${id}`);
  }

  update(
    id: string,
    payload: Partial<CreateAssignmentPayload>,
  ): Observable<AssignmentDetails> {
    return this.http.patch<AssignmentDetails>(
      `${this.base}/assignments/${id}`,
      payload,
    );
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/assignments/${id}`);
  }

  replaceQuestions(
    id: string,
    questions: QuizQuestion[],
  ): Observable<AssignmentDetails> {
    return this.http.put<AssignmentDetails>(
      `${this.base}/assignments/${id}/questions`,
      { questions },
    );
  }

  generateFromText(
    text: string,
    count: number,
    difficulty: 'easy' | 'medium' | 'hard',
    groupId?: string,
  ): Observable<QuizQuestion[]> {
    // groupId lets the backend generate the quiz in the group's language.
    return this.http.post<QuizQuestion[]>(
      `${this.base}/assignments/quiz-from-text`,
      { text, count, difficulty, groupId },
    );
  }
}
