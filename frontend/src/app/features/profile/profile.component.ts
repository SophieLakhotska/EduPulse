import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { CardModule } from 'primeng/card';
import { MessageModule } from 'primeng/message';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { User } from '../../core/models/user.model';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PageHeaderComponent, FormFieldComponent } from '../../shared';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    CardModule,
    MessageModule,
    PageHeaderComponent,
    FormFieldComponent,
    TranslatePipe,
  ],
  template: `
    <app-page-header [title]="'profile.title' | t" [subtitle]="'profile.subtitle' | t" />

    <p-card styleClass="w-full" [style]="{ maxWidth: '600px' }">
      <form [formGroup]="form" (ngSubmit)="onSubmit()">
        <app-form-field [label]="'profile.fullName' | t" fieldId="fullName" [required]="true">
          <input
            pInputText
            id="fullName"
            type="text"
            formControlName="fullName"
            class="w-full"
          />
        </app-form-field>

        <app-form-field [label]="'profile.email' | t">
          <input
            pInputText
            type="email"
            [value]="user()?.email || ''"
            class="w-full"
            disabled
          />
        </app-form-field>

        <app-form-field [label]="'profile.role' | t">
          <input
            pInputText
            type="text"
            [value]="roleLabel()"
            class="w-full"
            disabled
          />
        </app-form-field>

        <p-message
          *ngIf="successMessage()"
          severity="success"
          [text]="successMessage()"
          styleClass="w-full mb-3"
        />
        <p-message
          *ngIf="errorMessage()"
          severity="error"
          [text]="errorMessage()"
          styleClass="w-full mb-3"
        />

        <div class="flex gap-2">
          <p-button
            type="submit"
            [label]="'common.save' | t"
            [loading]="saving()"
            [disabled]="form.invalid || form.pristine"
          />
          <p-button
            type="button"
            [label]="'nav.signOut' | t"
            severity="secondary"
            (onClick)="logout()"
          />
        </div>
      </form>
    </p-card>
  `,
})
export class ProfileComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly i18n = inject(I18nService);

  readonly user = this.authService.user;
  readonly saving = signal(false);
  readonly successMessage = signal('');
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
  });

  ngOnInit() {
    const currentUser = this.user();
    if (currentUser) {
      this.form.patchValue({ fullName: currentUser.fullName });
    } else {
      this.authService.fetchProfile().subscribe((u) => {
        this.form.patchValue({ fullName: u.fullName });
      });
    }
  }

  roleLabel(): string {
    const role = this.user()?.globalRole;
    if (role !== 'TEACHER' && role !== 'STUDENT') return '';
    return this.i18n.t(`enum.role.${role}`);
  }

  onSubmit() {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.successMessage.set('');
    this.errorMessage.set('');

    this.http
      .patch<User>(`${environment.apiUrl}/users/me`, this.form.getRawValue())
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.successMessage.set(this.i18n.t('profile.saved'));
          this.authService.fetchProfile().subscribe();
          this.form.markAsPristine();
        },
        error: (err) => {
          this.saving.set(false);
          this.errorMessage.set(
            err.error?.message || this.i18n.t('profile.saveFailed'),
          );
        },
      });
  }

  logout() {
    this.authService.logout();
  }
}
