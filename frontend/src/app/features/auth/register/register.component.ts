import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { FormFieldComponent } from '../../../shared';
import { GlobalRole } from '../../../core/models/user.model';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputTextModule,
    PasswordModule,
    MessageModule,
    SelectButtonModule,
    FormFieldComponent,
    TranslatePipe,
  ],
  template: `
    <div class="auth-page">
      <div class="auth-bg" aria-hidden="true">
        <div class="auth-blob auth-blob-1"></div>
        <div class="auth-blob auth-blob-2"></div>
      </div>

      <div class="auth-card">
        <div class="auth-brand">
          <span class="auth-brand-mark">
            <span class="auth-brand-dot"></span>
          </span>
          <span class="auth-brand-name">EduPulse</span>
        </div>

        <h1 class="auth-title">{{ 'auth.register.title' | t }}</h1>
        <p class="auth-subtitle">{{ 'auth.register.subtitle' | t }}</p>

        <form [formGroup]="form" (ngSubmit)="onSubmit()" class="auth-form">
          <app-form-field [label]="'auth.register.iAm' | t" [required]="true">
            <p-selectButton
              [options]="roleOptions"
              optionLabel="label"
              optionValue="value"
              formControlName="globalRole"
              [allowEmpty]="false"
            />
          </app-form-field>

          <app-form-field [label]="'auth.register.fullName' | t" fieldId="fullName" [required]="true" [error]="fullNameError()">
            <input
              pInputText
              id="fullName"
              type="text"
              formControlName="fullName"
              class="w-full"
              autocomplete="name"
              placeholder="John Smith"
            />
          </app-form-field>

          <app-form-field [label]="'auth.email' | t" fieldId="email" [required]="true" [error]="emailError()">
            <input
              pInputText
              id="email"
              type="email"
              formControlName="email"
              class="w-full"
              autocomplete="email"
              placeholder="you@example.com"
            />
          </app-form-field>

          <app-form-field [label]="'auth.password' | t" fieldId="password" [required]="true" [error]="passwordError()">
            <p-password
              id="password"
              formControlName="password"
              [toggleMask]="true"
              styleClass="w-full"
              inputStyleClass="w-full"
              [placeholder]="'auth.register.passwordPlaceholder' | t"
              [promptLabel]="'auth.register.promptLabel' | t"
              [weakLabel]="'auth.register.weak' | t"
              [mediumLabel]="'auth.register.medium' | t"
              [strongLabel]="'auth.register.strong' | t"
            />
          </app-form-field>

          <p-message
            *ngIf="errorMessage()"
            severity="error"
            [text]="errorMessage()"
            styleClass="w-full"
          />

          <p-button
            type="submit"
            [label]="'auth.register.createAccount' | t"
            [loading]="loading()"
            [disabled]="form.invalid"
            styleClass="w-full"
          />

          <div class="auth-foot">
            {{ 'auth.register.haveAccount' | t }}
            <a routerLink="/auth/login">{{ 'auth.login.signIn' | t }}</a>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .auth-page {
      min-height: calc(100vh - var(--space-16));
      display: grid;
      place-items: center;
      padding: var(--space-8) var(--space-4);
      position: relative;
      overflow: hidden;
    }

    .auth-bg {
      position: absolute;
      inset: 0;
      z-index: -1;
      overflow: hidden;
    }

    .auth-blob {
      position: absolute;
      width: 480px;
      height: 480px;
      border-radius: 50%;
      filter: blur(120px);
      opacity: 0.4;
    }

    .auth-blob-1 {
      top: -180px;
      left: -120px;
      background: var(--accent);
    }

    .auth-blob-2 {
      bottom: -180px;
      right: -120px;
      background: #8b5cf6;
    }

    .auth-card {
      width: 100%;
      max-width: 460px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      padding: var(--space-8);
      box-shadow: var(--shadow-lg);
    }

    .auth-brand {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin-bottom: var(--space-6);
    }

    .auth-brand-mark {
      width: 32px;
      height: 32px;
      border-radius: var(--radius-md);
      background: var(--gradient-accent);
      display: grid;
      place-items: center;
      box-shadow: var(--shadow-glow-accent);
    }

    .auth-brand-dot {
      width: 10px;
      height: 10px;
      background: white;
      border-radius: 50%;
    }

    .auth-brand-name {
      font-weight: 600;
      font-size: var(--text-md);
      letter-spacing: -0.02em;
    }

    .auth-title {
      font-size: var(--text-2xl);
      font-weight: 600;
      letter-spacing: -0.02em;
      margin-bottom: var(--space-2);
    }

    .auth-subtitle {
      color: var(--text-2);
      margin-bottom: var(--space-6);
    }

    .auth-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .auth-foot {
      margin-top: var(--space-3);
      text-align: center;
      color: var(--text-2);
      font-size: var(--text-sm);

      a {
        color: var(--accent);
        font-weight: 500;
        margin-left: 4px;
      }
    }
  `],
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  readonly loading = signal(false);
  readonly errorMessage = signal('');

  // Getter so the labels re-translate when the language switches.
  get roleOptions(): Array<{ label: string; value: GlobalRole }> {
    return [
      { label: this.i18n.t('enum.role.STUDENT'), value: 'STUDENT' },
      { label: this.i18n.t('enum.role.TEACHER'), value: 'TEACHER' },
    ];
  }

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    globalRole: ['STUDENT' as GlobalRole, [Validators.required]],
  });

  fullNameError() {
    const c = this.form.controls.fullName;
    if (!c.touched || c.valid) return '';
    if (c.hasError('required')) return this.i18n.t('auth.register.nameRequired');
    if (c.hasError('minlength')) return this.i18n.t('auth.register.nameMin');
    return '';
  }

  emailError() {
    const c = this.form.controls.email;
    if (!c.touched || c.valid) return '';
    if (c.hasError('required')) return this.i18n.t('auth.emailRequired');
    if (c.hasError('email')) return this.i18n.t('auth.emailInvalid');
    return '';
  }

  passwordError() {
    const c = this.form.controls.password;
    if (!c.touched || c.valid) return '';
    if (c.hasError('required')) return this.i18n.t('auth.passwordRequired');
    if (c.hasError('minlength')) return this.i18n.t('auth.register.passwordMin');
    return '';
  }

  onSubmit() {
    if (this.form.invalid) return;
    this.loading.set(true);
    this.errorMessage.set('');

    this.auth.register(this.form.getRawValue()).subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(
          err.error?.message || this.i18n.t('auth.register.failed'),
        );
      },
    });
  }
}
