import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';

const ACCESS_KEY = 'edupulse.access_token';
const REFRESH_KEY = 'edupulse.refresh_token';
const API = 'http://localhost:3000/api/v1';

function makeJwt(expSec: number): string {
  const h = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = btoa(
    JSON.stringify({ sub: 'u', email: 'x@x.com', exp: expSec }),
  );
  return `${h}.${p}.sig`;
}

const FRESH = () => makeJwt(Math.floor(Date.now() / 1000) + 3600);
const STALE = () => makeJwt(Math.floor(Date.now() / 1000) - 60);

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        AuthService,
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('passes auth-public endpoints through without Authorization header', () => {
    http.post(`${API}/auth/login`, {}).subscribe();
    const req = httpMock.expectOne(`${API}/auth/login`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('attaches Bearer token to authenticated requests', () => {
    localStorage.setItem(ACCESS_KEY, FRESH());
    http.get(`${API}/users/me`).subscribe();
    const req = httpMock.expectOne(`${API}/users/me`);
    expect(req.request.headers.get('Authorization')).toMatch(/^Bearer /);
    req.flush({});
  });

  it('proactively refreshes before sending when access token is stale', () => {
    localStorage.setItem(ACCESS_KEY, STALE());
    localStorage.setItem(REFRESH_KEY, FRESH());

    http.get(`${API}/users/me`).subscribe();

    const refreshReq = httpMock.expectOne(`${API}/auth/refresh`);
    refreshReq.flush({ accessToken: 'fresh-acc', refreshToken: FRESH() });

    const meReq = httpMock.expectOne(`${API}/users/me`);
    expect(meReq.request.headers.get('Authorization')).toBe('Bearer fresh-acc');
    meReq.flush({});
  });

  it('retries with refreshed token on reactive 401', () => {
    localStorage.setItem(ACCESS_KEY, FRESH());
    localStorage.setItem(REFRESH_KEY, FRESH());

    http.get(`${API}/users/me`).subscribe({ next: () => {}, error: () => {} });

    const initial = httpMock.expectOne(`${API}/users/me`);
    initial.flush(null, { status: 401, statusText: 'Unauthorized' });

    const refresh = httpMock.expectOne(`${API}/auth/refresh`);
    refresh.flush({ accessToken: 'new-acc', refreshToken: FRESH() });

    const retry = httpMock.expectOne(`${API}/users/me`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-acc');
    retry.flush({});
  });

  it('does not refresh non-401 errors', (done) => {
    localStorage.setItem(ACCESS_KEY, FRESH());
    localStorage.setItem(REFRESH_KEY, FRESH());

    http.get(`${API}/users/me`).subscribe({
      error: (err) => {
        expect(err.status).toBe(500);
        done();
      },
    });

    httpMock
      .expectOne(`${API}/users/me`)
      .flush(null, { status: 500, statusText: 'Server Error' });

    httpMock.expectNone(`${API}/auth/refresh`);
  });

  it('logs out user when refresh fails on 401 retry', (done) => {
    const router = TestBed.inject(AuthService);
    const navSpy = jest
      .spyOn(router as any, 'logout')
      .mockImplementation(() => {});

    localStorage.setItem(ACCESS_KEY, FRESH());
    localStorage.setItem(REFRESH_KEY, FRESH());

    http.get(`${API}/users/me`).subscribe({
      error: () => {
        expect(navSpy).toHaveBeenCalled();
        done();
      },
    });

    httpMock
      .expectOne(`${API}/users/me`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    httpMock
      .expectOne(`${API}/auth/refresh`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
  });

  it('does not loop on /auth/refresh failure', () => {
    localStorage.setItem(REFRESH_KEY, FRESH());

    http
      .post(`${API}/auth/refresh`, { refreshToken: 'x' })
      .subscribe({ next: () => {}, error: () => {} });

    const reqs = httpMock.match(`${API}/auth/refresh`);
    expect(reqs).toHaveLength(1);
    reqs[0].flush(null, { status: 401, statusText: 'Unauthorized' });
  });
});
