import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatusBadgeComponent } from './status-badge.component';

describe('StatusBadgeComponent', () => {
  let fixture: ComponentFixture<StatusBadgeComponent>;
  let component: StatusBadgeComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatusBadgeComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(StatusBadgeComponent);
    component = fixture.componentInstance;
  });

  it('maps known status to label + variant', () => {
    component.status = 'graded';
    fixture.detectChanges();
    expect(component.effectiveLabel()).toBe('Graded');
    expect(component.effectiveVariant()).toBe('success');
  });

  it('uses explicit label over status mapping', () => {
    component.status = 'graded';
    component.label = 'Custom';
    fixture.detectChanges();
    expect(component.effectiveLabel()).toBe('Custom');
  });

  it('falls back to status text for unknown status', () => {
    component.status = 'foo';
    fixture.detectChanges();
    expect(component.effectiveLabel()).toBe('foo');
    expect(component.effectiveVariant()).toBe('secondary');
  });

  it('returns icon for status that has one', () => {
    component.status = 'graded';
    fixture.detectChanges();
    expect(component.effectiveIcon()).toContain('pi-');
  });

  it('returns null icon for status without one', () => {
    component.status = 'active';
    fixture.detectChanges();
    expect(component.effectiveIcon()).toBeNull();
  });

  it('renders correct variant attribute', () => {
    component.status = 'late';
    fixture.detectChanges();
    const el = fixture.nativeElement.querySelector('.status');
    expect(el.getAttribute('data-variant')).toBe('danger');
  });
});
