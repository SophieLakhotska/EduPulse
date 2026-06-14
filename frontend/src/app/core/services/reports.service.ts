import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, filter, map, switchMap, take, timer } from 'rxjs';
import { environment } from '../../../environments/environment';
import { GroupReport, StudentReport } from '../models/report.model';

interface JobStartResponse {
  jobId: string;
}

type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

interface JobState<T> {
  jobId: string;
  status: JobStatus;
  result?: T;
  error?: string;
}

const POLL_INTERVAL_MS = 1500;

@Injectable({ providedIn: 'root' })
export class ReportsService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  generateGroupReport(groupId: string): Observable<GroupReport> {
    return this.http
      .post<JobStartResponse>(`${this.base}/groups/${groupId}/reports`, {})
      .pipe(switchMap(({ jobId }) => this.pollJob<GroupReport>(jobId)));
  }

  listGroupReports(groupId: string): Observable<GroupReport[]> {
    return this.http.get<GroupReport[]>(
      `${this.base}/groups/${groupId}/reports`,
    );
  }

  getById(id: string): Observable<GroupReport> {
    return this.http.get<GroupReport>(`${this.base}/reports/${id}`);
  }

  generateStudentReport(groupId?: string): Observable<StudentReport> {
    return this.http
      .post<JobStartResponse>(
        `${this.base}/students/me/reports`,
        groupId ? { groupId } : {},
      )
      .pipe(switchMap(({ jobId }) => this.pollJob<StudentReport>(jobId)));
  }

  private pollJob<T>(jobId: string): Observable<T> {
    return timer(0, POLL_INTERVAL_MS).pipe(
      switchMap(() =>
        this.http.get<JobState<T>>(`${this.base}/reports/jobs/${jobId}`),
      ),
      filter(
        (state) => state.status === 'completed' || state.status === 'failed',
      ),
      take(1),
      map((state) => {
        if (state.status === 'failed' || state.result === undefined) {
          throw new Error(state.error || 'Report generation failed');
        }
        return state.result;
      }),
    );
  }
}
