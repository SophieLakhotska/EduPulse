import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DailyQuestion } from '../models/daily-question.model';

@Injectable({ providedIn: 'root' })
export class DailyQuestionService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  today(): Observable<DailyQuestion> {
    return this.http.get<DailyQuestion>(
      `${this.base}/users/me/daily-question`,
    );
  }

  answer(selectedOptionIdx: number): Observable<DailyQuestion> {
    return this.http.post<DailyQuestion>(
      `${this.base}/users/me/daily-question/answer`,
      { selectedOptionIdx },
    );
  }

  regenerate(): Observable<DailyQuestion> {
    return this.http.post<DailyQuestion>(
      `${this.base}/users/me/daily-question/regenerate`,
      {},
    );
  }

  history(): Observable<DailyQuestion[]> {
    return this.http.get<DailyQuestion[]>(
      `${this.base}/users/me/daily-question/history`,
    );
  }
}
