import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `
    <div class="loader-wrap">
      <div class="loader" aria-hidden="true">
        <span></span>
        <span></span>
        <span></span>
      </div>
      <p class="loader-message">{{ message || ('common.loading' | t) }}</p>
    </div>
  `,
  styles: [`
    .loader-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: var(--space-12) var(--space-4);
    }

    .loader {
      display: flex;
      gap: 6px;
      align-items: center;
    }

    .loader span {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      animation: pulse 1.2s infinite ease-in-out;
    }

    .loader span:nth-child(1) { animation-delay: -0.32s; }
    .loader span:nth-child(2) { animation-delay: -0.16s; }
    .loader span:nth-child(3) { animation-delay: 0s; }

    @keyframes pulse {
      0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
      40% { transform: scale(1); opacity: 1; }
    }

    .loader-message {
      margin-top: var(--space-3);
      color: var(--text-3);
      font-size: var(--text-sm);
    }
  `],
})
export class LoadingSpinnerComponent {
  // Empty -> the translated default "Loading..." is shown.
  @Input() message = '';
}
