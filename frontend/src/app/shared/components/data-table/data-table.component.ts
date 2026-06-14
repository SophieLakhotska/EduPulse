import { Component, Input, ContentChildren, QueryList, TemplateRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TableModule } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { PrimeTemplate } from 'primeng/api';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-data-table',
  standalone: true,
  imports: [CommonModule, TableModule, InputTextModule, TranslatePipe],
  template: `
    <p-table
      [value]="data"
      [paginator]="paginator"
      [rows]="rows"
      [showCurrentPageReport]="paginator"
      [rowsPerPageOptions]="[10, 25, 50]"
      [currentPageReportTemplate]="'table.pageReport' | t"
      [globalFilterFields]="filterFields"
      [loading]="loading"
      styleClass="p-datatable-sm"
    >
      <ng-template pTemplate="caption" *ngIf="showSearch">
        <div class="flex justify-content-end">
          <span class="p-input-icon-left">
            <i class="pi pi-search"></i>
            <input
              pInputText
              type="text"
              [placeholder]="'common.search' | t"
              (input)="onFilter($event)"
            />
          </span>
        </div>
      </ng-template>

      <ng-content />
    </p-table>
  `,
})
export class DataTableComponent {
  @Input() data: any[] = [];
  @Input() paginator = true;
  @Input() rows = 10;
  @Input() loading = false;
  @Input() showSearch = false;
  @Input() filterFields: string[] = [];

  @ContentChildren(PrimeTemplate) templates!: QueryList<PrimeTemplate>;

  onFilter(event: Event) {
    const input = event.target as HTMLInputElement;
    // Table filtering is handled via PrimeNG's built-in mechanism
  }
}
