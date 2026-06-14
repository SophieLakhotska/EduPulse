import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { authGuard, guestGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';

describe('auth guards', () => {
  let authMock: { isAuthenticated: jest.Mock };
  let routerMock: { createUrlTree: jest.Mock };

  beforeEach(() => {
    authMock = { isAuthenticated: jest.fn() };
    routerMock = {
      createUrlTree: jest.fn((commands) => `URL:${commands.join('/')}`),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authMock },
        { provide: Router, useValue: routerMock },
      ],
    });
  });

  function run(guard: any) {
    return TestBed.runInInjectionContext(() => guard({} as any, {} as any));
  }

  describe('authGuard', () => {
    it('allows when authenticated', () => {
      authMock.isAuthenticated.mockReturnValue(true);
      expect(run(authGuard)).toBe(true);
    });

    it('redirects to /auth/login when not authenticated', () => {
      authMock.isAuthenticated.mockReturnValue(false);
      const result = run(authGuard);
      expect(routerMock.createUrlTree).toHaveBeenCalledWith(['/auth/login']);
      expect(result).toBe('URL:/auth/login');
    });
  });

  describe('guestGuard', () => {
    it('allows when not authenticated', () => {
      authMock.isAuthenticated.mockReturnValue(false);
      expect(run(guestGuard)).toBe(true);
    });

    it('redirects to /dashboard when authenticated', () => {
      authMock.isAuthenticated.mockReturnValue(true);
      const result = run(guestGuard);
      expect(routerMock.createUrlTree).toHaveBeenCalledWith(['/dashboard']);
      expect(result).toBe('URL:/dashboard');
    });
  });
});
