import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  MyGradeEntry,
  QuizAnswer,
  Submission,
  Grade,
} from '../models/submission.model';

@Injectable({ providedIn: 'root' })
export class SubmissionsService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  submitText(assignmentId: string, contentText: string): Observable<Submission> {
    return this.http.post<Submission>(
      `${this.base}/assignments/${assignmentId}/submissions/text`,
      { contentText },
    );
  }

  submitFile(assignmentId: string, file: File): Observable<Submission> {
    const fd = new FormData();
    fd.append('file', file);
    return this.http.post<Submission>(
      `${this.base}/assignments/${assignmentId}/submissions/file`,
      fd,
    );
  }

  submitQuiz(
    assignmentId: string,
    answers: QuizAnswer[],
  ): Observable<Submission> {
    return this.http.post<Submission>(
      `${this.base}/assignments/${assignmentId}/submissions/quiz`,
      { answers },
    );
  }

  getMySubmission(assignmentId: string): Observable<Submission | null> {
    return this.http.get<Submission | null>(
      `${this.base}/assignments/${assignmentId}/submissions/my`,
    );
  }

  listForAssignment(assignmentId: string): Observable<Submission[]> {
    return this.http.get<Submission[]>(
      `${this.base}/assignments/${assignmentId}/submissions`,
    );
  }

  getById(submissionId: string): Observable<Submission> {
    return this.http.get<Submission>(`${this.base}/submissions/${submissionId}`);
  }

  grade(submissionId: string, score: number, feedback?: string): Observable<Grade> {
    return this.http.post<Grade>(
      `${this.base}/submissions/${submissionId}/grade`,
      { score, feedback },
    );
  }

  downloadFileUrl(submissionId: string): string {
    return `${this.base}/submissions/${submissionId}/file`;
  }

  listMyGrades(groupId?: string): Observable<MyGradeEntry[]> {
    const url = groupId
      ? `${this.base}/students/me/grades?groupId=${groupId}`
      : `${this.base}/students/me/grades`;
    return this.http.get<MyGradeEntry[]>(url);
  }
}
