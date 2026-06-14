import { Component, Input, forwardRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ControlValueAccessor,
  FormArray,
  FormBuilder,
  FormGroup,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { InputNumberModule } from 'primeng/inputnumber';
import { DropdownModule } from 'primeng/dropdown';
import { DialogModule } from 'primeng/dialog';
import { CardModule } from 'primeng/card';
import { CheckboxModule } from 'primeng/checkbox';
import { RadioButtonModule } from 'primeng/radiobutton';
import { MessageModule } from 'primeng/message';
import { ProgressBarModule } from 'primeng/progressbar';
import { QuestionType, QuizQuestion } from '../../../core/models/assignment.model';
import { AssignmentsService } from '../../../core/services/assignments.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { FormFieldComponent } from '../../../shared';

@Component({
  selector: 'app-quiz-builder',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    InputTextareaModule,
    InputNumberModule,
    DropdownModule,
    DialogModule,
    CardModule,
    CheckboxModule,
    RadioButtonModule,
    MessageModule,
    ProgressBarModule,
    FormFieldComponent,
    TranslatePipe,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      multi: true,
      useExisting: forwardRef(() => QuizBuilderComponent),
    },
  ],
  template: `
    <div [formGroup]="form">
      <div formArrayName="questions">
        <p-card
          *ngFor="let q of questions.controls; let qi = index"
          [formGroupName]="qi"
          styleClass="mb-3"
        >
          <ng-template pTemplate="title">
            <div class="flex justify-content-between align-items-center">
              <span>{{ 'qb.question' | t:{ n: qi + 1 } }}</span>
              <p-button
                icon="pi pi-trash"
                severity="danger"
                [text]="true"
                [rounded]="true"
                size="small"
                (onClick)="removeQuestion(qi)"
              />
            </div>
          </ng-template>

          <app-form-field [label]="'qb.questionType' | t" [required]="true">
            <p-dropdown
              [options]="questionTypes"
              optionLabel="label"
              optionValue="value"
              formControlName="questionType"
              styleClass="w-full"
              (onChange)="onTypeChange(qi)"
            />
          </app-form-field>

          <app-form-field [label]="'qb.questionText' | t" [required]="true">
            <input pInputText type="text" formControlName="text" class="w-full" />
          </app-form-field>

          <app-form-field [label]="'qb.score' | t" [required]="true">
            <p-inputNumber
              formControlName="score"
              [min]="0"
              [showButtons]="true"
              styleClass="w-full"
              inputStyleClass="w-full"
            />
          </app-form-field>

          <div class="mb-2 font-medium">{{ 'qb.answerOptions' | t }}</div>
          <div formArrayName="options">
            <div
              *ngFor="let o of optionsArray(qi).controls; let oi = index"
              [formGroupName]="oi"
              class="flex align-items-center gap-2 mb-2"
            >
              <ng-container [ngSwitch]="q.get('questionType')?.value">
                <p-radioButton
                  *ngSwitchCase="'SINGLE_CHOICE'"
                  [inputId]="'q' + qi + '-o' + oi"
                  [value]="true"
                  formControlName="isCorrect"
                  (onClick)="setExclusiveCorrect(qi, oi)"
                />
                <p-radioButton
                  *ngSwitchCase="'TRUE_FALSE'"
                  [inputId]="'q' + qi + '-o' + oi"
                  [value]="true"
                  formControlName="isCorrect"
                  (onClick)="setExclusiveCorrect(qi, oi)"
                />
                <p-checkbox
                  *ngSwitchDefault
                  [inputId]="'q' + qi + '-o' + oi"
                  [binary]="true"
                  formControlName="isCorrect"
                />
              </ng-container>
              <input
                pInputText
                type="text"
                formControlName="text"
                class="flex-1"
                [readonly]="q.get('questionType')?.value === 'TRUE_FALSE'"
              />
              <p-button
                *ngIf="q.get('questionType')?.value !== 'TRUE_FALSE' && optionsArray(qi).length > 2"
                icon="pi pi-times"
                severity="secondary"
                [text]="true"
                [rounded]="true"
                size="small"
                (onClick)="removeOption(qi, oi)"
              />
            </div>
          </div>

          <p-button
            *ngIf="q.get('questionType')?.value !== 'TRUE_FALSE'"
            [label]="'qb.addOption' | t"
            icon="pi pi-plus"
            severity="secondary"
            [outlined]="true"
            size="small"
            (onClick)="addOption(qi)"
          />
        </p-card>
      </div>

      <div class="flex gap-2 flex-wrap">
        <p-button
          [label]="'qb.addQuestion' | t"
          icon="pi pi-plus"
          (onClick)="addQuestion()"
        />
        <p-button
          [label]="'qb.generateAi' | t"
          icon="pi pi-sparkles"
          severity="info"
          [outlined]="true"
          (onClick)="openGenerator()"
        />
      </div>
    </div>

    <p-dialog
      [header]="'qb.genTitle' | t"
      [(visible)]="generatorVisible"
      [modal]="true"
      [style]="{ width: '600px' }"
      [draggable]="false"
      [dismissableMask]="!generating()"
      [closable]="!generating()"
    >
      <p class="text-color-secondary mt-0">
        {{ 'qb.genIntro' | t }}
      </p>

      <label class="block mb-2 mt-3 font-medium">{{ 'qb.lessonText' | t }}</label>
      <textarea
        pInputTextarea
        [(ngModel)]="generatorText"
        rows="8"
        class="w-full"
        [placeholder]="'qb.lessonPlaceholder' | t"
        maxlength="3000"
        [disabled]="generating()"
      ></textarea>

      <div class="grid mt-3">
        <div class="col-6">
          <label class="block mb-2 font-medium">{{ 'qb.numQuestions' | t }}</label>
          <p-inputNumber
            [(ngModel)]="generatorCount"
            [min]="1"
            [max]="10"
            [showButtons]="true"
            styleClass="w-full"
            [disabled]="generating()"
          />
        </div>
        <div class="col-6">
          <label class="block mb-2 font-medium">{{ 'qb.difficulty' | t }}</label>
          <p-dropdown
            [(ngModel)]="generatorDifficulty"
            [options]="difficultyOptions"
            optionLabel="label"
            optionValue="value"
            styleClass="w-full"
            [disabled]="generating()"
          />
        </div>
      </div>

      <p-message
        *ngIf="generatorError()"
        severity="error"
        [text]="generatorError()"
        styleClass="w-full mt-3"
      />

      <div *ngIf="generating()" class="mt-3">
        <p-progressBar mode="indeterminate" [style]="{ height: '6px' }" />
        <p class="text-color-secondary text-center mt-2 mb-0">
          {{ 'qb.generating' | t }}
        </p>
      </div>

      <ng-template pTemplate="footer">
        <p-button
          [label]="'common.cancel' | t"
          severity="secondary"
          [outlined]="true"
          [disabled]="generating()"
          (onClick)="generatorVisible = false"
        />
        <p-button
          [label]="'qb.generate' | t"
          icon="pi pi-sparkles"
          [loading]="generating()"
          [disabled]="!canGenerate()"
          (onClick)="runGeneration()"
        />
      </ng-template>
    </p-dialog>
  `,
})
export class QuizBuilderComponent implements ControlValueAccessor {
  @Input() disabled = false;
  // Group the quiz belongs to — the backend generates AI questions in this
  // group's language.
  @Input() groupId = '';

