import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DropdownModule } from 'primeng/dropdown';
import { MessageModule } from 'primeng/message';
import { ProgressBarModule } from 'primeng/progressbar';
import { ReportsService } from '../../../core/services/reports.service';
import { GroupsService } from '../../../core/services/groups.service';
import { StudentReport } from '../../../core/models/report.model';
import { GroupSummary } from '../../../core/models/group.model';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { PageHeaderComponent } from '../../../shared';
import { ReportChartComponent } from '../components/report-chart.component';

@Component({
  selector: 'app-student-report',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    CardModule,
    DropdownModule,
    MessageModule,
    ProgressBarModule,
    PageHeaderComponent,
    ReportChartComponent,
    TranslatePipe,
  ],
  template: `
    <app-page-header
      [title]="'report.myTitle' | t"
      [subtitle]="'report.mySubtitle' | t"
    />

    <div class="mb-3 flex gap-2 align-items-center flex-wrap">
      <p-dropdown
        [options]="groupOptions()"
        [(ngModel)]="selectedGroup"
        optionLabel="label"
        optionValue="value"
        [placeholder]="'report.allGroups' | t"
        [showClear]="true"
        styleClass="w-15rem"
      />
      <p-button
        [label]="'report.myGenerate' | t"
        icon="pi pi-bolt"
        [loading]="generating()"
        (onClick)="generate()"
      />
    </div>

    <p-card *ngIf="generating()" styleClass="mb-3">
      <p-progressBar mode="indeterminate" [style]="{ height: '6px' }" />
      <p class="text-color-secondary mt-2 mb-0 text-center">
        {{ 'report.myAnalyzing' | t }}
      </p>
    </p-card>

    <ng-container *ngIf="report() as r">
      <p-card styleClass="mb-3">
        <ng-template pTemplate="title">{{ 'report.mySummary' | t }}</ng-template>
        <div class="grid">
          <div class="col-6 md:col-4">
            <div class="text-color-secondary text-sm">{{ 'report.mySubmitted' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.submissionCount }}</div>
          </div>
          <div class="col-6 md:col-4">
            <div class="text-color-secondary text-sm">{{ 'report.myGraded' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.gradedCount }}</div>
          </div>
          <div class="col-12 md:col-4">
            <div class="text-color-secondary text-sm">{{ 'report.avgScore' | t }}</div>
            <div class="text-2xl font-bold">{{ r.reportData.avgScorePct }}%</div>
          </div>
        </div>
      </p-card>

      <p-card *ngIf="r.llmResponse as ai" styleClass="mb-3">
        <ng-template pTemplate="title">
          <i class="pi pi-sparkles mr-2 text-primary"></i>{{ 'report.myAnalysis' | t }}
        </ng-template>
        <p class="text-color">{{ ai.summary }}</p>

        <div *ngIf="ai.problems.length > 0" class="mb-3">
          <strong class="block mb-2">{{ 'report.myProblems' | t }}</strong>
          <ul class="m-0 pl-4">
            <li *ngFor="let p of ai.problems">{{ p }}</li>
          </ul>
        </div>

        <div *ngIf="ai.recommendations.length > 0">
          <strong class="block mb-2">{{ 'report.recommendations' | t }}</strong>
          <ul class="m-0 pl-4">
            <li *ngFor="let rec of ai.recommendations">{{ rec }}</li>
          </ul>
        </div>
      </p-card>

      <p-message
        *ngIf="!r.llmResponse"
        severity="warn"
        [text]="'report.aiUnavailable' | t"
        styleClass="w-full mb-3"
      />

      <app-report-chart
        *ngIf="r.reportData.topics.length > 0"
        type="bar"
        dataKey="topics"
        [title]="'report.myAvgByTopic' | t"
        [data]="r.reportData"
      />
    </ng-container>
  `,
})
export class StudentReportComponent implements OnInit {
  private readonly reportsService = inject(ReportsService);
  private readonly groupsService = inject(GroupsService);

  readonly groups = signal<GroupSummary[]>([]);
  readonly report = signal<StudentReport | null>(null);
  readonly generating = signal(false);

  selectedGroup: string | null = null;

  groupOptions() {
    return this.groups().map((g) => ({ label: g.name, value: g.id }));
  }

  ngOnInit() {
    this.groupsService.list().subscribe((g) => this.groups.set(g));
  }

  generate() {
    this.generating.set(true);
    this.reportsService
      .generateStudentReport(this.selectedGroup || undefined)
      .subscribe({
        next: (r) => {
          this.report.set(r);
          this.generating.set(false);
        },
        error: () => this.generating.set(false),
      });
  }
}
