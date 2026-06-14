import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { provideAnimations } from '@angular/platform-browser/animations';
import { LoginComponent } from './login.component';
import { environment } from '../../../../environments/environment';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('renders the form', () => {
    const html = fixture.nativeElement.innerHTML as string;
    expect(html).toContain('Email');
    expect(html).toContain('Password');
  });

  it('form is invalid when empty', () => {
    expect(component.form.invalid).toBe(true);
  });

  it('email error message for empty after touch', () => {
    component.form.controls.email.markAsTouched();
    expect(component.emailError()).toMatch(/required/);
  });

  it('email error for invalid format', () => {
    component.form.controls.email.setValue('not-email');
    component.form.controls.email.markAsTouched();
    expect(component.emailError()).toMatch(/format/);
  });

  it('no email error when valid', () => {
    component.form.controls.email.setValue('a@b.com');
    component.form.controls.email.markAsTouched();
    expect(component.emailError()).toBe('');
  });

  it('password error after touch', () => {
    component.form.controls.password.markAsTouched();
    expect(component.passwordError()).toMatch(/Password/);
  });

  it('submits when valid and navigates to /dashboard', () => {
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    component.form.setValue({ email: 'a@b.com', password: 'password123' });

    component.onSubmit();
    httpMock
      .expectOne(`${environment.apiUrl}/auth/login`)
      .flush({ accessToken: 'a', refreshToken: 'r' });
    httpMock.expectOne(`${environment.apiUrl}/users/me`).flush({
      id: 'u',
      email: 'a@b.com',
      fullName: 'A',
      globalRole: 'STUDENT',
    });

    expect(navSpy).toHaveBeenCalledWith(['/dashboard']);
  });

  it('shows server error on 401', () => {
    component.form.setValue({ email: 'a@b.com', password: 'pw12345678' });
    component.onSubmit();

    httpMock
      .expectOne(`${environment.apiUrl}/auth/login`)
      .flush(
        { message: 'Invalid credentials' },
        { status: 401, statusText: 'Unauthorized' },
      );

    expect(component.errorMessage()).toBe('Invalid credentials');
    expect(component.loading()).toBe(false);
  });

  it('does not submit when invalid', () => {
    component.onSubmit();
    httpMock.expectNone(`${environment.apiUrl}/auth/login`);
  });
});
