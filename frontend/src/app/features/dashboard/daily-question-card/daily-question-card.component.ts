import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonModule } from 'primeng/button';
import { ProgressBarModule } from 'primeng/progressbar';
import { DailyQuestionService } from '../../../core/services/daily-question.service';
import { DailyQuestion } from '../../../core/models/daily-question.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-daily-question-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ButtonModule, ProgressBarModule, TranslatePipe],
  template: `
    <section class="dq-card">
      <div class="dq-head">
        <div class="dq-title">
          <i class="pi pi-bolt"></i>
          <span>{{ 'dq.title' | t }}</span>
        </div>
        <span class="dq-topic" *ngIf="question() as q">{{ q.topic }}</span>
      </div>

      <div *ngIf="loading()" class="dq-loading">
        <p-progressBar mode="indeterminate" [style]="{ height: '4px' }" />
        <p>{{ 'dq.loading' | t }}</p>
      </div>

      <div *ngIf="error()" class="dq-error">
        <i class="pi pi-info-circle"></i>
        {{ error() }}
        <button class="dq-retry" (click)="load()">{{ 'common.tryAgain' | t }}</button>
      </div>

      <ng-container *ngIf="question() as q">
        <p class="dq-question">{{ q.question }}</p>

        <div class="dq-options">
          <button
            *ngFor="let o of q.options"
            type="button"
            class="dq-option"
            [class.dq-option-correct]="answered() && o.isCorrect === true"
            [class.dq-option-wrong]="
              answered() && q.selectedOptionIdx === o.idx && !o.isCorrect
            "
            [class.dq-option-selected]="!answered() && selectedIdx() === o.idx"
            [disabled]="answered() || submitting()"
            (click)="select(o.idx)"
          >
            <span class="dq-option-letter">{{ letter(o.idx) }}</span>
            <span class="dq-option-text">{{ o.text }}</span>
            <i
              *ngIf="answered() && o.isCorrect === true"
              class="pi pi-check dq-option-icon"
            ></i>
            <i
              *ngIf="
                answered() && q.selectedOptionIdx === o.idx && !o.isCorrect
              "
              class="pi pi-times dq-option-icon"
            ></i>
          </button>
        </div>

        <div *ngIf="!answered()" class="dq-actions">
          <button
            type="button"
            class="dq-regen"
            [disabled]="submitting() || regenerating()"
            (click)="regenerate()"
          >
            <i class="pi pi-refresh"></i>
            {{ (regenerating() ? 'dq.loadingNew' : 'dq.newQuestion') | t }}
          </button>
          <p-button
            [label]="'common.submit' | t"
            icon="pi pi-send"
            [disabled]="selectedIdx() === null || submitting() || regenerating()"
            [loading]="submitting()"
            (onClick)="submit()"
          />
        </div>

        <div *ngIf="answered()" class="dq-result">
          <div class="dq-result-badge" [class.dq-correct]="q.isCorrect" [class.dq-wrong]="!q.isCorrect">
            <i [class]="q.isCorrect ? 'pi pi-check-circle' : 'pi pi-info-circle'"></i>
            {{ (q.isCorrect ? 'dq.correct' : 'dq.wrong') | t }}
          </div>
          <p *ngIf="q.explanation" class="dq-explanation">{{ q.explanation }}</p>
        </div>
      </ng-container>
    </section>
  `,
  styles: [`
    .dq-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: var(--space-5);
      position: relative;
      overflow: hidden;
    }

    .dq-card::before {
      content: '';
      position: absolute;
      top: 0; left: 0; right: 0;
      height: 2px;
      background: var(--gradient-accent);
    }

    .dq-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: var(--space-3);
      gap: var(--space-3);
    }

    .dq-title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-weight: 600;
      font-size: var(--text-md);

      i { color: var(--accent); }
    }

    .dq-topic {
      font-size: var(--text-xs);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-3);
      background: var(--bg-elevated);
      padding: 2px 10px;
      border-radius: var(--radius-pill);
    }

    .dq-loading, .dq-error {
      padding: var(--space-4) 0;
      text-align: center;
      color: var(--text-2);
    }

    .dq-error {
      color: var(--danger-text);
      i { margin-right: var(--space-2); }
    }

    .dq-retry {
      background: transparent;
      border: none;
      color: var(--accent);
      cursor: pointer;
      margin-left: var(--space-2);
      font-weight: 500;
      &:hover { color: var(--accent-hover); }
    }

    .dq-question {
      margin: 0 0 var(--space-4);
      color: var(--text);
      font-size: var(--text-md);
      line-height: 1.5;
    }

    .dq-options {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin-bottom: var(--space-4);
    }

    .dq-option {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      color: var(--text);
      font-size: var(--text-sm);
      text-align: left;
      cursor: pointer;
      transition: all var(--transition-fast);
      font-family: var(--font-sans);

      &:hover:not(:disabled) {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      &:disabled { cursor: default; }
    }

    .dq-option-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .dq-option-correct {
      border-color: var(--success);
      background: var(--success-soft);
      color: var(--success-text);
    }

    .dq-option-wrong {
      border-color: var(--danger);
      background: var(--danger-soft);
      color: var(--danger-text);
    }

    .dq-option-letter {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--bg-elevated);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 600;
      font-size: var(--text-xs);
      flex-shrink: 0;
    }

    .dq-option-correct .dq-option-letter,
    .dq-option-wrong .dq-option-letter,
    .dq-option-selected .dq-option-letter {
      background: white;
    }

    .dq-option-text { flex: 1; }
    .dq-option-icon { font-size: 16px; }

    .dq-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .dq-regen {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      background: transparent;
      border: none;
      color: var(--text-3);
      cursor: pointer;
      font-family: var(--font-sans);
      font-size: var(--text-sm);
      transition: color var(--transition-fast);

      &:hover:not(:disabled) { color: var(--accent); }
      &:disabled { cursor: default; opacity: 0.6; }
    }

    .dq-result {
      padding: var(--space-3);
      border-radius: var(--radius-md);
      background: var(--bg-elevated);
    }

    .dq-result-badge {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-weight: 600;
      margin-bottom: var(--space-2);

      &.dq-correct { color: var(--success-text); }
      &.dq-wrong { color: var(--danger-text); }
    }

    .dq-explanation {
      margin: 0;
      color: var(--text-2);
      font-size: var(--text-sm);
      line-height: 1.5;
    }
  `],
})
export class DailyQuestionCardComponent implements OnInit {
  private readonly service = inject(DailyQuestionService);
  private readonly i18n = inject(I18nService);

