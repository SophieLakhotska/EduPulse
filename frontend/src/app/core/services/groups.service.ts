import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  GroupDetails,
  GroupLanguage,
  GroupMember,
  GroupSummary,
} from '../models/group.model';

@Injectable({ providedIn: 'root' })
export class GroupsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/groups`;

  list(): Observable<GroupSummary[]> {
    return this.http.get<GroupSummary[]>(this.baseUrl);
  }

  getDetails(id: string): Observable<GroupDetails> {
    return this.http.get<GroupDetails>(`${this.baseUrl}/${id}`);
  }

  create(payload: {
    name: string;
    description?: string;
    language: GroupLanguage;
  }): Observable<GroupDetails> {
    return this.http.post<GroupDetails>(this.baseUrl, payload);
  }

  update(
    id: string,
    payload: { name?: string; description?: string },
  ): Observable<GroupDetails> {
    return this.http.patch<GroupDetails>(`${this.baseUrl}/${id}`, payload);
  }

  archive(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  joinByCode(code: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/join`, { code });
  }

  regenerateCodes(
    id: string,
  ): Observable<{ studentCode: string; teacherCode: string }> {
    return this.http.post<{ studentCode: string; teacherCode: string }>(
      `${this.baseUrl}/${id}/regenerate-codes`,
      {},
    );
  }

  listMembers(id: string): Observable<GroupMember[]> {
    return this.http.get<GroupMember[]>(`${this.baseUrl}/${id}/members`);
  }

  removeMember(groupId: string, userId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/${groupId}/members/${userId}`,
    );
  }

  leave(id: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${id}/leave`, {});
  }
}