  private readonly i18n = inject(I18nService);

  // Getters so labels re-translate when the language switches.
  get questionTypes(): Array<{ label: string; value: QuestionType }> {
    return (
      ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'] as QuestionType[]
    ).map((value) => ({
      label: this.i18n.t(`enum.questionType.${value}`),
      value,
    }));
  }

  get difficultyOptions() {
    return (['easy', 'medium', 'hard'] as const).map((value) => ({
      label: this.i18n.t(`qb.difficulty.${value}`),
      value,
    }));
  }

  readonly form: FormGroup;
  private onChange: (val: QuizQuestion[]) => void = () => {};
  private onTouched: () => void = () => {};

  private readonly assignmentsService = inject(AssignmentsService);

  generatorVisible = false;
  generatorText = '';
  generatorCount = 3;
  generatorDifficulty: 'easy' | 'medium' | 'hard' = 'medium';
  readonly generating = signal(false);
  readonly generatorError = signal('');

  constructor(private readonly fb: FormBuilder) {
    this.form = this.fb.group({
      questions: this.fb.array([]),
    });

    this.form.valueChanges.subscribe(() => {
      this.onChange(this.toModel());
    });
  }

  get questions(): FormArray {
    return this.form.get('questions') as FormArray;
  }

  optionsArray(qi: number): FormArray {
    return this.questions.at(qi).get('options') as FormArray;
  }

  writeValue(value: QuizQuestion[] | null) {
    this.questions.clear({ emitEvent: false });
    if (value && value.length) {
      for (const q of value) this.questions.push(this.buildQuestion(q), { emitEvent: false });
    }
  }

  registerOnChange(fn: (val: QuizQuestion[]) => void) {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void) {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean) {
    this.disabled = isDisabled;
    isDisabled ? this.form.disable() : this.form.enable();
  }

