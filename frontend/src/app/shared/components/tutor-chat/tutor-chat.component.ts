import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarModule } from 'primeng/sidebar';
import { ButtonModule } from 'primeng/button';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { TutorService } from '../../../core/services/tutor.service';
import { TutorMessage } from '../../../core/models/tutor.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-tutor-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    SidebarModule,
    ButtonModule,
    InputTextareaModule,
    TranslatePipe,
  ],
  template: `
    <p-sidebar
      [(visible)]="visibleInternal"
      position="right"
      [style]="{ width: '480px', maxWidth: '92vw' }"
      [showCloseIcon]="true"
      [dismissible]="true"
      [blockScroll]="false"
      styleClass="tutor-drawer"
      (onHide)="onHide()"
    >
      <ng-template pTemplate="header">
        <div class="tutor-header">
          <div class="tutor-title">
            <i class="pi pi-sparkles"></i>
            <span>{{ 'tutor.title' | t }}</span>
          </div>
          <button
            *ngIf="messages().length > 0"
            type="button"
            class="tutor-clear-btn"
            [disabled]="loading()"
            (click)="onClear()"
            [title]="'tutor.clearTitle' | t"
          >
            <i class="pi pi-trash"></i>
          </button>
        </div>
      </ng-template>

      <div class="tutor-body">
        <div class="tutor-intro" *ngIf="messages().length === 0 && !loading()">
          <i class="pi pi-info-circle"></i>
          <p>
            <strong>{{ 'tutor.introStrong' | t }}</strong>
            {{ 'tutor.introRest' | t }}
          </p>
        </div>

        <div class="tutor-messages" #scrollContainer>
          <div
            *ngFor="let m of messages()"
            class="tutor-msg"
            [class.tutor-msg-user]="m.role === 'USER'"
            [class.tutor-msg-ai]="m.role === 'ASSISTANT'"
          >
            <div class="tutor-msg-bubble">{{ m.content }}</div>
          </div>

          <div *ngIf="loading()" class="tutor-msg tutor-msg-ai">
            <div class="tutor-msg-bubble tutor-msg-typing">
              <span class="tutor-dot"></span>
              <span class="tutor-dot"></span>
              <span class="tutor-dot"></span>
            </div>
          </div>
        </div>
      </div>

      <ng-template pTemplate="footer">
        <form class="tutor-input-row" (ngSubmit)="onSend()">
          <textarea
            pInputTextarea
            [(ngModel)]="draft"
            name="draft"
            rows="2"
            [autoResize]="false"
            [placeholder]="'tutor.placeholder' | t"
            class="tutor-input"
            (keydown)="onKeydown($event)"
            [disabled]="loading()"
            maxlength="1000"
          ></textarea>
          <p-button
            type="submit"
            icon="pi pi-send"
            [disabled]="!canSend()"
            [loading]="loading()"
          />
        </form>
      </ng-template>
    </p-sidebar>
  `,
  styles: [`
    :host { display: contents; }

    .tutor-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      gap: var(--space-3);
    }

    .tutor-title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-weight: 600;
      font-size: var(--text-md);

      i { color: var(--accent); }
    }

    .tutor-clear-btn {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--text-2);
      width: 32px;
      height: 32px;
      border-radius: var(--radius-md);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: all var(--transition-fast);

      &:hover:not(:disabled) {
        background: var(--danger-soft);
        color: var(--danger-text);
        border-color: var(--danger);
      }

      &:disabled { opacity: 0.4; cursor: default; }
    }

    .tutor-body {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
    }

    .tutor-intro {
      display: flex;
      gap: var(--space-3);
      padding: var(--space-4);
      background: var(--accent-soft);
      border: 1px solid var(--accent);
      border-radius: var(--radius-md);
      color: var(--accent-text);
      font-size: var(--text-sm);
      margin-bottom: var(--space-3);

      i { font-size: 18px; flex-shrink: 0; margin-top: 2px; }
      p { margin: 0; color: inherit; line-height: 1.45; }
    }

    .tutor-messages {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      overflow-y: auto;
      flex: 1 1 auto;
      padding-right: var(--space-2);
    }

    .tutor-msg {
      display: flex;
      max-width: 100%;
    }

    .tutor-msg-user { justify-content: flex-end; }
    .tutor-msg-ai { justify-content: flex-start; }

    .tutor-msg-bubble {
      max-width: 85%;
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-lg);
      font-size: var(--text-sm);
      line-height: 1.5;
      white-space: pre-wrap;
      word-wrap: break-word;
    }

    .tutor-msg-user .tutor-msg-bubble {
      background: var(--accent);
      color: white;
      border-bottom-right-radius: var(--radius-sm);
    }

    .tutor-msg-ai .tutor-msg-bubble {
      background: var(--bg-elevated);
      color: var(--text);
      border: 1px solid var(--border);
      border-bottom-left-radius: var(--radius-sm);
    }

    .tutor-msg-typing {
      display: inline-flex;
      gap: 4px;
      padding: var(--space-3) var(--space-4);
    }

    .tutor-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--text-3);
      animation: tutor-pulse 1.2s infinite ease-in-out;

      &:nth-child(2) { animation-delay: 0.2s; }
      &:nth-child(3) { animation-delay: 0.4s; }
    }

    @keyframes tutor-pulse {
      0%, 60%, 100% { transform: scale(0.7); opacity: 0.5; }
      30% { transform: scale(1); opacity: 1; }
    }

    .tutor-input-row {
      display: flex;
      gap: var(--space-2);
      align-items: flex-end;
      width: 100%;
    }

    .tutor-input {
      flex: 1 1 auto;
      resize: none;
      font-family: var(--font-sans);
      font-size: var(--text-base);
    }
  `],
})
export class TutorChatComponent implements OnChanges {
  private readonly tutor = inject(TutorService);
  private readonly i18n = inject(I18nService);

  @Input({ required: true }) assignmentId!: string;
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @ViewChild('scrollContainer') scrollContainer?: ElementRef<HTMLDivElement>;

  readonly messages = signal<TutorMessage[]>([]);
  readonly loading = signal(false);
  readonly historyLoaded = signal(false);

  draft = '';

  get visibleInternal(): boolean {
    return this.visible;
  }
  set visibleInternal(v: boolean) {
    if (v !== this.visible) this.visibleChange.emit(v);
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['visible']?.currentValue && !this.historyLoaded()) {
      this.loadHistory();
    }
  }

  canSend(): boolean {
    return this.draft.trim().length > 0 && !this.loading();
  }

  onSend() {
    const content = this.draft.trim();
    if (!content || this.loading()) return;
    this.loading.set(true);
    this.tutor.send(this.assignmentId, content).subscribe({
      next: (res) => {
        this.messages.update((m) => [...m, res.userMsg, res.assistantMsg]);
        this.draft = '';
        this.loading.set(false);
        this.scrollToBottom();
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  onClear() {
    if (!confirm(this.i18n.t('tutor.clearConfirm'))) return;
    this.tutor.clear(this.assignmentId).subscribe({
      next: () => this.messages.set([]),
    });
  }

  onHide() {
    this.visibleChange.emit(false);
  }

  onKeydown(ev: KeyboardEvent) {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      this.onSend();
    }
  }

  private loadHistory() {
    this.tutor.list(this.assignmentId).subscribe({
      next: (list) => {
        this.messages.set(list);
        this.historyLoaded.set(true);
        this.scrollToBottom();
      },
    });
  }

  private scrollToBottom() {
    queueMicrotask(() => {
      const el = this.scrollContainer?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}
