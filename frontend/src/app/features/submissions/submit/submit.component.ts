import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { FileUploadModule } from 'primeng/fileupload';
import { CheckboxModule } from 'primeng/checkbox';
import { RadioButtonModule } from 'primeng/radiobutton';
import { MessageModule } from 'primeng/message';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { AssignmentsService } from '../../../core/services/assignments.service';
import { SubmissionsService } from '../../../core/services/submissions.service';
import { AssignmentDetails } from '../../../core/models/assignment.model';
import { Submission, QuizAnswer } from '../../../core/models/submission.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
} from '../../../shared';

@Component({
  selector: 'app-submit',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    CardModule,
    InputTextareaModule,
    FileUploadModule,
    CheckboxModule,
    RadioButtonModule,
    MessageModule,
    ToastModule,
    PageHeaderComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  providers: [MessageService],
  template: `
    <p-toast />
    <app-loading-spinner *ngIf="loading()" />

    <ng-container *ngIf="assignment() as a">
      <app-page-header [title]="a.title" [subtitle]="a.topic || ''" [breadcrumbs]="breadcrumbs(a.groupId)" />

      <p-card>
        <p *ngIf="a.description" class="text-color">{{ a.description }}</p>
        <div class="flex gap-3 mb-3 text-sm text-color-secondary">
          <span><i class="pi pi-star mr-1"></i>{{ a.maxScore }} {{ 'adetail.points' | t }}</span>
          <span *ngIf="a.dueDate"><i class="pi pi-clock mr-1"></i>{{ a.dueDate | localeDate: 'dateTime' }}</span>
          <span *ngIf="deadlinePassed()" class="text-orange-600">
            <i class="pi pi-exclamation-circle mr-1"></i>{{ 'submit.latePass' | t }}
          </span>
        </div>

        <ng-container *ngIf="existingSubmission() as sub">
          <p-message
            severity="success"
            [text]="submissionStatusText(sub)"
            styleClass="w-full mb-3"
          />
          <ng-container *ngIf="sub.grade as g">
            <p-card [header]="'submit.yourGrade' | t" styleClass="mb-3">
              <div class="text-3xl font-bold text-primary mb-2">{{ g.score }} / {{ a.maxScore }}</div>
              <div *ngIf="g.feedback" class="text-color">{{ g.feedback }}</div>
            </p-card>
          </ng-container>

          <p-card *ngIf="a.type === 'TEXT'" [header]="'submit.yourAnswer' | t" styleClass="mb-3">
            <pre style="white-space: pre-wrap;">{{ sub.contentText }}</pre>
          </p-card>
        </ng-container>

        <ng-container *ngIf="!existingSubmission()">
          <div *ngIf="a.type === 'TEXT'">
            <h3>{{ 'submit.yourAnswer' | t }}</h3>
            <textarea
              pInputTextarea
              [(ngModel)]="textContent"
              rows="10"
              class="w-full"
              [placeholder]="'submit.typeAnswer' | t"
            ></textarea>
            <p-button
              [label]="'common.submit' | t"
              icon="pi pi-check"
              class="mt-3 inline-block"
              [loading]="submitting()"
              [disabled]="!textContent.trim()"
              (onClick)="submitText()"
            />
          </div>

          <div *ngIf="a.type === 'FILE'">
            <h3>{{ 'submit.uploadFile' | t }}</h3>
            <p-fileUpload
              mode="basic"
              [auto]="false"
              [customUpload]="true"
              (onSelect)="onFileSelect($event)"
              [chooseLabel]="'submit.chooseFile' | t"
            />
            <div *ngIf="selectedFile" class="mt-2 text-color-secondary">
              <i class="pi pi-file mr-1"></i>{{ selectedFile.name }} ({{ formatBytes(selectedFile.size) }})
            </div>
            <p-button
              [label]="'common.submit' | t"
              icon="pi pi-check"
              class="mt-3 inline-block"
              [loading]="submitting()"
              [disabled]="!selectedFile"
              (onClick)="submitFile()"
            />
          </div>

          <div *ngIf="a.type === 'QUIZ'">
            <h3>{{ 'submit.quizQuestions' | t }}</h3>
            <div *ngFor="let q of a.questions; let qi = index" class="mb-3 p-3 surface-100 border-round">
              <div class="font-medium mb-2">{{ qi + 1 }}. {{ q.text }}</div>
              <div *ngFor="let o of q.options" class="flex align-items-center gap-2 mb-1">
                <ng-container [ngSwitch]="q.questionType">
                  <p-radioButton
                    *ngSwitchCase="'SINGLE_CHOICE'"
                    [inputId]="'q' + q.id + '-' + o.id"
                    [name]="'q-' + q.id"
                    [value]="o.id"
                    [(ngModel)]="singleAnswers[q.id || '']"
                  />
                  <p-radioButton
                    *ngSwitchCase="'TRUE_FALSE'"
                    [inputId]="'q' + q.id + '-' + o.id"
                    [name]="'q-' + q.id"
                    [value]="o.id"
                    [(ngModel)]="singleAnswers[q.id || '']"
                  />
                  <p-checkbox
                    *ngSwitchDefault
                    [inputId]="'q' + q.id + '-' + o.id"
                    [name]="'q-' + q.id"
                    [value]="o.id"
                    [(ngModel)]="multiAnswers[q.id || '']"
                  />
                </ng-container>
                <label [for]="'q' + q.id + '-' + o.id">{{ o.text }}</label>
              </div>
            </div>
            <p-button
              [label]="'submit.submitQuiz' | t"
              icon="pi pi-check"
              [loading]="submitting()"
              (onClick)="submitQuiz()"
            />
          </div>
        </ng-container>
      </p-card>
    </ng-container>
  `,
})
export class SubmitComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly assignmentsService = inject(AssignmentsService);
  private readonly submissionsService = inject(SubmissionsService);
  private readonly toast = inject(MessageService);
  private readonly i18n = inject(I18nService);

  readonly assignment = signal<AssignmentDetails | null>(null);
  readonly existingSubmission = signal<Submission | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);

  textContent = '';
  selectedFile: File | null = null;
  singleAnswers: Record<string, string> = {};
  multiAnswers: Record<string, string[]> = {};

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;

    this.assignmentsService.getById(id).subscribe((a) => {
      this.assignment.set(a as AssignmentDetails);
      this.submissionsService.getMySubmission(id).subscribe({
        next: (s) => {
          this.existingSubmission.set(s);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    });
  }

  breadcrumbs(groupId: string) {
    return [
      { label: this.i18n.t('groups.title'), routerLink: '/groups' },
      { label: this.i18n.t('aform.group'), routerLink: `/groups/${groupId}` },
    ];
  }

  deadlinePassed(): boolean {
    const d = this.assignment()?.dueDate;
    return d ? new Date() > new Date(d) : false;
  }

  formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }

  submissionStatusText(sub: Submission): string {
    const date = new Date(sub.submittedAt).toLocaleString(this.i18n.locale());
    return (
      this.i18n.t('submit.submittedAt', { date }) +
      (sub.isLate ? this.i18n.t('submit.late') : '')
    );
  }

  onFileSelect(event: { files: File[] }) {
    this.selectedFile = event.files[0];
  }

  submitText() {
    const a = this.assignment();
    if (!a || !this.textContent.trim()) return;
    this.submitting.set(true);
    this.submissionsService.submitText(a.id, this.textContent.trim()).subscribe({
      next: (s) => {
        this.existingSubmission.set(s);
        this.submitting.set(false);
        this.toast.add({
          severity: 'success',
          summary: this.i18n.t('submit.submitted'),
        });
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.add({
          severity: 'error',
          summary: err.error?.message || this.i18n.t('common.error'),
        });
      },
    });
  }

  submitFile() {
    const a = this.assignment();
    if (!a || !this.selectedFile) return;
    this.submitting.set(true);
    this.submissionsService.submitFile(a.id, this.selectedFile).subscribe({
      next: (s) => {
        this.existingSubmission.set(s);
        this.submitting.set(false);
        this.toast.add({
          severity: 'success',
          summary: this.i18n.t('submit.fileSubmitted'),
        });
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.add({
          severity: 'error',
          summary: err.error?.message || this.i18n.t('common.error'),
        });
      },
    });
  }

  submitQuiz() {
    const a = this.assignment();
    if (!a) return;

    const answers: QuizAnswer[] = a.questions.map((q) => {
      const qid = q.id!;
      const selected =
        q.questionType === 'SINGLE_CHOICE' || q.questionType === 'TRUE_FALSE'
          ? this.singleAnswers[qid]
            ? [this.singleAnswers[qid]]
            : []
          : this.multiAnswers[qid] || [];
      return { questionId: qid, selectedOptionIds: selected };
    });

    this.submitting.set(true);
    this.submissionsService.submitQuiz(a.id, answers).subscribe({
      next: (s) => {
        this.existingSubmission.set(s);
        this.submitting.set(false);
        this.toast.add({
          severity: 'success',
          summary: this.i18n.t('submit.quizSubmitted'),
          detail: s.grade
            ? this.i18n.t('submit.scoreDetail', { score: s.grade.score })
            : '',
        });
      },
      error: (err) => {
        this.submitting.set(false);
        this.toast.add({
          severity: 'error',
          summary: err.error?.message || this.i18n.t('common.error'),
        });
      },
    });
  }
}
