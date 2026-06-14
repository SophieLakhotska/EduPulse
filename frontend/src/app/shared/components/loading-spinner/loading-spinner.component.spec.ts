import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoadingSpinnerComponent } from './loading-spinner.component';

describe('LoadingSpinnerComponent', () => {
  let fixture: ComponentFixture<LoadingSpinnerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoadingSpinnerComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(LoadingSpinnerComponent);
  });

  it('uses default message', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading');
  });

  it('shows custom message', () => {
    fixture.componentInstance.message = 'Custom message';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Custom message');
  });

  it('renders three pulsing dots', () => {
    fixture.detectChanges();
    const dots = fixture.nativeElement.querySelectorAll('.loader span');
    expect(dots).toHaveLength(3);
  });
});
