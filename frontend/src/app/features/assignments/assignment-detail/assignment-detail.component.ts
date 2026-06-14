import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { AssignmentsService } from '../../../core/services/assignments.service';
import { AuthService } from '../../../core/services/auth.service';
import { AssignmentDetails } from '../../../core/models/assignment.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
  TutorChatComponent,
} from '../../../shared';

@Component({
  selector: 'app-assignment-detail',
  standalone: true,
  imports: [
    CommonModule,
    ButtonModule,
    CardModule,
    TagModule,
    ConfirmDialogModule,
    ToastModule,
    PageHeaderComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    TutorChatComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  providers: [ConfirmationService, MessageService],
  template: `
    <p-toast />
    <p-confirmDialog />

    <app-loading-spinner *ngIf="loading()" />

    <ng-container *ngIf="assignment() as a">
      <app-page-header
        [title]="a.title"
        [subtitle]="a.topic || ''"
        [breadcrumbs]="breadcrumbs(a.groupId)"
      />

      <p-card>
        <div class="flex gap-3 mb-3 flex-wrap">
          <app-status-badge [status]="a.type.toLowerCase()" [label]="typeLabel(a.type)" severity="info" />
          <span class="text-color-secondary">
            <i class="pi pi-star mr-1"></i>{{ a.maxScore }} {{ 'adetail.points' | t }}
          </span>
          <span *ngIf="a.dueDate" class="text-color-secondary">
            <i class="pi pi-clock mr-1"></i>{{ a.dueDate | localeDate: 'dateTime' }}
          </span>
          <span class="text-color-secondary">
            <i class="pi pi-user mr-1"></i>{{ a.creator.fullName }}
          </span>
        </div>

        <p *ngIf="a.description" class="text-color">{{ a.description }}</p>

        <div *ngIf="a.type === 'QUIZ' && a.questions.length > 0" class="mt-3">
          <h3>{{ 'adetail.quizQuestions' | t:{ count: a.questions.length } }}</h3>
          <div *ngFor="let q of a.questions; let i = index" class="mb-3 p-3 surface-100 border-round">
            <div class="flex justify-content-between mb-2">
              <strong>{{ i + 1 }}. {{ q.text }}</strong>
              <span class="text-color-secondary text-sm">{{ q.score }} {{ 'adetail.pts' | t }}</span>
            </div>
            <ul class="m-0 pl-4">
              <li *ngFor="let o of q.options">
                <span [class.font-bold]="hasCorrect(o)" [class.text-green-600]="hasCorrect(o)">
                  <i *ngIf="hasCorrect(o)" class="pi pi-check mr-1"></i>
                  {{ o.text }}
                </span>
              </li>
            </ul>
          </div>
        </div>

        <div class="flex gap-2 mt-4 flex-wrap">
          <p-button
            *ngIf="canSubmit()"
            [label]="'adetail.submit' | t"
            icon="pi pi-check"
            severity="success"
            (onClick)="submit(a)"
          />
          <p-button
            *ngIf="canAskTutor()"
            [label]="'tutor.title' | t"
            icon="pi pi-sparkles"
            severity="info"
            [outlined]="true"
            (onClick)="openTutor()"
          />
          <p-button
            *ngIf="canReview()"
            [label]="'adetail.review' | t:{ count: a._count?.submissions ?? 0 }"
            icon="pi pi-list"
            severity="info"
            (onClick)="review(a)"
          />
          <p-button
            *ngIf="canManage()"
            [label]="'common.edit' | t"
            icon="pi pi-pencil"
            (onClick)="edit(a)"
          />
          <p-button
            *ngIf="canManage()"
            [label]="'common.delete' | t"
            icon="pi pi-trash"
            severity="danger"
            [outlined]="true"
            (onClick)="confirmDelete(a)"
          />
        </div>
      </p-card>

      <app-tutor-chat
        *ngIf="canAskTutor()"
        [assignmentId]="a.id"
        [(visible)]="tutorOpen"
      />
    </ng-container>
  `,
})
export class AssignmentDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly assignmentsService = inject(AssignmentsService);
  private readonly authService = inject(AuthService);
  private readonly confirm = inject(ConfirmationService);
  private readonly toast = inject(MessageService);
  private readonly i18n = inject(I18nService);

  readonly assignment = signal<AssignmentDetails | null>(null);
  readonly loading = signal(true);
  tutorOpen = false;

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.router.navigate(['/groups']);
      return;
    }
    this.assignmentsService.getById(id).subscribe({
      next: (a) => {
        this.assignment.set(a as AssignmentDetails);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.router.navigate(['/groups']);
      },
    });
  }

  breadcrumbs(groupId: string) {
    return [
      { label: this.i18n.t('groups.title'), routerLink: '/groups' },
      { label: this.i18n.t('aform.group'), routerLink: `/groups/${groupId}` },
    ];
  }

  typeLabel(t: string) {
    return this.i18n.t(`enum.assignmentType.${t}`);
  }

  hasCorrect(option: any): boolean {
    return option.isCorrect === true;
  }

  canSubmit() {
    return this.authService.user()?.globalRole === 'STUDENT';
  }

  canAskTutor() {
    return this.authService.user()?.globalRole === 'STUDENT';
  }

  openTutor() {
    this.tutorOpen = true;
  }

  canReview() {
    return this.authService.user()?.globalRole === 'TEACHER';
  }

  canManage() {
    return this.authService.user()?.globalRole === 'TEACHER';
  }

  submit(a: AssignmentDetails) {
    this.router.navigate(['/assignments', a.id, 'submit']);
  }

  review(a: AssignmentDetails) {
    this.router.navigate(['/assignments', a.id, 'review']);
  }

  edit(a: AssignmentDetails) {
    this.router.navigate(['/groups', a.groupId, 'assignments', a.id, 'edit']);
  }

  confirmDelete(a: AssignmentDetails) {
    this.confirm.confirm({
      message: this.i18n.t('adetail.deleteConfirm', { title: a.title }),
      header: this.i18n.t('common.confirm'),
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.assignmentsService.remove(a.id).subscribe({
          next: () => this.router.navigate(['/groups', a.groupId]),
          error: (err) =>
            this.toast.add({
              severity: 'error',
              summary: err.error?.message || this.i18n.t('common.error'),
            }),
        });
      },
    });
  }
}
