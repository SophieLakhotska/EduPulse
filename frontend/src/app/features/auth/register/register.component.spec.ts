import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { provideAnimations } from '@angular/platform-browser/animations';
import { RegisterComponent } from './register.component';
import { environment } from '../../../../environments/environment';

describe('RegisterComponent', () => {
  let fixture: ComponentFixture<RegisterComponent>;
  let component: RegisterComponent;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('default role is STUDENT', () => {
    expect(component.form.controls.globalRole.value).toBe('STUDENT');
  });

  it('form invalid initially', () => {
    expect(component.form.invalid).toBe(true);
  });

  it('password validation: minimum 8 characters', () => {
    component.form.controls.password.setValue('short');
    component.form.controls.password.markAsTouched();
    expect(component.passwordError()).toMatch(/8 characters/);
  });

  it('fullName validation: minimum 2', () => {
    component.form.controls.fullName.setValue('X');
    component.form.controls.fullName.markAsTouched();
    expect(component.fullNameError()).toMatch(/2 characters/);
  });

  it('valid form submits and navigates', () => {
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    component.form.setValue({
      fullName: 'New User',
      email: 'new@test.com',
      password: 'password123',
      globalRole: 'TEACHER',
    });

    component.onSubmit();
    httpMock
      .expectOne(`${environment.apiUrl}/auth/register`)
      .flush({ accessToken: 'a', refreshToken: 'r' });
    httpMock.expectOne(`${environment.apiUrl}/users/me`).flush({
      id: 'u',
      email: 'new@test.com',
      fullName: 'New User',
      globalRole: 'TEACHER',
    });

    expect(navSpy).toHaveBeenCalledWith(['/dashboard']);
  });

  it('409 on duplicate email shows error message', () => {
    component.form.setValue({
      fullName: 'New User',
      email: 'dup@test.com',
      password: 'password123',
      globalRole: 'STUDENT',
    });

    component.onSubmit();
    httpMock
      .expectOne(`${environment.apiUrl}/auth/register`)
      .flush(
        { message: 'Email already registered' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(component.errorMessage()).toBe('Email already registered');
  });
});
