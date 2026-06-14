import { Routes } from '@angular/router';

export const GROUPS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./group-list/group-list.component').then(
        (m) => m.GroupListComponent,
      ),
  },
  {
    path: ':groupId/assignments/new',
    loadComponent: () =>
      import('../assignments/assignment-form/assignment-form.component').then(
        (m) => m.AssignmentFormComponent,
      ),
  },
  {
    path: ':groupId/assignments/:assignmentId/edit',
    loadComponent: () =>
      import('../assignments/assignment-form/assignment-form.component').then(
        (m) => m.AssignmentFormComponent,
      ),
  },
  {
    path: ':id',
    loadComponent: () =>
      import('./group-detail/group-detail.component').then(
        (m) => m.GroupDetailComponent,
      ),
  },
];
