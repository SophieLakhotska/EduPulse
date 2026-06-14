import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PageHeaderComponent } from './page-header.component';

describe('PageHeaderComponent', () => {
  let fixture: ComponentFixture<PageHeaderComponent>;
  let component: PageHeaderComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageHeaderComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(PageHeaderComponent);
    component = fixture.componentInstance;
  });

  it('renders title', () => {
    component.title = 'Hello';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Hello');
  });

  it('renders subtitle when set', () => {
    component.title = 'T';
    component.subtitle = 'Sub';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Sub');
  });

  it('hides breadcrumbs nav when empty', () => {
    component.title = 'T';
    fixture.detectChanges();
    const crumbs = fixture.nativeElement.querySelector('.crumbs');
    expect(crumbs).toBeNull();
  });

  it('renders breadcrumb items', () => {
    component.title = 'T';
    component.breadcrumbs = [
      { label: 'Groups', routerLink: '/groups' },
      { label: 'My Group' },
    ];
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Groups');
    expect(text).toContain('My Group');
  });
});
