import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-form-field',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="field mb-3">
      <label [for]="fieldId" class="block text-color font-medium mb-1">
        {{ label }}<span *ngIf="required" class="text-red-500 ml-1">*</span>
      </label>
      <ng-content />
      <small *ngIf="error" class="p-error block mt-1">{{ error }}</small>
    </div>
  `,
})
export class FormFieldComponent {
  @Input({ required: true }) label = '';
  @Input() fieldId = '';
  @Input() error = '';
  @Input() required = false;
}
