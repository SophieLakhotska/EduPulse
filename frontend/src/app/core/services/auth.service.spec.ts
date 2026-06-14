import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';
import { AuthTokens } from '../models/user.model';

const ACCESS_KEY = 'edupulse.access_token';
const REFRESH_KEY = 'edupulse.refresh_token';

function makeJwt(payloadExpSec: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({ sub: 'user-id', email: 'x@x.com', exp: payloadExpSec }),
  );
  return `${header}.${payload}.sig`;
}

const FRESH = () => makeJwt(Math.floor(Date.now() / 1000) + 3600);
const STALE = () => makeJwt(Math.floor(Date.now() / 1000) - 60);

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  describe('JWT decoding (isExpired)', () => {
    it('treats missing token as expired', () => {
      expect(service.isAccessTokenStale()).toBe(true);
    });

    it('treats fresh token as not stale', () => {
      localStorage.setItem(ACCESS_KEY, FRESH());
      expect(service.isAccessTokenStale()).toBe(false);
    });

    it('treats expired token as stale', () => {
      localStorage.setItem(ACCESS_KEY, STALE());
      expect(service.isAccessTokenStale()).toBe(true);
    });

    it('treats malformed token as stale', () => {
      localStorage.setItem(ACCESS_KEY, 'not.a.jwt');
      expect(service.isAccessTokenStale()).toBe(true);
    });

    it('respects safety window (token expiring within 30s is stale)', () => {
      const inTwentySec = makeJwt(Math.floor(Date.now() / 1000) + 20);
      localStorage.setItem(ACCESS_KEY, inTwentySec);
      expect(service.isAccessTokenStale()).toBe(true);
    });
  });

  describe('login', () => {
    it('stores tokens and fetches profile', (done) => {
      service
        .login({ email: 'x@x.com', password: 'pass' })
        .subscribe((user) => {
          expect(user.email).toBe('x@x.com');
          expect(localStorage.getItem(ACCESS_KEY)).toBe('acc-tok');
          expect(localStorage.getItem(REFRESH_KEY)).toBe('ref-tok');
          done();
        });

      const loginReq = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
      expect(loginReq.request.method).toBe('POST');
      loginReq.flush({
        accessToken: 'acc-tok',
        refreshToken: 'ref-tok',
      } as AuthTokens);

      const profileReq = httpMock.expectOne(`${environment.apiUrl}/users/me`);
      profileReq.flush({
        id: 'u1',
        email: 'x@x.com',
        fullName: 'X',
        globalRole: 'STUDENT',
      });
    });

    it('updates user signal on success', (done) => {
      service.login({ email: 'x@x.com', password: 'pass' }).subscribe(() => {
        expect(service.user()).not.toBeNull();
        expect(service.isAuthenticated()).toBe(true);
        done();
      });

      httpMock
        .expectOne(`${environment.apiUrl}/auth/login`)
        .flush({ accessToken: 'a', refreshToken: 'r' });
      httpMock.expectOne(`${environment.apiUrl}/users/me`).flush({
        id: 'u',
        email: 'x@x.com',
        fullName: 'Y',
        globalRole: 'STUDENT',
      });
    });
  });

  describe('logout', () => {
    it('clears tokens, user signal, and navigates to login', () => {
      localStorage.setItem(ACCESS_KEY, 'a');
      localStorage.setItem(REFRESH_KEY, 'r');
      const navSpy = jest.spyOn(router, 'navigate');

      service.logout();

      expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
      expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
      expect(service.user()).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
      expect(navSpy).toHaveBeenCalledWith(['/auth/login']);
    });
  });

  describe('refresh single-flight', () => {
    it('coalesces concurrent refresh calls into one HTTP request', (done) => {
      localStorage.setItem(REFRESH_KEY, FRESH());

      let completed = 0;
      const next = (tokens: AuthTokens) => {
        expect(tokens.accessToken).toBe('new-acc');
        completed++;
        if (completed === 3) done();
      };

      service.refresh().subscribe(next);
      service.refresh().subscribe(next);
      service.refresh().subscribe(next);

      const reqs = httpMock.match(`${environment.apiUrl}/auth/refresh`);
      expect(reqs).toHaveLength(1);
      reqs[0].flush({ accessToken: 'new-acc', refreshToken: 'new-ref' });
    });

    it('allows new refresh after previous completes', async () => {
      localStorage.setItem(REFRESH_KEY, FRESH());

      const p1 = new Promise<void>((resolve) =>
        service.refresh().subscribe({ next: () => resolve() }),
      );
      httpMock
        .expectOne(`${environment.apiUrl}/auth/refresh`)
        .flush({ accessToken: 'a', refreshToken: FRESH() });
      await p1;
      await new Promise((r) => setTimeout(r, 0));

      const p2 = new Promise<void>((resolve) =>
        service.refresh().subscribe({ next: () => resolve() }),
      );
      httpMock
        .expectOne(`${environment.apiUrl}/auth/refresh`)
        .flush({ accessToken: 'a2', refreshToken: FRESH() });
      await p2;
    });

    it('rejects refresh without a valid refresh token', (done) => {
      service.refresh().subscribe({
        next: () => done.fail('should not succeed'),
        error: (e) => {
          expect(e.message).toMatch(/refresh token/i);
          done();
        },
      });
    });

    it('clears tokens on refresh failure', (done) => {
      localStorage.setItem(ACCESS_KEY, 'a');
      localStorage.setItem(REFRESH_KEY, FRESH());

      service.refresh().subscribe({
        next: () => done.fail('should error'),
        error: () => {
          expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
          expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
          done();
        },
      });

      httpMock
        .expectOne(`${environment.apiUrl}/auth/refresh`)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
    });
  });

  describe('bootstrap', () => {
    it('resolves immediately with no tokens', async () => {
      await service.bootstrap();
      expect(service.isReady()).toBe(true);
      expect(service.isAuthenticated()).toBe(false);
      httpMock.expectNone(`${environment.apiUrl}/users/me`);
    });

    it('fetches profile with fresh access token', async () => {
      localStorage.setItem(ACCESS_KEY, FRESH());

      const promise = service.bootstrap();
      const req = httpMock.expectOne(`${environment.apiUrl}/users/me`);
      req.flush({
        id: 'u',
        email: 'x@x.com',
        fullName: 'Y',
        globalRole: 'STUDENT',
      });
      await promise;

      expect(service.isAuthenticated()).toBe(true);
      expect(service.isReady()).toBe(true);
    });

    it('refreshes when access token is stale', async () => {
      localStorage.setItem(ACCESS_KEY, STALE());
      localStorage.setItem(REFRESH_KEY, FRESH());

      const promise = service.bootstrap();
      await new Promise((r) => setTimeout(r, 0));
      httpMock
        .expectOne(`${environment.apiUrl}/auth/refresh`)
        .flush({ accessToken: FRESH(), refreshToken: FRESH() });

      await new Promise((r) => setTimeout(r, 0));
      httpMock
        .expectOne(`${environment.apiUrl}/users/me`)
        .flush({
          id: 'u',
          email: 'x@x.com',
          fullName: 'Y',
          globalRole: 'STUDENT',
        });
      await promise;

      expect(service.isAuthenticated()).toBe(true);
    });

    it('clears tokens when both tokens are stale (profile 401)', async () => {
      localStorage.setItem(ACCESS_KEY, STALE());
      localStorage.setItem(REFRESH_KEY, STALE());

      const promise = service.bootstrap();
      await new Promise((r) => setTimeout(r, 0));
      httpMock
        .expectOne(`${environment.apiUrl}/users/me`)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      await promise;

      expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
    });

    it('clears tokens when profile fetch fails', async () => {
      localStorage.setItem(ACCESS_KEY, FRESH());

      const promise = service.bootstrap();
      httpMock
        .expectOne(`${environment.apiUrl}/users/me`)
        .flush(null, { status: 500, statusText: 'Server Error' });
      await promise;

      expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
    });
  });
});
