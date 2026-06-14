import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { interval, Observable, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface NotificationItem {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  aiText: string | null;
  isRead: boolean;
  createdAt: string;
}

const POLL_MS = 30000;

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/notifications`;

  readonly unreadCount = signal(0);

  startPolling() {
    this.refreshCount();
    interval(POLL_MS)
      .pipe(switchMap(() => this.fetchUnreadCount()))
      .subscribe();
  }

  refreshCount() {
    this.fetchUnreadCount().subscribe();
  }

  private fetchUnreadCount(): Observable<{ count: number }> {
    const sub$ = this.http.get<{ count: number }>(`${this.base}/unread-count`);
    sub$.subscribe({
      next: (r) => this.unreadCount.set(r.count),
      error: () => {},
    });
    return sub$;
  }

  list(): Observable<NotificationItem[]> {
    return this.http.get<NotificationItem[]>(this.base);
  }

  markAsRead(id: string): Observable<unknown> {
    return this.http.patch(`${this.base}/${id}/read`, {});
  }

  markAllRead(): Observable<unknown> {
    return this.http.patch(`${this.base}/mark-all-read`, {});
  }
}
