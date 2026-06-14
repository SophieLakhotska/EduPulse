import { Component, Input, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

type BadgeVariant = 'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'accent';

interface StatusInfo {
  label: string;
  variant: BadgeVariant;
  icon?: string;
}

const STATUS_MAP: Record<string, StatusInfo> = {
  graded: { label: 'Graded', variant: 'success', icon: 'pi-check-circle' },
  pending: { label: 'Pending', variant: 'warning', icon: 'pi-clock' },
  late: { label: 'Late', variant: 'danger', icon: 'pi-exclamation-triangle' },
  submitted: { label: 'Submitted', variant: 'info', icon: 'pi-send' },
  not_submitted: { label: 'Not submitted', variant: 'secondary' },
  active: { label: 'Active', variant: 'success' },
  archived: { label: 'Archived', variant: 'secondary' },
  owner: { label: 'Owner', variant: 'accent', icon: 'pi-crown' },
  admin: { label: 'Teacher', variant: 'info' },
  student: { label: 'Student', variant: 'secondary' },
  text: { label: 'Text', variant: 'info', icon: 'pi-align-left' },
  file: { label: 'File', variant: 'info', icon: 'pi-file' },
  quiz: { label: 'Quiz', variant: 'info', icon: 'pi-question-circle' },
};

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="status" [attr.data-variant]="effectiveVariant()">
      <i *ngIf="effectiveIcon() && showIcon" class="pi" [ngClass]="effectiveIcon()"></i>
      <span class="dot" *ngIf="!effectiveIcon() || !showIcon"></span>
      <span>{{ effectiveLabel() }}</span>
    </span>
  `,
  styles: [`
    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px 3px 8px;
      border-radius: var(--radius-pill);
      font-size: var(--text-xs);
      font-weight: 500;
      letter-spacing: 0;
      line-height: 1.4;
      white-space: nowrap;
      border: 1px solid transparent;

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        flex-shrink: 0;
        box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 18%, transparent);
      }

      i {
        font-size: 11px;
      }
    }

    .status[data-variant="success"] {
      background: var(--success-soft);
      color: var(--success-text);
    }

    .status[data-variant="info"] {
      background: var(--info-soft);
      color: var(--info-text);
    }

    .status[data-variant="warning"] {
      background: var(--warning-soft);
      color: var(--warning-text);
    }

    .status[data-variant="danger"] {
      background: var(--danger-soft);
      color: var(--danger-text);
    }

    .status[data-variant="secondary"] {
      background: var(--bg-elevated);
      color: var(--text-2);
    }

    .status[data-variant="accent"] {
      background: var(--accent-soft);
      color: var(--accent-text);
    }
  `],
})
export class StatusBadgeComponent {
  @Input({ required: true }) status = '';
  @Input() label = '';
  @Input() severity: BadgeVariant | null = null;
  @Input() showIcon = true;

  effectiveLabel() {
    return this.label || STATUS_MAP[this.status]?.label || this.status;
  }

  effectiveVariant(): BadgeVariant {
    return this.severity || STATUS_MAP[this.status]?.variant || 'secondary';
  }

  effectiveIcon(): string | null {
    const icon = STATUS_MAP[this.status]?.icon;
    return icon ? icon : null;
  }
}
