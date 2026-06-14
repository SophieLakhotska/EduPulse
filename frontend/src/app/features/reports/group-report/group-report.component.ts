import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { ProgressBarModule } from 'primeng/progressbar';
import { DialogModule } from 'primeng/dialog';
import { ReportsService } from '../../../core/services/reports.service';
import { GroupReport } from '../../../core/models/report.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleDatePipe } from '../../../core/i18n/locale-date.pipe';
import {
  PageHeaderComponent,
  LoadingSpinnerComponent,
  StatusBadgeComponent,
} from '../../../shared';
import { ReportChartComponent } from '../components/report-chart.component';

@Component({
  selector: 'app-group-report',
  standalone: true,
  imports: [
    CommonModule,
    ButtonModule,
    CardModule,
    TableModule,
    TagModule,
    MessageModule,
    ProgressBarModule,
    DialogModule,
    PageHeaderComponent,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
    ReportChartComponent,
    TranslatePipe,
    LocaleDatePipe,
  ],
  template: `
    <app-page-header
      [title]="'report.groupTitle' | t"
      [breadcrumbs]="breadcrumbs()"
    />

    <div class="mb-3 flex gap-2 align-items-center flex-wrap">
      <p-button
        [label]="'report.generate' | t"
        icon="pi pi-bolt"
        [loading]="generating()"
        (onClick)="generate()"
      />
      <p-button
        [label]="'report.history' | t"
        icon="pi pi-history"
        [outlined]="true"
        severity="secondary"
        (onClick)="loadHistory()"
      />
      <span *ngIf="report() && report()?.cacheHit" class="text-color-secondary text-sm">
        <i class="pi pi-bolt-flash mr-1"></i>{{ 'report.fromCache' | t }}
      </span>
    </div>

    <p-card *ngIf="generating()" styleClass="mb-3">
      <p-progressBar mode="indeterminate" [style]="{ height: '6px' }" />
      <p class="text-color-secondary mt-2 mb-0 text-center">
        {{ 'report.analyzing' | t }}
      </p>
    </p-card>

    <ng-container *ngIf="report() as r">
      <p-card styleClass="mb-3">
        <ng-template pTemplate="title">{{ 'report.groupSummary' | t:{ name: r.reportData.groupName } }}</ng-template>
        <div class="grid">
          <div class="col-6 md:col-3">
            <div class="text-color-secondary text-sm">{{ 'report.students' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.studentCount }}</div>
          </div>
          <div class="col-6 md:col-3">
            <div class="text-color-secondary text-sm">{{ 'report.assignments' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.assignmentCount }}</div>
          </div>
          <div class="col-6 md:col-3">
            <div class="text-color-secondary text-sm">{{ 'report.avgScore' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.avgScorePct }}%</div>
          </div>
          <div class="col-6 md:col-3">
            <div class="text-color-secondary text-sm">{{ 'report.submissionRate' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.submissionRate }}%</div>
          </div>
        </div>
      </p-card>

      <p-card *ngIf="r.llmResponse as ai" styleClass="mb-3">
        <ng-template pTemplate="title">
          <i class="pi pi-sparkles mr-2 text-primary"></i>{{ 'report.aiAnalysis' | t }}
        </ng-template>
        <p class="text-color">{{ ai.summary }}</p>

        <div *ngIf="ai.problems.length > 0" class="mb-3">
          <strong class="block mb-2">{{ 'report.problems' | t }}</strong>
          <ul class="m-0 pl-4">
            <li *ngFor="let p of ai.problems">{{ p }}</li>
          </ul>
        </div>

        <div *ngIf="ai.recommendations.length > 0">
          <strong class="block mb-2">{{ 'report.recommendations' | t }}</strong>
          <ul class="m-0 pl-4">
            <li *ngFor="let r of ai.recommendations">{{ r }}</li>
          </ul>
        </div>
      </p-card>

      <p-message
        *ngIf="!r.llmResponse"
        severity="warn"
        [text]="'report.aiUnavailable' | t"
        styleClass="w-full mb-3"
      />

      <div *ngIf="r.llmResponse?.suggestedCharts?.length">
        <app-report-chart
          *ngFor="let chart of r.llmResponse?.suggestedCharts"
          [type]="chart.type"
          [dataKey]="chart.dataKey"
          [reason]="chart.reason"
          [data]="r.reportData"
        />
      </div>

      <div *ngIf="!r.llmResponse?.suggestedCharts?.length">
        <app-report-chart
          type="bar"
          dataKey="gradeDistribution"
          [title]="'report.gradeDistribution' | t"
          [data]="r.reportData"
        />
        <app-report-chart
          type="bar"
          dataKey="topics"
          [title]="'report.avgByTopic' | t"
          [data]="r.reportData"
        />
      </div>

      <p-card *ngIf="r.reportData.laggingStudents.length > 0" styleClass="mt-3">
        <ng-template pTemplate="title">{{ 'report.lagging' | t }}</ng-template>
        <p-table [value]="r.reportData.laggingStudents" styleClass="p-datatable-sm">
          <ng-template pTemplate="header">
            <tr>
              <th>{{ 'report.student' | t }}</th>
              <th>{{ 'report.avgScore' | t }}</th>
              <th>{{ 'report.missingPct' | t }}</th>
            </tr>
          </ng-template>
          <ng-template pTemplate="body" let-s>
            <tr>
              <td>{{ s.fullName }}</td>
              <td>{{ s.avgScorePct }}%</td>
              <td>{{ s.missingPct }}%</td>
            </tr>
          </ng-template>
        </p-table>
      </p-card>
    </ng-container>

    <p-dialog
      [header]="'report.history' | t"
      [(visible)]="historyVisible"
      [modal]="true"
      [style]="{ width: '600px' }"
    >
      <p-table [value]="history()" styleClass="p-datatable-sm">
        <ng-template pTemplate="header">
          <tr>
            <th>{{ 'report.date' | t }}</th>
            <th>{{ 'report.author' | t }}</th>
            <th></th>
          </tr>
        </ng-template>
        <ng-template pTemplate="body" let-r>
          <tr>
            <td>{{ r.createdAt | localeDate: 'dateTime' }}</td>
            <td class="text-color-secondary">{{ r.generator?.fullName }}</td>
            <td>
              <p-button
                [label]="'report.open' | t"
                size="small"
                [text]="true"
                (onClick)="openHistoryItem(r)"
              />
            </td>
          </tr>
        </ng-template>
      </p-table>
    </p-dialog>
  `,
})
export class GroupReportComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly reportsService = inject(ReportsService);
  private readonly i18n = inject(I18nService);

  groupId = '';
  readonly report = signal<GroupReport | null>(null);
  readonly history = signal<GroupReport[]>([]);
  readonly generating = signal(false);
  historyVisible = false;

  ngOnInit() {
    this.groupId = this.route.snapshot.paramMap.get('groupId') || '';
  }

  breadcrumbs() {
    return [
      { label: this.i18n.t('groups.title'), routerLink: '/groups' },
      { label: this.i18n.t('aform.group'), routerLink: `/groups/${this.groupId}` },
    ];
  }

  generate() {
    this.generating.set(true);
    this.reportsService.generateGroupReport(this.groupId).subscribe({
      next: (r) => {
        this.report.set(r);
        this.generating.set(false);
      },
      error: () => this.generating.set(false),
    });
  }

  loadHistory() {
    this.reportsService.listGroupReports(this.groupId).subscribe((list) => {
      this.history.set(list);
      this.historyVisible = true;
    });
  }

  openHistoryItem(r: GroupReport) {
    this.report.set(r);
    this.historyVisible = false;
  }
}
