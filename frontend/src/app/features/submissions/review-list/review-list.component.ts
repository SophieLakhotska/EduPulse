import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MessageModule } from 'primeng/message';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { AssignmentsService } from '../../../core/services/assignments.service';
import { AuthService } from '../../../core/services/auth.service';
import { SubmissionsService } from '../../../core/services/submissions.service';
import { AssignmentDetails } from '../../../core/models/assignment.model';
import { Submission } from '../../../core/models/submission.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
  FormFieldComponent,
} from '../../../shared';

@Component({
  selector: 'app-review-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    CardModule,
    TableModule,
    DialogModule,
    InputNumberModule,
    InputTextareaModule,
    MessageModule,
    ToastModule,
    PageHeaderComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    FormFieldComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  providers: [MessageService],
  template: `
    <p-toast />
    <app-loading-spinner *ngIf="loading()" />

    <ng-container *ngIf="assignment() as a">
      <app-page-header
        [title]="'review.title' | t:{ title: a.title }"
        [subtitle]="'review.maxScore' | t:{ score: a.maxScore }"
        [breadcrumbs]="breadcrumbs(a.groupId)"
      />

      <p-table [value]="submissions()" styleClass="p-datatable-sm">
        <ng-template pTemplate="header">
          <tr>
            <th>{{ 'review.student' | t }}</th>
            <th>{{ 'review.submitted' | t }}</th>
            <th>{{ 'review.status' | t }}</th>
            <th>{{ 'review.score' | t }}</th>
            <th style="width: 14rem;"></th>
          </tr>
        </ng-template>
        <ng-template pTemplate="body" let-s>
          <tr>
            <td>{{ s.student.fullName }}</td>
            <td class="text-color-secondary">{{ s.submittedAt | localeDate: 'dateTime' }}</td>
            <td>
              <app-status-badge
                *ngIf="s.isLate"
                status="late"
                [label]="'review.late' | t"
                severity="danger"
              />
              <app-status-badge
                *ngIf="!s.isLate"
                status="submitted"
                [label]="'review.onTime' | t"
                severity="info"
              />
            </td>
            <td>
              <span *ngIf="s.grade">{{ s.grade.score }} / {{ a.maxScore }}</span>
              <span *ngIf="!s.grade" class="text-color-secondary">—</span>
            </td>
            <td>
              <p-button
                *ngIf="a.type === 'TEXT' || a.type === 'QUIZ'"
                [label]="'review.view' | t"
                icon="pi pi-eye"
                size="small"
                [text]="true"
                (onClick)="openReview(s)"
              />
              <p-button
                *ngIf="a.type === 'FILE'"
                [label]="'review.download' | t"
                icon="pi pi-download"
                size="small"
                [text]="true"
                (onClick)="download(s)"
              />
              <p-button
                *ngIf="a.type !== 'QUIZ'"
                [label]="(s.grade ? 'common.edit' : 'review.grade') | t"
                icon="pi pi-pencil"
                size="small"
                (onClick)="openGradeDialog(s)"
              />
            </td>
          </tr>
        </ng-template>
        <ng-template pTemplate="emptymessage">
          <tr>
            <td colspan="5" class="text-center text-color-secondary">
              {{ 'review.empty' | t }}
            </td>
          </tr>
        </ng-template>
      </p-table>
    </ng-container>

    <p-dialog
      [header]="'review.viewAnswer' | t"
      [(visible)]="reviewVisible"
      [modal]="true"
      [style]="{ width: '720px' }"
      [draggable]="false"
    >
      <ng-container *ngIf="reviewing() as s">
        <div class="text-color-secondary mb-2">{{ s.student?.fullName }}</div>
        <pre *ngIf="s.contentText" style="white-space: pre-wrap;" class="p-3 surface-100 border-round">{{ s.contentText }}</pre>
        <div *ngIf="s.answers && s.answers.length > 0">
          <h4>{{ 'review.quizAnswers' | t }}</h4>
          <div *ngFor="let ans of s.answers; let i = index" class="mb-2">
            <div class="text-color-secondary">
              {{ 'review.questionAnswered' | t:{ n: i + 1, count: ans.selectedOptionIds.length } }}
            </div>
          </div>
        </div>
      </ng-container>
    </p-dialog>

    <p-dialog
      [header]="'review.grading' | t"
      [(visible)]="gradeVisible"
      [modal]="true"
      [style]="{ width: '480px' }"
      [draggable]="false"
    >
      <ng-container *ngIf="grading() as s">
        <div class="text-color-secondary mb-2">{{ s.student?.fullName }}</div>

        <app-form-field [label]="'review.score' | t" [required]="true">
          <p-inputNumber
            [(ngModel)]="gradeScore"
            [min]="0"
            [max]="assignment()?.maxScore || 100"
            [showButtons]="true"
            styleClass="w-full"
            inputStyleClass="w-full"
          />
          <small class="text-color-secondary">{{ 'review.of' | t:{ max: assignment()?.maxScore || 0 } }}</small>
        </app-form-field>

        <app-form-field [label]="'review.feedback' | t">
          <textarea
            pInputTextarea
            [(ngModel)]="gradeFeedback"
            rows="4"
            class="w-full"
          ></textarea>
        </app-form-field>

        <div class="flex justify-content-end gap-2 mt-3">
          <p-button
            [label]="'common.cancel' | t"
            severity="secondary"
            (onClick)="gradeVisible = false"
          />
          <p-button
            [label]="'common.save' | t"
            [loading]="savingGrade()"
            (onClick)="saveGrade()"
          />
        </div>
      </ng-container>
    </p-dialog>
  `,
})
export class ReviewListComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly assignmentsService = inject(AssignmentsService);
  private readonly authService = inject(AuthService);
  private readonly submissionsService = inject(SubmissionsService);
  private readonly toast = inject(MessageService);
  private readonly i18n = inject(I18nService);

  readonly assignment = signal<AssignmentDetails | null>(null);
  readonly submissions = signal<Submission[]>([]);
  readonly loading = signal(true);

  reviewVisible = false;
  readonly reviewing = signal<Submission | null>(null);

  gradeVisible = false;
  readonly grading = signal<Submission | null>(null);
  gradeScore = 0;
  gradeFeedback = '';
  readonly savingGrade = signal(false);

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.assignmentsService.getById(id).subscribe((a) => {
      this.assignment.set(a as AssignmentDetails);
      this.refresh();
    });
  }

  refresh() {
    const a = this.assignment();
    if (!a) return;
    this.submissionsService.listForAssignment(a.id).subscribe({
      next: (list) => {
        this.submissions.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  breadcrumbs(groupId: string) {
    return [
      { label: this.i18n.t('groups.title'), routerLink: '/groups' },
      { label: this.i18n.t('aform.group'), routerLink: `/groups/${groupId}` },
    ];
  }

  openReview(s: Submission) {
    this.reviewing.set(s);
    this.reviewVisible = true;
  }

  download(s: Submission) {
    const url = this.submissionsService.downloadFileUrl(s.id);
    const token = this.authService.getAccessToken();
    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.blob())
      .then((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = s.filePath?.split('/').pop() || 'file';
        a.click();
      });
  }

  openGradeDialog(s: Submission) {
    this.grading.set(s);
    this.gradeScore = s.grade?.score || 0;
    this.gradeFeedback = s.grade?.feedback || '';
    this.gradeVisible = true;
  }

  saveGrade() {
    const s = this.grading();
    if (!s) return;
    this.savingGrade.set(true);
    this.submissionsService
      .grade(s.id, this.gradeScore, this.gradeFeedback)
      .subscribe({
        next: () => {
          this.savingGrade.set(false);
          this.gradeVisible = false;
          this.toast.add({
            severity: 'success',
            summary: this.i18n.t('review.gradeSaved'),
          });
          this.refresh();
        },
        error: (err) => {
          this.savingGrade.set(false);
          this.toast.add({
            severity: 'error',
            summary: err.error?.message || this.i18n.t('common.error'),
          });
        },
      });
  }
}
