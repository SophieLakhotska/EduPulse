import { Component } from '@angular/core';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService } from 'primeng/api';

@Component({
  selector: 'app-confirm-action',
  standalone: true,
  imports: [ConfirmDialogModule],
  providers: [ConfirmationService],
  template: `<p-confirmDialog />`,
})
export class ConfirmActionComponent {}