  addQuestion() {
    this.questions.push(
      this.buildQuestion({
        text: '',
        questionType: 'SINGLE_CHOICE',
        orderIdx: this.questions.length,
        score: 1,
        options: [
          { text: this.i18n.t('qb.option', { n: 1 }), isCorrect: true, orderIdx: 0 },
          { text: this.i18n.t('qb.option', { n: 2 }), isCorrect: false, orderIdx: 1 },
        ],
      }),
    );
  }

  openGenerator() {
    this.generatorText = '';
    this.generatorCount = 3;
    this.generatorDifficulty = 'medium';
    this.generatorError.set('');
    this.generatorVisible = true;
  }

  canGenerate(): boolean {
    return (
      !this.generating() &&
      this.generatorText.trim().length >= 50 &&
      this.generatorCount >= 1 &&
      this.generatorCount <= 10
    );
  }

  runGeneration() {
    if (!this.canGenerate()) return;
    this.generating.set(true);
    this.generatorError.set('');
    this.assignmentsService
      .generateFromText(
        this.generatorText.trim(),
        this.generatorCount,
        this.generatorDifficulty,
        this.groupId || undefined,
      )
      .subscribe({
        next: (questions) => {
          const start = this.questions.length;
          for (let i = 0; i < questions.length; i++) {
            const q = questions[i];
            this.questions.push(
              this.buildQuestion({
                text: q.text,
                questionType: q.questionType,
                orderIdx: start + i,
                score: q.score,
                options: q.options.map((o, oi) => ({
                  text: o.text,
                  isCorrect: o.isCorrect ?? false,
                  orderIdx: oi,
                })),
              }),
            );
          }
          this.generating.set(false);
          this.generatorVisible = false;
        },
        error: (err) => {
          this.generating.set(false);
          const msg = err.error?.message;
          this.generatorError.set(
            Array.isArray(msg)
              ? msg.join(', ')
              : msg || this.i18n.t('qb.genFailed'),
          );
        },
      });
  }

  removeQuestion(qi: number) {
    this.questions.removeAt(qi);
  }

  onTypeChange(qi: number) {
    const type = this.questions.at(qi).get('questionType')?.value as QuestionType;
    const options = this.optionsArray(qi);
    if (type === 'TRUE_FALSE') {
      options.clear();
      options.push(
        this.buildOption({ text: this.i18n.t('qb.true'), isCorrect: true, orderIdx: 0 }),
      );
      options.push(
        this.buildOption({ text: this.i18n.t('qb.false'), isCorrect: false, orderIdx: 1 }),
      );
    } else if (type === 'SINGLE_CHOICE') {
      const correct = options.controls.findIndex(
        (c) => c.get('isCorrect')?.value,
      );
      if (correct < 0) options.at(0)?.get('isCorrect')?.setValue(true);
      options.controls.forEach((c, i) => {
        if (i !== correct && correct >= 0) c.get('isCorrect')?.setValue(false);
      });
    }
  }

  setExclusiveCorrect(qi: number, oi: number) {
    const options = this.optionsArray(qi);
    options.controls.forEach((c, i) => {
      c.get('isCorrect')?.setValue(i === oi);
    });
  }

  addOption(qi: number) {
    const options = this.optionsArray(qi);
    options.push(
      this.buildOption({
        text: this.i18n.t('qb.option', { n: options.length + 1 }),
        isCorrect: false,
        orderIdx: options.length,
      }),
    );
  }

  removeOption(qi: number, oi: number) {
    this.optionsArray(qi).removeAt(oi);
  }

  private buildQuestion(q: QuizQuestion): FormGroup {
    return this.fb.group({
      text: [q.text, [Validators.required]],
      questionType: [q.questionType, [Validators.required]],
      orderIdx: [q.orderIdx],
      score: [q.score, [Validators.required, Validators.min(0)]],
      options: this.fb.array(q.options.map((o) => this.buildOption(o))),
    });
  }

  private buildOption(o: { text: string; isCorrect: boolean; orderIdx: number }): FormGroup {
    return this.fb.group({
      text: [o.text, [Validators.required]],
      isCorrect: [o.isCorrect],
      orderIdx: [o.orderIdx],
    });
  }

  private toModel(): QuizQuestion[] {
    return this.questions.controls.map((q, qi) => ({
      text: q.get('text')?.value,
      questionType: q.get('questionType')?.value,
      orderIdx: qi,
      score: q.get('score')?.value,
      options: (q.get('options') as FormArray).controls.map((o, oi) => ({
        text: o.get('text')?.value,
        isCorrect: o.get('isCorrect')?.value,
        orderIdx: oi,
      })),
    }));
  }
}
