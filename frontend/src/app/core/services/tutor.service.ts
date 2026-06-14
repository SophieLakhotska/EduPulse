import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  SendMessageResponse,
  TutorMessage,
} from '../models/tutor.model';

@Injectable({ providedIn: 'root' })
export class TutorService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  list(assignmentId: string): Observable<TutorMessage[]> {
    return this.http.get<TutorMessage[]>(
      `${this.base}/tutor/assignments/${assignmentId}/messages`,
    );
  }

  send(assignmentId: string, content: string): Observable<SendMessageResponse> {
    return this.http.post<SendMessageResponse>(
      `${this.base}/tutor/assignments/${assignmentId}/messages`,
      { content },
    );
  }

  clear(assignmentId: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(
      `${this.base}/tutor/assignments/${assignmentId}/messages`,
    );
  }
}
