import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

const PUBLIC_PATHS = ['/auth/login', '/auth/register', '/auth/refresh'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (PUBLIC_PATHS.some((p) => req.url.includes(p))) {
    return next(req);
  }

  const authService = inject(AuthService);

  if (authService.isAccessTokenStale() && authService.getRefreshToken()) {
    return authService.refresh().pipe(
      switchMap((tokens) =>
        next(withAuth(req, tokens.accessToken)).pipe(
          catchError((err) => handle401(err, req, next, authService)),
        ),
      ),
      catchError((err) => {
        authService.logout();
        return throwError(() => err);
      }),
    );
  }

  const token = authService.getAccessToken();
  return next(withAuth(req, token)).pipe(
    catchError((err) => handle401(err, req, next, authService)),
  );
};

function withAuth<T>(req: HttpRequest<T>, token: string | null): HttpRequest<T> {
  return token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;
}

function handle401(
  error: HttpErrorResponse,
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
  authService: AuthService,
): Observable<HttpEvent<unknown>> {
  if (error.status !== 401 || !authService.getRefreshToken()) {
    return throwError(() => error);
  }

  return authService.refresh().pipe(
    switchMap((tokens) => next(withAuth(req, tokens.accessToken))),
    catchError((refreshErr) => {
      authService.logout();
      return throwError(() => refreshErr);
    }),
  );
}
