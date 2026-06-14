import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'auth',
    canActivate: [guestGuard],
    loadChildren: () =>
      import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadChildren: () =>
      import('./features/dashboard/dashboard.routes').then(
        (m) => m.DASHBOARD_ROUTES,
      ),
  },
  {
    path: 'groups',
    canActivate: [authGuard],
    loadChildren: () =>
      import('./features/groups/groups.routes').then((m) => m.GROUPS_ROUTES),
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/profile/profile.component').then(
        (m) => m.ProfileComponent,
      ),
  },
  {
    path: 'assignments/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/assignments/assignment-detail/assignment-detail.component').then(
        (m) => m.AssignmentDetailComponent,
      ),
  },
  {
    path: 'assignments/:id/submit',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/submissions/submit/submit.component').then(
        (m) => m.SubmitComponent,
      ),
  },
  {
    path: 'assignments/:id/review',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/submissions/review-list/review-list.component').then(
        (m) => m.ReviewListComponent,
      ),
  },
  {
    path: 'grades',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/grades-journal/grades-journal.component').then(
        (m) => m.GradesJournalComponent,
      ),
  },
  {
    path: 'groups/:groupId/reports',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/reports/group-report/group-report.component').then(
        (m) => m.GroupReportComponent,
      ),
  },
  {
    path: 'my-report',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/reports/student-report/student-report.component').then(
        (m) => m.StudentReportComponent,
      ),
  },
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: '**', redirectTo: 'dashboard' },
];
