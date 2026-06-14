import {
  Injectable,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  firstValueFrom,
  of,
  shareReplay,
  tap,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthTokens, GlobalRole, User } from '../models/user.model';

const ACCESS_KEY = 'edupulse.access_token';
const REFRESH_KEY = 'edupulse.refresh_token';
const REFRESH_SAFETY_MS = 30_000;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly currentUser = signal<User | null>(null);
  private readonly ready = signal(false);
  private refresh$: Observable<AuthTokens> | null = null;

  readonly user = this.currentUser.asReadonly();
  readonly isReady = this.ready.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUser() !== null);

  async bootstrap(): Promise<void> {
    const access = this.getAccessToken();
    const refresh = this.getRefreshToken();

    if (!access && !refresh) {
      this.ready.set(true);
      return;
    }

    if (this.isExpired(access) && refresh && !this.isExpired(refresh)) {
      try {
        await firstValueFrom(this.runRefresh());
      } catch {
        this.clearTokens();
        this.ready.set(true);
        return;
      }
    }

    try {
      await firstValueFrom(this.fetchProfile());
    } catch {
      this.clearTokens();
    } finally {
      this.ready.set(true);
    }
  }

  register(payload: {
    email: string;
    password: string;
    fullName: string;
    globalRole: GlobalRole;
  }): Observable<User> {
    return this.http
      .post<AuthTokens>(`${environment.apiUrl}/auth/register`, payload)
      .pipe(
        tap((tokens) => this.storeTokens(tokens)),
        switchToProfile(this),
      );
  }

  login(payload: { email: string; password: string }): Observable<User> {
    return this.http
      .post<AuthTokens>(`${environment.apiUrl}/auth/login`, payload)
      .pipe(
        tap((tokens) => this.storeTokens(tokens)),
        switchToProfile(this),
      );
  }

  logout() {
    this.clearTokens();
    void this.router.navigate(['/auth/login']);
  }

  refresh(): Observable<AuthTokens> {
    return this.runRefresh();
  }

  fetchProfile(): Observable<User> {
    return this.http
      .get<User>(`${environment.apiUrl}/users/me`)
      .pipe(tap((user) => this.currentUser.set(user)));
  }

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  }

  isAccessTokenStale(): boolean {
    return this.isExpired(this.getAccessToken());
  }

  private runRefresh(): Observable<AuthTokens> {
    if (this.refresh$) return this.refresh$;

    const refreshToken = this.getRefreshToken();
    if (!refreshToken || this.isExpired(refreshToken)) {
      return new Observable<AuthTokens>((sub) => {
        sub.error(new Error('No valid refresh token'));
      });
    }

    this.refresh$ = this.http
      .post<AuthTokens>(`${environment.apiUrl}/auth/refresh`, { refreshToken })
      .pipe(
        tap((tokens) => this.storeTokens(tokens)),
        catchError((err) => {
          this.clearTokens();
          throw err;
        }),
        finalize(() => {
          this.refresh$ = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

    return this.refresh$;
  }

  private storeTokens(tokens: AuthTokens) {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  }

  private clearTokens() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    this.currentUser.set(null);
  }

  private isExpired(token: string | null): boolean {
    if (!token) return true;
    const payload = decodeJwtPayload(token);
    if (!payload || typeof payload.exp !== 'number') return true;
    return Date.now() >= payload.exp * 1000 - REFRESH_SAFETY_MS;
  }
}

function switchToProfile(self: AuthService) {
  return (source: Observable<AuthTokens>): Observable<User> =>
    new Observable<User>((subscriber) => {
      const inner = source.subscribe({
        next: () => {
          self
            .fetchProfile()
            .pipe(catchError(() => of(null)))
            .subscribe({
              next: (user) => {
                if (user) subscriber.next(user);
                else subscriber.error(new Error('Profile fetch failed'));
                subscriber.complete();
              },
              error: (err) => subscriber.error(err),
            });
        },
        error: (err) => subscriber.error(err),
      });
      return () => inner.unsubscribe();
    });
}

function decodeJwtPayload(
  token: string,
): { exp?: number; [key: string]: unknown } | null {
  try {
    const [, payload] = token.split('.');
    if (!payload) return null;
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(padded + '==='.slice((padded.length + 3) % 4));
    return JSON.parse(json);
  } catch {
    return null;
  }
}
