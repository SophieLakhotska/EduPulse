import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { DropdownModule } from 'primeng/dropdown';
import { SubmissionsService } from '../../core/services/submissions.service';
import { GroupsService } from '../../core/services/groups.service';
import { MyGradeEntry } from '../../core/models/submission.model';
import { GroupSummary } from '../../core/models/group.model';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
} from '../../shared';

@Component({
  selector: 'app-grades-journal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CardModule,
    TableModule,
    DropdownModule,
    PageHeaderComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  template: `
    <app-page-header [title]="'journal.title' | t" [subtitle]="'journal.subtitle' | t" />

    <div class="mb-3" style="max-width: 320px;">
      <p-dropdown
        [options]="groupOptions()"
        [(ngModel)]="selectedGroup"
        (onChange)="refresh()"
        optionLabel="label"
        optionValue="value"
        styleClass="w-full"
        [placeholder]="'journal.allGroups' | t"
        [showClear]="true"
      />
    </div>

    <app-loading-spinner *ngIf="loading()" />

    <p-table [value]="entries()" styleClass="p-datatable-sm" *ngIf="!loading()">
      <ng-template pTemplate="header">
        <tr>
          <th>{{ 'journal.assignment' | t }}</th>
          <th>{{ 'journal.group' | t }}</th>
          <th>{{ 'journal.type' | t }}</th>
          <th>{{ 'journal.topic' | t }}</th>
          <th>{{ 'journal.score' | t }}</th>
          <th>{{ 'journal.submitted' | t }}</th>
          <th>{{ 'journal.status' | t }}</th>
        </tr>
      </ng-template>
      <ng-template pTemplate="body" let-e>
        <tr>
          <td>{{ e.assignment.title }}</td>
          <td class="text-color-secondary">{{ e.assignment.group.name }}</td>
          <td>
            <app-status-badge
              [status]="e.assignment.type.toLowerCase()"
              [label]="typeLabel(e.assignment.type)"
              severity="info"
            />
          </td>
          <td class="text-color-secondary">{{ e.assignment.topic || '—' }}</td>
          <td>
            <strong *ngIf="e.grade">{{ e.grade.score }} / {{ e.assignment.maxScore }}</strong>
            <span *ngIf="!e.grade" class="text-color-secondary">{{ 'journal.notGraded' | t }}</span>
          </td>
          <td class="text-color-secondary">{{ e.submittedAt | localeDate: 'dateTime' }}</td>
          <td>
            <app-status-badge
              *ngIf="e.isLate"
              status="late"
              [label]="'journal.late' | t"
              severity="danger"
            />
            <app-status-badge
              *ngIf="e.grade && !e.isLate"
              status="graded"
              [label]="'journal.graded' | t"
              severity="success"
            />
            <app-status-badge
              *ngIf="!e.grade && !e.isLate"
              status="pending"
              [label]="'journal.pending' | t"
              severity="warning"
            />
          </td>
        </tr>
      </ng-template>
      <ng-template pTemplate="emptymessage">
        <tr>
          <td colspan="7" class="text-center text-color-secondary">
            {{ 'journal.empty' | t }}
          </td>
        </tr>
      </ng-template>
    </p-table>
  `,
})
export class GradesJournalComponent implements OnInit {
  private readonly submissionsService = inject(SubmissionsService);
  private readonly groupsService = inject(GroupsService);
  private readonly i18n = inject(I18nService);

  readonly entries = signal<MyGradeEntry[]>([]);
  readonly groups = signal<GroupSummary[]>([]);
  readonly loading = signal(true);

  selectedGroup: string | null = null;

  groupOptions() {
    return this.groups().map((g) => ({ label: g.name, value: g.id }));
  }

  ngOnInit() {
    this.groupsService.list().subscribe((g) => this.groups.set(g));
    this.refresh();
  }

  refresh() {
    this.loading.set(true);
    this.submissionsService
      .listMyGrades(this.selectedGroup || undefined)
      .subscribe({
        next: (list) => {
          this.entries.set(list);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  typeLabel(t: string) {
    return this.i18n.t(`enum.assignmentType.${t}`);
  }
}
