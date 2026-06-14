import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { BadgeModule } from 'primeng/badge';
import {
  NotificationItem,
  NotificationsService,
} from '../../../core/services/notifications.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../../core/i18n/locale-date.pipe';

@Component({
  selector: 'app-notifications-menu',
  standalone: true,
  imports: [
    CommonModule,
    ButtonModule,
    OverlayPanelModule,
    BadgeModule,
    TranslatePipe,
    LocaleDatePipe,
  ],
  template: `
    <p-button
      icon="pi pi-bell"
      [rounded]="true"
      [text]="true"
      [badge]="badgeText()"
      severity="secondary"
      (onClick)="op.toggle($event); load()"
    />

    <p-overlayPanel #op [style]="{ width: '360px' }">
      <div class="flex justify-content-between align-items-center mb-2">
        <strong>{{ 'notif.title' | t }}</strong>
        <button
          *ngIf="hasUnread()"
          class="text-primary text-sm border-none bg-transparent cursor-pointer"
          (click)="markAllRead()"
        >
          {{ 'notif.markAllRead' | t }}
        </button>
      </div>

      <div *ngIf="items().length === 0" class="text-center text-color-secondary p-3">
        {{ 'notif.empty' | t }}
      </div>

      <div
        *ngFor="let n of items()"
        class="p-2 cursor-pointer border-round mb-1"
        [class.surface-100]="!n.isRead"
        (click)="handleClick(n, op)"
      >
        <div class="flex align-items-start gap-2">
          <i [class]="iconFor(n.type)" class="mt-1"></i>
          <div class="flex-1">
            <div class="font-medium">{{ titleFor(n) }}</div>
            <div *ngIf="n.aiText" class="text-color text-sm" style="font-style: italic">
              <span style="margin-right: 4px" [title]="'notif.aiBadge' | t">🤖</span>{{ n.aiText }}
            </div>
            <div class="text-color-secondary text-sm">{{ subtitleFor(n) }}</div>
            <div class="text-color-secondary text-xs mt-1">{{ n.createdAt | localeDate: 'dateTime' }}</div>
          </div>
        </div>
      </div>
    </p-overlayPanel>
  `,
})
export class NotificationsMenuComponent {
  private readonly service = inject(NotificationsService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  readonly items = signal<NotificationItem[]>([]);
  readonly unreadCount = this.service.unreadCount;

  badgeText(): string {
    const c = this.unreadCount();
    return c > 0 ? String(c) : '';
  }

  hasUnread(): boolean {
    return this.items().some((n) => !n.isRead);
  }

  load() {
    this.service.list().subscribe((list) => this.items.set(list));
  }

  markAllRead() {
    this.service.markAllRead().subscribe(() => {
      this.service.refreshCount();
      this.load();
    });
  }

  handleClick(n: NotificationItem, op: any) {
    if (!n.isRead) {
      this.service.markAsRead(n.id).subscribe(() => this.service.refreshCount());
    }
    const url = this.urlFor(n);
    if (url) {
      this.router.navigate(url);
      op.hide();
    }
  }

  urlFor(n: NotificationItem): string[] | null {
    if (n.type === 'NEW_ASSIGNMENT' || n.type === 'GRADED') {
      return ['/assignments', n.payload['assignmentId'] as string];
    }
    if (n.type === 'NEW_SUBMISSION') {
      return ['/assignments', n.payload['assignmentId'] as string, 'review'];
    }
    return null;
  }

  iconFor(type: string): string {
    const map: Record<string, string> = {
      NEW_ASSIGNMENT: 'pi pi-file-edit text-blue-500',
      GRADED: 'pi pi-check-circle text-green-500',
      DEADLINE_SOON: 'pi pi-clock text-orange-500',
      NEW_SUBMISSION: 'pi pi-inbox text-purple-500',
    };
    return map[type] || 'pi pi-bell';
  }

  titleFor(n: NotificationItem): string {
    const known = ['NEW_ASSIGNMENT', 'GRADED', 'DEADLINE_SOON', 'NEW_SUBMISSION'];
    return known.includes(n.type)
      ? this.i18n.t(`notif.type.${n.type}`)
      : n.type;
  }

  subtitleFor(n: NotificationItem): string {
    const p = n.payload as Record<string, string | number>;
    if (n.type === 'GRADED') {
      return `${p['assignmentTitle']}: ${p['score']} / ${p['maxScore']}`;
    }
    if (n.type === 'NEW_ASSIGNMENT') return String(p['title'] || '');
    return '';
  }
}