  readonly question = signal<DailyQuestion | null>(null);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly regenerating = signal(false);
  readonly error = signal('');
  readonly selectedIdx = signal<number | null>(null);

  readonly answered = computed(
    () => this.question()?.selectedOptionIdx !== null &&
      this.question()?.selectedOptionIdx !== undefined,
  );

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.error.set('');
    this.service.today().subscribe({
      next: (q) => {
        this.question.set(q);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          err.error?.message || this.i18n.t('dq.loadFailed'),
        );
      },
    });
  }

  select(idx: number) {
    if (this.answered()) return;
    this.selectedIdx.set(idx);
  }

  regenerate() {
    if (this.regenerating() || this.submitting()) return;
    this.regenerating.set(true);
    this.selectedIdx.set(null);
    this.service.regenerate().subscribe({
      next: (q) => {
        this.question.set(q);
        this.regenerating.set(false);
      },
      error: (err) => {
        this.regenerating.set(false);
        this.error.set(
          err.error?.message || this.i18n.t('dq.newFailed'),
        );
      },
    });
  }

  submit() {
    const idx = this.selectedIdx();
    if (idx === null) return;
    this.submitting.set(true);
    this.service.answer(idx).subscribe({
      next: (q) => {
        this.question.set(q);
        this.submitting.set(false);
      },
      error: () => this.submitting.set(false),
    });
  }

  letter(idx: number): string {
    return String.fromCharCode(65 + idx);
  }
}
