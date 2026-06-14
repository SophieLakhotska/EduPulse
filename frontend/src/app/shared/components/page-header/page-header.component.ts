import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MenuItem } from 'primeng/api';

@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <header class="page-header">
      <nav *ngIf="breadcrumbs.length" class="crumbs">
        <a routerLink="/" class="crumb crumb-home">
          <i class="pi pi-home"></i>
        </a>
        <ng-container *ngFor="let b of breadcrumbs">
          <span class="crumb-sep">/</span>
          <a
            *ngIf="b.routerLink; else crumbStatic"
            [routerLink]="b.routerLink"
            class="crumb"
          >{{ b.label }}</a>
          <ng-template #crumbStatic>
            <span class="crumb">{{ b.label }}</span>
          </ng-template>
        </ng-container>
      </nav>

      <div class="page-header-row">
        <div>
          <h1 class="page-title">{{ title }}</h1>
          <p *ngIf="subtitle" class="page-subtitle">{{ subtitle }}</p>
        </div>
        <div class="page-header-actions">
          <ng-content />
        </div>
      </div>
    </header>
  `,
  styles: [`
    .page-header {
      margin-bottom: var(--space-6);
    }

    .crumbs {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin-bottom: var(--space-3);
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-3);
      text-transform: lowercase;
    }

    .crumb {
      color: var(--text-3);
      transition: color var(--transition-fast);
    }

    .crumb-home {
      display: inline-flex;
      i { font-size: 12px; }
    }

    a.crumb:hover {
      color: var(--accent);
    }

    .crumb-sep {
      color: var(--border-strong);
    }

    .page-header-row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--space-4);
      flex-wrap: wrap;
    }

    .page-title {
      font-size: var(--text-2xl);
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.1;
      color: var(--text);
    }

    .page-subtitle {
      margin-top: var(--space-2);
      color: var(--text-2);
      font-size: var(--text-base);
    }

    .page-header-actions {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
  `],
})
export class PageHeaderComponent {
  @Input({ required: true }) title = '';
  @Input() subtitle = '';
  @Input() breadcrumbs: MenuItem[] = [];
}
