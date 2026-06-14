import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TagModule } from 'primeng/tag';
import { GroupsService } from '../../../core/services/groups.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  GroupSummary,
  GroupRole,
  GroupLanguage,
} from '../../../core/models/group.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  PageHeaderComponent,
  FormFieldComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
} from '../../../shared';

// Language names are proper nouns — identical in both UI languages.
const LANGUAGE_OPTIONS: Array<{ label: string; value: GroupLanguage }> = [
  { label: 'English', value: 'EN' },
  { label: 'Українська', value: 'UK' },
];

@Component({
  selector: 'app-group-list',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    DialogModule,
    InputTextModule,
    InputTextareaModule,
    MessageModule,
    SelectButtonModule,
    TagModule,
    PageHeaderComponent,
    FormFieldComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    TranslatePipe,
  ],
  template: `
    <app-page-header
      [title]="'groups.title' | t"
      [subtitle]="subtitle()"
    >
    </app-page-header>

    <div class="flex gap-2 mb-4">
      <p-button
        *ngIf="isTeacher()"
        [label]="'groups.createGroup' | t"
        icon="pi pi-plus"
        (onClick)="openCreateDialog()"
      />
      <p-button
        [label]="'groups.joinWithCode' | t"
        icon="pi pi-sign-in"
        severity="secondary"
        (onClick)="openJoinDialog()"
      />
    </div>

    <app-loading-spinner *ngIf="loading()" [message]="'groups.loading' | t" />

    <div *ngIf="!loading() && groups().length === 0" class="text-center p-6 text-color-secondary">
      {{ 'groups.empty' | t }}
    </div>

    <div class="grid">
      <div *ngFor="let g of groups()" class="col-12 md:col-6 lg:col-4">
        <p-card [header]="g.name" styleClass="h-full cursor-pointer"
                (click)="openGroup(g.id)">
          <ng-template pTemplate="subtitle">
            <div class="flex align-items-center gap-2">
              <app-status-badge
                [status]="g.myRole.toLowerCase()"
                [label]="roleLabel(g.myRole)"
                [severity]="roleSeverity(g.myRole)"
              />
              <app-status-badge
                [status]="'lang-' + g.language.toLowerCase()"
                [label]="('lang.badge.' + g.language) | t"
                severity="secondary"
              />
              <span class="text-color-secondary text-sm">
                <i class="pi pi-users mr-1"></i>{{ g.memberCount }}
              </span>
            </div>
          </ng-template>
          <p class="text-color-secondary m-0">
            {{ g.description || ('groups.noDescription' | t) }}
          </p>
        </p-card>
      </div>
    </div>

    <!-- Create dialog -->
    <p-dialog
      [header]="'groups.create.title' | t"
      [(visible)]="createVisible"
      [modal]="true"
      [style]="{ width: '480px' }"
      [draggable]="false"
    >
      <form [formGroup]="createForm" (ngSubmit)="onCreate()">
        <app-form-field [label]="'groups.create.name' | t" fieldId="g-name" [required]="true">
          <input pInputText id="g-name" type="text" formControlName="name" class="w-full" />
        </app-form-field>

        <app-form-field [label]="'groups.create.description' | t" fieldId="g-desc">
          <textarea
            pInputTextarea
            id="g-desc"
            formControlName="description"
            rows="3"
            class="w-full"
          ></textarea>
        </app-form-field>

        <app-form-field [label]="'groups.create.language' | t" fieldId="g-lang" [required]="true">
          <p-selectButton
            [options]="languageOptions"
            optionLabel="label"
            optionValue="value"
            formControlName="language"
            [allowEmpty]="false"
          />
          <small class="block mt-1 text-color-secondary">
            <i class="pi pi-lock mr-1" style="font-size: 11px"></i>
            {{ 'groups.create.languageHint' | t }}
          </small>
        </app-form-field>

        <p-message
          *ngIf="createError()"
          severity="error"
          [text]="createError()"
          styleClass="w-full mb-2"
        />

        <div class="flex justify-content-end gap-2">
          <p-button
            type="button"
            [label]="'common.cancel' | t"
            severity="secondary"
            (onClick)="createVisible = false"
          />
          <p-button
            type="submit"
            [label]="'common.create' | t"
            [loading]="creating()"
            [disabled]="createForm.invalid"
          />
        </div>
      </form>
    </p-dialog>

    <!-- Join dialog -->
    <p-dialog
      [header]="'groups.joinWithCode' | t"
      [(visible)]="joinVisible"
      [modal]="true"
      [style]="{ width: '420px' }"
      [draggable]="false"
    >
      <form [formGroup]="joinForm" (ngSubmit)="onJoin()">
        <app-form-field [label]="'groups.join.code' | t" fieldId="j-code" [required]="true">
          <input
            pInputText
            id="j-code"
            type="text"
            formControlName="code"
            class="w-full font-bold"
            style="letter-spacing: 0.2em; text-transform: uppercase;"
          />
        </app-form-field>

        <p-message
          *ngIf="joinError()"
          severity="error"
          [text]="joinError()"
          styleClass="w-full mb-2"
        />

        <div class="flex justify-content-end gap-2">
          <p-button
            type="button"
            [label]="'common.cancel' | t"
            severity="secondary"
            (onClick)="joinVisible = false"
          />
          <p-button
            type="submit"
            [label]="'groups.join.join' | t"
            [loading]="joining()"
            [disabled]="joinForm.invalid"
          />
        </div>
      </form>
    </p-dialog>
  `,
})
export class GroupListComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly groupsService = inject(GroupsService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  readonly groups = signal<GroupSummary[]>([]);
  readonly loading = signal(false);
  readonly languageOptions = LANGUAGE_OPTIONS;

  createVisible = false;
  joinVisible = false;
  readonly creating = signal(false);
  readonly joining = signal(false);
  readonly createError = signal('');
  readonly joinError = signal('');

  readonly createForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    description: [''],
    language: ['EN' as GroupLanguage, [Validators.required]],
  });

  readonly joinForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.minLength(6)]],
  });

  ngOnInit() {
    this.refresh();
  }

  subtitle() {
    return this.i18n.t(
      this.isTeacher() ? 'groups.subtitle.teacher' : 'groups.subtitle.student',
    );
  }

  isTeacher() {
    return this.authService.user()?.globalRole === 'TEACHER';
  }

  refresh() {
    this.loading.set(true);
    this.groupsService.list().subscribe({
      next: (g) => {
        this.groups.set(g);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  openCreateDialog() {
    this.createForm.reset({ name: '', description: '', language: 'EN' });
    this.createError.set('');
    this.createVisible = true;
  }

  openJoinDialog() {
    this.joinForm.reset({ code: '' });
    this.joinError.set('');
    this.joinVisible = true;
  }

  openGroup(id: string) {
    this.router.navigate(['/groups', id]);
  }

  onCreate() {
    if (this.createForm.invalid) return;
    this.creating.set(true);
    this.createError.set('');
    const v = this.createForm.getRawValue();
    this.groupsService
      .create({
        name: v.name,
        description: v.description || undefined,
        language: v.language,
      })
      .subscribe({
        next: () => {
          this.creating.set(false);
          this.createVisible = false;
          this.refresh();
        },
        error: (err) => {
          this.creating.set(false);
          this.createError.set(
            err.error?.message || this.i18n.t('groups.create.failed'),
          );
        },
      });
  }

  onJoin() {
    if (this.joinForm.invalid) return;
    this.joining.set(true);
    this.joinError.set('');
    this.groupsService
      .joinByCode(this.joinForm.controls.code.value.toUpperCase())
      .subscribe({
        next: () => {
          this.joining.set(false);
          this.joinVisible = false;
          this.refresh();
        },
        error: (err) => {
          this.joining.set(false);
          this.joinError.set(
            err.error?.message || this.i18n.t('groups.join.failed'),
          );
        },
      });
  }

  roleLabel(role: GroupRole) {
    return this.i18n.t(`enum.role.${role}`);
  }

  roleSeverity(role: GroupRole): 'success' | 'info' | 'warning' | 'secondary' {
    return role === 'OWNER' ? 'success' : role === 'ADMIN' ? 'info' : 'secondary';
  }
}
