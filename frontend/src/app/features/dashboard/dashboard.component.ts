import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { TableModule } from 'primeng/table';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  StatusBadgeComponent,
  LoadingSpinnerComponent,
} from '../../shared';
import { DailyQuestionCardComponent } from './daily-question-card/daily-question-card.component';

interface StudentDashboard {
  type: 'STUDENT';
  groupCount: number;
  upcoming: Array<{
    id: string;
    title: string;
    dueDate: string;
    groupName: string;
    groupId: string;
  }>;
  recentGrades: Array<{
    id: string;
    score: number;
    maxScore: number;
    assignmentId: string;
    assignmentTitle: string;
    groupName: string;
    gradedAt: string;
  }>;
}

interface TeacherDashboard {
  type: 'TEACHER';
  groups: Array<{ id: string; name: string; role: string }>;
  pendingReviews: Array<{
    assignmentId: string;
    title: string;
    groupName: string;
    groupId: string;
    count: number;
  }>;
}

type Dashboard = StudentDashboard | TeacherDashboard;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    TableModule,
    PageHeaderComponent,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    DailyQuestionCardComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  template: `
    <app-page-header [title]="greeting()" [subtitle]="roleSubtitle()" />

    <app-loading-spinner *ngIf="loading()" />

    <ng-container *ngIf="dashboard() as d">
      <ng-container *ngIf="d.type === 'STUDENT'">
        <app-daily-question-card class="block mb-4" />

        <div class="hero-grid">
          <a routerLink="/groups" class="hero-card">
            <div class="hero-card-top">
              <span class="hero-card-label">{{ 'dash.myGroups' | t }}</span>
              <i class="pi pi-users hero-card-icon"></i>
            </div>
            <div class="hero-card-value">{{ d.groupCount }}</div>
            <div class="hero-card-meta">{{ 'dash.active' | t }}</div>
          </a>

          <a routerLink="/grades" class="hero-card">
            <div class="hero-card-top">
              <span class="hero-card-label">{{ 'dash.latestScore' | t }}</span>
              <i class="pi pi-star-fill hero-card-icon"></i>
            </div>
            <div class="hero-card-value">
              {{ d.recentGrades.length ? d.recentGrades[0].score : '—' }}
              <span class="hero-card-suffix" *ngIf="d.recentGrades.length">
                / {{ d.recentGrades[0].maxScore }}
              </span>
            </div>
            <div class="hero-card-meta">
              {{ d.recentGrades.length ? d.recentGrades[0].assignmentTitle : ('dash.noGradesYet' | t) }}
            </div>
          </a>

          <a routerLink="/my-report" class="hero-card hero-card-ai">
            <div class="hero-card-top">
              <span class="hero-card-label">{{ 'nav.aiReport' | t }}</span>
              <i class="pi pi-sparkles hero-card-icon"></i>
            </div>
            <div class="hero-card-value-text">{{ 'dash.personal' | t }}</div>
            <div class="hero-card-meta">{{ 'dash.personalMeta' | t }}</div>
          </a>
        </div>

        <section *ngIf="d.upcoming.length > 0" class="section">
          <div class="section-head">
            <h2 class="section-title">
              <i class="pi pi-clock"></i>
              {{ 'dash.upcoming' | t }}
            </h2>
            <span class="section-count">{{ d.upcoming.length }}</span>
          </div>
          <div class="surface">
            <p-table [value]="d.upcoming" styleClass="p-datatable-sm">
              <ng-template pTemplate="header">
                <tr>
                  <th>{{ 'dash.assignment' | t }}</th>
                  <th>{{ 'dash.group' | t }}</th>
                  <th>{{ 'dash.deadline' | t }}</th>
                  <th></th>
                </tr>
              </ng-template>
              <ng-template pTemplate="body" let-a>
                <tr>
                  <td>{{ a.title }}</td>
                  <td class="text-secondary">{{ a.groupName }}</td>
                  <td class="mono text-secondary">{{ a.dueDate | localeDate }}</td>
                  <td>
                    <button class="btn-mini" (click)="goToSubmit(a.id)">
                      {{ 'dash.submitArrow' | t }}
                    </button>
                  </td>
                </tr>
              </ng-template>
            </p-table>
          </div>
        </section>

        <section *ngIf="d.recentGrades.length > 0" class="section">
          <div class="section-head">
            <h2 class="section-title">
              <i class="pi pi-star"></i>
              {{ 'dash.recentGrades' | t }}
            </h2>
          </div>
          <div class="surface">
            <p-table [value]="d.recentGrades" styleClass="p-datatable-sm">
              <ng-template pTemplate="header">
                <tr>
                  <th>{{ 'dash.assignment' | t }}</th>
                  <th>{{ 'dash.group' | t }}</th>
                  <th>{{ 'dash.score' | t }}</th>
                  <th>{{ 'dash.date' | t }}</th>
                </tr>
              </ng-template>
              <ng-template pTemplate="body" let-g>
                <tr class="cursor-pointer" (click)="goToAssignment(g.assignmentId)">
                  <td>{{ g.assignmentTitle }}</td>
                  <td class="text-secondary">{{ g.groupName }}</td>
                  <td><strong class="mono">{{ g.score }} / {{ g.maxScore }}</strong></td>
                  <td class="mono text-secondary">{{ g.gradedAt | localeDate }}</td>
                </tr>
              </ng-template>
            </p-table>
          </div>
        </section>
      </ng-container>

      <ng-container *ngIf="d.type === 'TEACHER'">
        <div class="hero-grid">
          <a routerLink="/groups" class="hero-card">
            <div class="hero-card-top">
              <span class="hero-card-label">{{ 'dash.groups' | t }}</span>
              <i class="pi pi-users hero-card-icon"></i>
            </div>
            <div class="hero-card-value">{{ d.groups.length }}</div>
            <div class="hero-card-meta">{{ 'dash.iManage' | t }}</div>
          </a>

          <div class="hero-card">
            <div class="hero-card-top">
              <span class="hero-card-label">{{ 'dash.awaitingReview' | t }}</span>
              <i class="pi pi-inbox hero-card-icon"></i>
            </div>
            <div class="hero-card-value">{{ totalPending(d) }}</div>
            <div class="hero-card-meta">{{ 'dash.ungradedSubs' | t }}</div>
          </div>
        </div>

        <section *ngIf="d.pendingReviews.length > 0" class="section">
          <div class="section-head">
            <h2 class="section-title">
              <i class="pi pi-inbox"></i>
              {{ 'dash.awaitingReview' | t }}
            </h2>
          </div>
          <div class="surface">
            <p-table [value]="d.pendingReviews" styleClass="p-datatable-sm">
              <ng-template pTemplate="header">
                <tr>
                  <th>{{ 'dash.assignment' | t }}</th>
                  <th>{{ 'dash.group' | t }}</th>
                  <th>{{ 'dash.awaitingReview' | t }}</th>
                  <th></th>
                </tr>
              </ng-template>
              <ng-template pTemplate="body" let-p>
                <tr>
                  <td>{{ p.title }}</td>
                  <td class="text-secondary">{{ p.groupName }}</td>
                  <td><strong class="mono">{{ p.count }}</strong></td>
                  <td>
                    <button class="btn-mini" (click)="goToReview(p.assignmentId)">
                      {{ 'dash.reviewArrow' | t }}
                    </button>
                  </td>
                </tr>
              </ng-template>
            </p-table>
          </div>
        </section>

        <section class="section">
          <div class="section-head">
            <h2 class="section-title">{{ 'dash.myGroups' | t }}</h2>
          </div>
          <div class="groups-grid">
            <div
              *ngFor="let g of d.groups"
              class="group-card"
              (click)="goToGroup(g.id)"
            >
              <div class="group-card-name">{{ g.name }}</div>
              <app-status-badge [status]="g.role.toLowerCase()" />
            </div>
          </div>
        </section>
      </ng-container>
    </ng-container>
  `,
  styles: [`
    .hero-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: var(--space-4);
      margin-bottom: var(--space-8);
    }

    .hero-card {
      display: block;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: var(--space-5);
      color: var(--text);
      transition: all var(--transition-base);
      position: relative;
      overflow: hidden;

      &::before {
        content: '';
        position: absolute;
        top: 0; left: 0; right: 0;
        height: 2px;
        background: var(--gradient-accent);
        opacity: 0;
        transition: opacity var(--transition-base);
      }

      &:hover {
        border-color: var(--border-strong);
        transform: translateY(-2px);
        box-shadow: var(--shadow-md);
        color: var(--text);

        &::before { opacity: 1; }
      }
    }

    .hero-card-ai {
      background: linear-gradient(135deg, rgba(99,102,241,0.04), rgba(139,92,246,0.04));
      border-color: rgba(99,102,241,0.2);

      &::before { opacity: 1; }
    }

    .hero-card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: var(--space-3);
    }

    .hero-card-label {
      font-size: var(--text-xs);
      color: var(--text-3);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 500;
    }

    .hero-card-icon {
      color: var(--text-3);
      font-size: 14px;
    }

    .hero-card-value {
      font-family: var(--font-mono);
      font-size: var(--text-3xl);
      font-weight: 600;
      letter-spacing: -0.03em;
      color: var(--text);
      line-height: 1;
    }

    .hero-card-value-text {
      font-size: var(--text-xl);
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--text);
      line-height: 1.1;
    }

    .hero-card-suffix {
      font-size: var(--text-md);
      color: var(--text-3);
      font-weight: 400;
    }

    .hero-card-meta {
      margin-top: var(--space-2);
      font-size: var(--text-sm);
      color: var(--text-2);
    }

    .section { margin-bottom: var(--space-8); }

    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: var(--space-3);
    }

    .section-title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--text-md);
      font-weight: 600;
      color: var(--text);
      letter-spacing: -0.01em;

      i { font-size: 14px; color: var(--text-3); }
    }

    .section-count {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-3);
      padding: 2px 8px;
      background: var(--bg-elevated);
      border-radius: var(--radius-pill);
    }

    .surface {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: var(--space-4) var(--space-2);
      overflow: hidden;
    }

    .btn-mini {
      background: transparent;
      border: none;
      color: var(--accent);
      cursor: pointer;
      font-family: var(--font-sans);
      font-size: var(--text-sm);
      font-weight: 500;
      padding: 0;
      transition: color var(--transition-fast);

      &:hover { color: var(--accent-hover); }
    }

    .groups-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: var(--space-3);
    }

    .group-card {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-4);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      cursor: pointer;
      transition: all var(--transition-base);

      &:hover {
        border-color: var(--accent);
        transform: translateY(-1px);
        box-shadow: var(--shadow-md);
      }
    }

    .group-card-name {
      font-weight: 500;
      color: var(--text);
    }
  `],
})
export class DashboardComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  readonly user = this.authService.user;
  readonly dashboard = signal<Dashboard | null>(null);
  readonly loading = signal(true);

  ngOnInit() {
    this.http
      .get<Dashboard>(`${environment.apiUrl}/users/me/dashboard`)
      .subscribe({
        next: (d) => {
          this.dashboard.set(d);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  greeting() {
    const name = this.user()?.fullName?.split(' ')[0];
    return name
      ? this.i18n.t('dash.greeting', { name })
      : this.i18n.t('dash.title');
  }

  roleSubtitle() {
    const role = this.user()?.globalRole;
    if (role !== 'TEACHER' && role !== 'STUDENT') return '';
    return this.i18n.t(`enum.role.${role}`);
  }

  totalPending(d: TeacherDashboard) {
    return d.pendingReviews.reduce((sum, p) => sum + p.count, 0);
  }

  goToSubmit(id: string) {
    this.router.navigate(['/assignments', id, 'submit']);
  }

  goToAssignment(id: string) {
    this.router.navigate(['/assignments', id]);
  }

  goToReview(id: string) {
    this.router.navigate(['/assignments', id, 'review']);
  }

  goToGroup(id: string) {
    this.router.navigate(['/groups', id]);
  }
}
