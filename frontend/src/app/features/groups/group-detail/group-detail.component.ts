import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TabViewModule } from 'primeng/tabview';
import { TableModule } from 'primeng/table';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { GroupsService } from '../../../core/services/groups.service';
import { AssignmentsService } from '../../../core/services/assignments.service';
import {
  GroupDetails,
  GroupMember,
  GroupRole,
} from '../../../core/models/group.model';
import { AssignmentSummary } from '../../../core/models/assignment.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
} from '../../../shared';

@Component({
  selector: 'app-group-detail',
  standalone: true,
  imports: [
    CommonModule,
    ButtonModule,
    CardModule,
    TabViewModule,
    TableModule,
    ConfirmDialogModule,
    ToastModule,
    PageHeaderComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  providers: [ConfirmationService, MessageService],
  template: `
    <p-toast />
    <p-confirmDialog />

    <app-loading-spinner *ngIf="loading()" />

    <ng-container *ngIf="group() as g">
      <app-page-header
        [title]="g.name"
        [subtitle]="g.description || ('groups.noDescription' | t)"
        [breadcrumbs]="breadcrumbs"
      />

      <div class="flex gap-2 mb-4 flex-wrap align-items-center">
        <app-status-badge
          [status]="g.myRole.toLowerCase()"
          [label]="roleLabel(g.myRole)"
          [severity]="roleSeverity(g.myRole)"
        />
        <!-- Group content language: read-only by design, never editable. -->
        <app-status-badge
          [status]="'lang-' + g.language.toLowerCase()"
          [label]="('lang.badge.' + g.language) | t"
          severity="secondary"
        />
        <p-button
          *ngIf="isAdminOrOwner()"
          [label]="'nav.aiReport' | t"
          icon="pi pi-sparkles"
          severity="info"
          size="small"
          (onClick)="openReports()"
        />
        <p-button
          *ngIf="g.myRole !== 'OWNER'"
          [label]="'groupDetail.leaveGroup' | t"
          severity="danger"
          icon="pi pi-sign-out"
          [outlined]="true"
          size="small"
          (onClick)="confirmLeave()"
        />
        <p-button
          *ngIf="g.myRole === 'OWNER'"
          [label]="'groupDetail.archive' | t"
          severity="danger"
          icon="pi pi-archive"
          [outlined]="true"
          size="small"
          (onClick)="confirmArchive()"
        />
      </div>

      <p-tabView>
        <p-tabPanel [header]="'groupDetail.members' | t">
          <p-table [value]="members()" styleClass="p-datatable-sm">
            <ng-template pTemplate="header">
              <tr>
                <th>{{ 'groupDetail.name' | t }}</th>
                <th>{{ 'groupDetail.email' | t }}</th>
                <th>{{ 'groupDetail.role' | t }}</th>
                <th *ngIf="canManageMembers()" style="width: 10rem;"></th>
              </tr>
            </ng-template>
            <ng-template pTemplate="body" let-m>
              <tr>
                <td>{{ m.fullName }}</td>
                <td class="text-color-secondary">{{ m.email }}</td>
                <td>
                  <app-status-badge
                    [status]="m.roleInGroup.toLowerCase()"
                    [label]="roleLabel(m.roleInGroup)"
                    [severity]="roleSeverity(m.roleInGroup)"
                  />
                </td>
                <td *ngIf="canManageMembers()">
                  <p-button
                    *ngIf="canRemove(m)"
                    icon="pi pi-times"
                    severity="danger"
                    [text]="true"
                    [rounded]="true"
                    size="small"
                    (onClick)="confirmRemove(m)"
                  />
                </td>
              </tr>
            </ng-template>
            <ng-template pTemplate="emptymessage">
              <tr>
                <td [attr.colspan]="canManageMembers() ? 4 : 3" class="text-center text-color-secondary">
                  {{ 'groupDetail.noMembers' | t }}
                </td>
              </tr>
            </ng-template>
          </p-table>
        </p-tabPanel>

        <p-tabPanel [header]="'groupDetail.assignments' | t">
          <div class="flex justify-content-end mb-3" *ngIf="isAdminOrOwner()">
            <p-button
              [label]="'groupDetail.createAssignment' | t"
              icon="pi pi-plus"
              (onClick)="createAssignment()"
            />
          </div>
          <p-table [value]="assignments()" styleClass="p-datatable-sm">
            <ng-template pTemplate="header">
              <tr>
                <th>{{ 'groupDetail.assignmentTitle' | t }}</th>
                <th>{{ 'groupDetail.type' | t }}</th>
                <th>{{ 'groupDetail.topic' | t }}</th>
                <th>{{ 'groupDetail.maxScore' | t }}</th>
                <th>{{ 'groupDetail.deadline' | t }}</th>
                <th>{{ 'groupDetail.submissions' | t }}</th>
              </tr>
            </ng-template>
            <ng-template pTemplate="body" let-a>
              <tr class="cursor-pointer" (click)="openAssignment(a.id)">
                <td>{{ a.title }}</td>
                <td>
                  <app-status-badge
                    [status]="a.type.toLowerCase()"
                    [label]="typeLabel(a.type)"
                    severity="info"
                  />
                </td>
                <td class="text-color-secondary">{{ a.topic || '—' }}</td>
                <td>{{ a.maxScore }}</td>
                <td class="text-color-secondary">
                  {{ a.dueDate ? (a.dueDate | localeDate: 'dateTime') : '—' }}
                </td>
                <td>{{ a._count?.submissions || 0 }}</td>
              </tr>
            </ng-template>
            <ng-template pTemplate="emptymessage">
              <tr>
                <td colspan="6" class="text-center text-color-secondary">
                  {{ 'groupDetail.noAssignments' | t }}
                </td>
              </tr>
            </ng-template>
          </p-table>
        </p-tabPanel>

        <p-tabPanel [header]="'groupDetail.joinCodes' | t" *ngIf="isAdminOrOwner()">
          <p-card>
            <div class="grid">
              <div class="col-12 md:col-6">
                <div class="text-color-secondary mb-1">{{ 'groupDetail.studentCode' | t }}</div>
                <div
                  class="text-2xl font-bold p-3 surface-100 border-round inline-block"
                  style="letter-spacing: 0.2em;"
                >
                  {{ g.studentCode }}
                </div>
              </div>
              <div class="col-12 md:col-6">
                <div class="text-color-secondary mb-1">{{ 'groupDetail.teacherCode' | t }}</div>
                <div
                  class="text-2xl font-bold p-3 surface-100 border-round inline-block"
                  style="letter-spacing: 0.2em;"
                >
                  {{ g.teacherCode }}
                </div>
              </div>
            </div>
            <p-button
              [label]="'groupDetail.regenerateCodes' | t"
              icon="pi pi-refresh"
              severity="warning"
              [outlined]="true"
              size="small"
              class="mt-3 inline-block"
              (onClick)="confirmRegenerate()"
            />
            <p class="text-color-secondary mt-2 mb-0 text-sm">
              {{ 'groupDetail.regenerateHint' | t }}
            </p>
          </p-card>
        </p-tabPanel>
      </p-tabView>
    </ng-container>
  `,
})
export class GroupDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly groupsService = inject(GroupsService);
  private readonly assignmentsService = inject(AssignmentsService);
  private readonly confirm = inject(ConfirmationService);
  private readonly toast = inject(MessageService);
  private readonly i18n = inject(I18nService);

  readonly group = signal<GroupDetails | null>(null);
  readonly members = signal<GroupMember[]>([]);
  readonly assignments = signal<AssignmentSummary[]>([]);
  readonly loading = signal(true);

  get breadcrumbs() {
    return [{ label: this.i18n.t('groups.title'), routerLink: '/groups' }];
  }

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.router.navigate(['/groups']);
      return;
    }
    this.load(id);
  }

  private load(id: string) {
    this.loading.set(true);
    this.groupsService.getDetails(id).subscribe({
      next: (g) => {
        this.group.set(g);
        this.loadMembers(id);
        this.loadAssignments(id);
      },
      error: () => {
        this.loading.set(false);
        this.router.navigate(['/groups']);
      },
    });
  }

  private loadMembers(id: string) {
    this.groupsService.listMembers(id).subscribe({
      next: (m) => {
        this.members.set(m);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  private loadAssignments(id: string) {
    this.assignmentsService.listByGroup(id).subscribe({
      next: (list) => this.assignments.set(list),
    });
  }

  createAssignment() {
    const g = this.group();
    if (g) this.router.navigate(['/groups', g.id, 'assignments', 'new']);
  }

  openReports() {
    const g = this.group();
    if (g) this.router.navigate(['/groups', g.id, 'reports']);
  }

  openAssignment(assignmentId: string) {
    this.router.navigate(['/assignments', assignmentId]);
  }

  typeLabel(t: string) {
    return this.i18n.t(`enum.assignmentType.${t}`);
  }

  isAdminOrOwner() {
    const r = this.group()?.myRole;
    return r === 'OWNER' || r === 'ADMIN';
  }

  canManageMembers() {
    return this.isAdminOrOwner();
  }

  canRemove(m: GroupMember) {
    const me = this.group()?.myRole;
    if (m.roleInGroup === 'OWNER') return false;
    if (m.roleInGroup === 'ADMIN') return me === 'OWNER';
    if (m.roleInGroup === 'STUDENT') return me === 'OWNER' || me === 'ADMIN';
    return false;
  }

  roleLabel(role: GroupRole) {
    return this.i18n.t(`enum.role.${role}`);
  }

  roleSeverity(role: GroupRole): 'success' | 'info' | 'warning' | 'secondary' {
    return role === 'OWNER' ? 'success' : role === 'ADMIN' ? 'info' : 'secondary';
  }

  confirmRemove(m: GroupMember) {
    const g = this.group();
    if (!g) return;
    this.confirm.confirm({
      message: this.i18n.t('groupDetail.removeConfirm', { name: m.fullName }),
      header: this.i18n.t('common.confirm'),
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.groupsService.removeMember(g.id, m.userId).subscribe({
          next: () => {
            this.toast.add({
              severity: 'success',
              summary: this.i18n.t('groupDetail.removed'),
            });
            this.loadMembers(g.id);
          },
          error: (err) =>
            this.toast.add({
              severity: 'error',
              summary: err.error?.message || this.i18n.t('common.error'),
            }),
        });
      },
    });
  }

  confirmLeave() {
    const g = this.group();
    if (!g) return;
    this.confirm.confirm({
      message: this.i18n.t('groupDetail.leaveConfirm', { name: g.name }),
      header: this.i18n.t('common.confirm'),
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.groupsService.leave(g.id).subscribe(() =>
          this.router.navigate(['/groups']),
        );
      },
    });
  }

  confirmArchive() {
    const g = this.group();
    if (!g) return;
    this.confirm.confirm({
      message: this.i18n.t('groupDetail.archiveConfirm', { name: g.name }),
      header: this.i18n.t('common.confirm'),
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.groupsService.archive(g.id).subscribe(() =>
          this.router.navigate(['/groups']),
        );
      },
    });
  }

  confirmRegenerate() {
    const g = this.group();
    if (!g) return;
    this.confirm.confirm({
      message: this.i18n.t('groupDetail.regenerateConfirm'),
      header: this.i18n.t('common.confirm'),
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.groupsService.regenerateCodes(g.id).subscribe({
          next: (codes) => {
            this.group.update((curr) =>
              curr ? { ...curr, ...codes } : curr,
            );
            this.toast.add({
              severity: 'success',
              summary: this.i18n.t('groupDetail.codesUpdated'),
            });
          },
          error: (err) =>
            this.toast.add({
              severity: 'error',
              summary: err.error?.message || this.i18n.t('common.error'),
            }),
        });
      },
    });
  }
}
