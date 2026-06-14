import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData, ChartType as ChartJsType } from 'chart.js';
import 'chart.js/auto';
import { CardModule } from 'primeng/card';
import {
  ChartType,
  GroupReportData,
  StudentReportData,
} from '../../../core/models/report.model';

const SUPPORTED_KEYS = new Set([
  'gradeDistribution',
  'topics',
  'assignmentStats',
]);

@Component({
  selector: 'app-report-chart',
  standalone: true,
  imports: [CommonModule, BaseChartDirective, CardModule],
  template: `
    <p-card *ngIf="chartData && hasPoints" styleClass="mb-3">
      <ng-template pTemplate="title">{{ title }}</ng-template>
      <div style="position: relative; height: 320px;">
        <canvas
          baseChart
          [data]="chartData"
          [type]="chartJsType"
          [options]="chartOptions"
        ></canvas>
      </div>
      <p *ngIf="reason" class="text-color-secondary text-sm mt-2 mb-0">
        <i class="pi pi-info-circle mr-1"></i>{{ reason }}
      </p>
    </p-card>
  `,
})
export class ReportChartComponent implements OnChanges {
  @Input({ required: true }) type!: ChartType;
  @Input({ required: true }) dataKey!: string;
  @Input() reason = '';
  @Input() title = '';
  @Input() data: GroupReportData | StudentReportData | null = null;

  chartData: ChartData<'bar' | 'pie' | 'doughnut' | 'line'> | null = null;
  chartJsType: ChartJsType = 'bar';
  hasPoints = false;
  chartOptions: ChartConfiguration['options'] = {
    responsive: true,
    maintainAspectRatio: false,
  };

  ngOnChanges() {
    if (!this.data || !SUPPORTED_KEYS.has(this.dataKey)) {
      this.chartData = null;
      this.hasPoints = false;
      return;
    }

    this.chartJsType = this.mapType(this.type);
    const built = this.buildData(this.dataKey, this.data);
    this.chartData = built.data;
    this.hasPoints = (built.data.labels?.length ?? 0) > 0;
    if (!this.title) this.title = built.title;
  }

  private mapType(t: ChartType): ChartJsType {
    if (t === 'donut') return 'doughnut';
    if (t === 'heatmap') return 'bar';
    return t as ChartJsType;
  }

  private buildData(key: string, data: GroupReportData | StudentReportData) {
    if (key === 'gradeDistribution' && 'gradeDistribution' in data) {
      return {
        title: this.title || 'Grade distribution',
        data: {
          labels: data.gradeDistribution.map((b) => b.bucket),
          datasets: [
            {
              label: 'Count',
              data: data.gradeDistribution.map((b) => b.count),
              backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6', '#10b981'],
            },
          ],
        } as ChartData<'bar' | 'pie' | 'doughnut'>,
      };
    }

    if (key === 'topics') {
      const topics = data.topics || [];
      return {
        title: this.title || 'Average score by topic',
        data: {
          labels: topics.map((t) => t.topic),
          datasets: [
            {
              label: 'Average score, %',
              data: topics.map((t) => t.avgScorePct),
              backgroundColor: topics.map((t) =>
                t.avgScorePct < 60 ? '#ef4444' : t.avgScorePct < 75 ? '#f59e0b' : '#10b981',
              ),
            },
          ],
        } as ChartData<'bar' | 'pie' | 'doughnut'>,
      };
    }

    if (key === 'assignmentStats' && 'assignmentStats' in data) {
      const stats = data.assignmentStats;
      return {
        title: this.title || 'Average score by assignment',
        data: {
          labels: stats.map((a) => a.title),
          datasets: [
            {
              label: 'Average score, %',
              data: stats.map((a) => a.avgScorePct),
              backgroundColor: '#3b82f6',
            },
          ],
        } as ChartData<'bar' | 'line'>,
      };
    }

    return {
      title: this.title || key,
      data: { labels: [], datasets: [] } as ChartData<'bar'>,
    };
  }
}
