import { Component, effect, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { NotificationsService } from './core/services/notifications.service';
import { I18nService } from './core/i18n/i18n.service';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { NotificationsMenuComponent } from './shared';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    NotificationsMenuComponent,
    TranslatePipe,
  ],
  template: `
    <div class="app-shell">
      <header *ngIf="authService.isAuthenticated()" class="app-header">
        <div class="header-inner">
          <a routerLink="/dashboard" class="brand">
            <span class="brand-mark">
              <span class="brand-dot"></span>
            </span>
            <span class="brand-name">EduPulse</span>
          </a>

          <nav class="nav-links">
            <a routerLink="/dashboard" routerLinkActive="active" class="nav-link">
              {{ 'nav.dashboard' | t }}
            </a>
            <a routerLink="/groups" routerLinkActive="active" class="nav-link">
              {{ 'nav.groups' | t }}
            </a>
            <a
              *ngIf="isStudent()"
              routerLink="/grades"
              routerLinkActive="active"
              class="nav-link"
            >
              {{ 'nav.journal' | t }}
            </a>
            <a
              *ngIf="isStudent()"
              routerLink="/my-report"
              routerLinkActive="active"
              class="nav-link nav-link-ai"
            >
              <i class="pi pi-sparkles"></i>
              {{ 'nav.aiReport' | t }}
            </a>
          </nav>

          <div class="header-right">
            <div class="lang-switch" role="group" aria-label="Language">
              <button
                type="button"
                class="lang-btn"
                [class.active]="i18n.lang() === 'en'"
                (click)="i18n.setLang('en')"
              >
                EN
              </button>
              <button
                type="button"
                class="lang-btn"
                [class.active]="i18n.lang() === 'uk'"
                (click)="i18n.setLang('uk')"
              >
                УК
              </button>
            </div>
            <app-notifications-menu />
            <a routerLink="/profile" class="profile-link">
              <span class="avatar">{{ initials() }}</span>
              <span class="profile-name">{{ authService.user()?.fullName }}</span>
            </a>
          </div>
        </div>
      </header>

      <main class="app-main">
        <router-outlet />
      </main>
    </div>
  `,
  styles: [`
    .app-shell {
      min-height: 100vh;
    }

    .app-header {
      position: sticky;
      top: 0;
      z-index: 100;
      background: var(--surface-glass);
      backdrop-filter: saturate(180%) blur(14px);
      -webkit-backdrop-filter: saturate(180%) blur(14px);
      border-bottom: 1px solid var(--border);
    }

    .header-inner {
      max-width: var(--container-max);
      margin: 0 auto;
      padding: 0 var(--space-6);
      height: var(--header-height);
      display: flex;
      align-items: center;
      gap: var(--space-6);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-weight: 600;
      color: var(--text);
      letter-spacing: -0.02em;
    }

    .brand-mark {
      width: 28px;
      height: 28px;
      border-radius: var(--radius-md);
      background: var(--gradient-accent);
      display: grid;
      place-items: center;
      box-shadow: var(--shadow-glow-accent);
    }

    .brand-dot {
      width: 8px;
      height: 8px;
      background: white;
      border-radius: 50%;
      box-shadow: 0 0 8px white;
    }

    .brand-name {
      font-size: var(--text-md);
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: var(--space-1);
      flex: 1;
      margin-left: var(--space-4);
    }

    .nav-link {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--radius-md);
      font-size: var(--text-base);
      font-weight: 500;
      color: var(--text-2);
      transition: all var(--transition-fast);

      &:hover {
        color: var(--text);
        background: var(--bg-elevated);
      }

      &.active {
        color: var(--text);
        background: var(--bg-elevated);
      }

      i {
        font-size: 12px;
      }
    }

    .nav-link-ai {
      background: linear-gradient(135deg, rgba(99,102,241,0.06), rgba(139,92,246,0.06));
      color: var(--accent-text);

      &:hover, &.active {
        background: var(--accent-soft);
        color: var(--accent-text);
      }
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }

    .lang-switch {
      display: inline-flex;
      align-items: center;
      background: var(--bg-elevated);
      border: 1px solid var(--border);
      border-radius: var(--radius-pill);
      padding: 2px;
      gap: 2px;
    }

    .lang-btn {
      border: none;
      background: transparent;
      color: var(--text-3);
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 600;
      letter-spacing: 0.04em;
      padding: 4px 10px;
      border-radius: var(--radius-pill);
      cursor: pointer;
      transition: all var(--transition-fast);

      &:hover { color: var(--text); }

      &.active {
        background: var(--gradient-accent);
        color: white;
      }
    }

    .profile-link {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: 4px 12px 4px 4px;
      border-radius: var(--radius-pill);
      color: var(--text);
      font-weight: 500;
      font-size: var(--text-base);
      transition: background var(--transition-fast);

      &:hover {
        background: var(--bg-elevated);
      }
    }

    .avatar {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--gradient-accent);
      color: white;
      display: grid;
      place-items: center;
      font-size: var(--text-xs);
      font-weight: 600;
      letter-spacing: 0;
    }

    .profile-name {
      max-width: 160px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .app-main {
      max-width: var(--container-max);
      margin: 0 auto;
      padding: var(--space-8) var(--space-6);
    }

    @media (max-width: 768px) {
      .nav-links { display: none; }
      .profile-name { display: none; }
      .app-main { padding: var(--space-6) var(--space-4); }
    }
  `],
})
export class AppComponent {
  readonly authService = inject(AuthService);
  readonly i18n = inject(I18nService);
  private readonly notificationsService = inject(NotificationsService);

  private pollingStarted = false;

  constructor() {
    effect(() => {
      if (this.authService.isAuthenticated() && !this.pollingStarted) {
        this.notificationsService.startPolling();
        this.pollingStarted = true;
      }
    });
  }

  isStudent() {
    return this.authService.user()?.globalRole === 'STUDENT';
  }

  initials() {
    const name = this.authService.user()?.fullName || '';
    return name
      .split(' ')
      .slice(0, 2)
      .map((s) => s[0])
      .filter(Boolean)
      .join('')
      .toUpperCase() || '?';
  }
}
