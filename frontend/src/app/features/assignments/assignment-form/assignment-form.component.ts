import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { InputNumberModule } from 'primeng/inputnumber';
import { CalendarModule } from 'primeng/calendar';
import { SelectButtonModule } from 'primeng/selectbutton';
import { MessageModule } from 'primeng/message';
import { AssignmentsService } from '../../../core/services/assignments.service';
import { AssignmentType, QuizQuestion } from '../../../core/models/assignment.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  PageHeaderComponent,
  FormFieldComponent,
} from '../../../shared';
import { QuizBuilderComponent } from '../components/quiz-builder.component';

@Component({
  selector: 'app-assignment-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    InputTextModule,
    InputTextareaModule,
    InputNumberModule,
    CalendarModule,
    SelectButtonModule,
    MessageModule,
    PageHeaderComponent,
    FormFieldComponent,
    QuizBuilderComponent,
    TranslatePipe,
  ],
  template: `
    <app-page-header
      [title]="(isEdit() ? 'aform.editTitle' : 'aform.newTitle') | t"
      [breadcrumbs]="breadcrumbs()"
    />

    <p-card>
      <form [formGroup]="form" (ngSubmit)="onSubmit()">
        <app-form-field [label]="'aform.type' | t" [required]="true">
          <p-selectButton
            [options]="types"
            optionLabel="label"
            optionValue="value"
            formControlName="type"
            [allowEmpty]="false"
            [disabled]="isEdit()"
          />
          <small *ngIf="isEdit()" class="text-color-secondary">
            {{ 'aform.typeLocked' | t }}
          </small>
        </app-form-field>

        <app-form-field [label]="'aform.title' | t" fieldId="a-title" [required]="true">
          <input pInputText id="a-title" type="text" formControlName="title" class="w-full" />
        </app-form-field>

        <app-form-field [label]="'aform.description' | t" fieldId="a-desc">
          <textarea
            pInputTextarea
            id="a-desc"
            formControlName="description"
            rows="4"
            class="w-full"
          ></textarea>
        </app-form-field>

        <div class="grid">
          <div class="col-12 md:col-6">
            <app-form-field [label]="'aform.topic' | t">
              <input pInputText type="text" formControlName="topic" class="w-full" />
            </app-form-field>
          </div>
          <div class="col-12 md:col-3">
            <app-form-field [label]="'aform.maxScore' | t" [required]="true">
              <p-inputNumber
                formControlName="maxScore"
                [min]="1"
                [showButtons]="true"
                styleClass="w-full"
                inputStyleClass="w-full"
              />
            </app-form-field>
          </div>
          <div class="col-12 md:col-3">
            <app-form-field [label]="'aform.deadline' | t">
              <p-calendar
                formControlName="dueDate"
                [showTime]="true"
                [showIcon]="true"
                styleClass="w-full"
                appendTo="body"
              />
            </app-form-field>
          </div>
        </div>

        <div *ngIf="form.controls.type.value === 'QUIZ'" class="mt-3">
          <h3>{{ 'aform.quizQuestions' | t }}</h3>
          <app-quiz-builder formControlName="questions" [groupId]="groupId" />
        </div>

        <p-message
          *ngIf="error()"
          severity="error"
          [text]="error()"
          styleClass="w-full mt-3 mb-2"
        />

        <div class="flex gap-2 mt-4">
          <p-button
            type="submit"
            [label]="(isEdit() ? 'common.save' : 'common.create') | t"
            [loading]="saving()"
            [disabled]="form.invalid"
          />
          <p-button
            type="button"
            [label]="'common.cancel' | t"
            severity="secondary"
            (onClick)="cancel()"
          />
        </div>
      </form>
    </p-card>
  `,
})
export class AssignmentFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly assignmentsService = inject(AssignmentsService);
  private readonly i18n = inject(I18nService);

  // Getter so the labels re-translate when the language switches.
  get types(): Array<{ label: string; value: AssignmentType }> {
    return (['TEXT', 'FILE', 'QUIZ'] as AssignmentType[]).map((value) => ({
      label: this.i18n.t(`enum.assignmentType.${value}`),
      value,
    }));
  }

  readonly saving = signal(false);
  readonly error = signal('');

  groupId = '';
  assignmentId = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    type: ['TEXT' as AssignmentType, [Validators.required]],
    title: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    topic: [''],
    maxScore: [10, [Validators.required, Validators.min(1)]],
    dueDate: [null as Date | null],
    questions: [[] as QuizQuestion[]],
  });

  isEdit() {
    return !!this.assignmentId();
  }

  breadcrumbs() {
    return [
      { label: this.i18n.t('groups.title'), routerLink: '/groups' },
      { label: this.i18n.t('aform.group'), routerLink: `/groups/${this.groupId}` },
    ];
  }

  ngOnInit() {
    this.groupId = this.route.snapshot.paramMap.get('groupId') || '';
    const assignmentId = this.route.snapshot.paramMap.get('assignmentId');

    if (assignmentId) {
      this.assignmentId.set(assignmentId);
      this.assignmentsService.getById(assignmentId).subscribe((a) => {
        this.form.patchValue({
          type: a.type,
          title: a.title,
          description: a.description || '',
          topic: a.topic || '',
          maxScore: a.maxScore,
          dueDate: a.dueDate ? new Date(a.dueDate) : null,
          questions: a.questions.map((q) => ({
            text: q.text,
            questionType: q.questionType,
            orderIdx: q.orderIdx,
            score: q.score,
            options: (q.options as any[]).map((o) => ({
              text: o.text,
              isCorrect: o.isCorrect ?? false,
              orderIdx: o.orderIdx,
            })),
          })),
        });
      });
    }
  }

  onSubmit() {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');

    const v = this.form.getRawValue();
    const baseFields = {
      title: v.title,
      description: v.description || undefined,
      topic: v.topic || undefined,
      maxScore: v.maxScore,
      dueDate: v.dueDate ? v.dueDate.toISOString() : undefined,
    };

    if (this.isEdit()) {
      const id = this.assignmentId()!;
      const updateAndMaybeQuestions = (): import('rxjs').Observable<unknown> => {
        const update$ = this.assignmentsService.update(id, baseFields);
        if (v.type !== 'QUIZ') return update$;
        return new Observable((sub) => {
          update$.subscribe({
            next: () => {
              this.assignmentsService.replaceQuestions(id, v.questions).subscribe({
                next: (a) => sub.next(a),
                error: (e) => sub.error(e),
                complete: () => sub.complete(),
              });
            },
            error: (e) => sub.error(e),
          });
        });
      };
      this.handleResult(updateAndMaybeQuestions());
    } else {
      const createPayload = {
        ...baseFields,
        type: v.type,
        questions: v.type === 'QUIZ' ? v.questions : undefined,
      };
      this.handleResult(
        this.assignmentsService.create(this.groupId, createPayload),
      );
    }
  }

  private handleResult(obs: import('rxjs').Observable<unknown>) {
    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.router.navigate(['/groups', this.groupId]);
      },
      error: (err) => {
        this.saving.set(false);
        const msg = err.error?.message;
        this.error.set(
          Array.isArray(msg) ? msg.join(', ') : msg || this.i18n.t('common.error'),
        );
      },
    });
  }

  cancel() {
    this.router.navigate(['/groups', this.groupId]);
  }
}
