import { TestBed } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { TutorService } from './tutor.service';
import { environment } from '../../../environments/environment';

describe('TutorService', () => {
  let service: TutorService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [TutorService],
    });
    service = TestBed.inject(TutorService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('GET history', () => {
    service.list('a1').subscribe();
    const req = httpMock.expectOne(
      `${environment.apiUrl}/tutor/assignments/a1/messages`,
    );
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('POST send', () => {
    service.send('a1', 'hello').subscribe();
    const req = httpMock.expectOne(
      `${environment.apiUrl}/tutor/assignments/a1/messages`,
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ content: 'hello' });
    req.flush({});
  });

  it('DELETE clear', () => {
    service.clear('a1').subscribe();
    const req = httpMock.expectOne(
      `${environment.apiUrl}/tutor/assignments/a1/messages`,
    );
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true });
  });
});
