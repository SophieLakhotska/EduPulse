import { MAX_SUBMISSION_FILE_SIZE, validateSubmissionFile } from './file-validation';

function makeFile(opts: {
  name: string;
  bytes: number[];
  size?: number;
}): Express.Multer.File {
  const buffer = Buffer.from(opts.bytes);
  return {
    originalname: opts.name,
    buffer,
    size: opts.size ?? buffer.length,
    mimetype: 'application/octet-stream',
    fieldname: 'file',
    encoding: '7bit',
    stream: null as never,
    destination: '',
    filename: '',
    path: '',
  };
}

describe('validateSubmissionFile', () => {
  it('returns null for a valid PDF', () => {
    const file = makeFile({
      name: 'report.pdf',
      bytes: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34],
    });
    expect(validateSubmissionFile(file)).toBeNull();
  });

  it('returns null for a valid PNG', () => {
    const file = makeFile({
      name: 'image.png',
      bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00],
    });
    expect(validateSubmissionFile(file)).toBeNull();
  });

  it('returns null for a valid DOCX (zip-based)', () => {
    const file = makeFile({
      name: 'essay.docx',
      bytes: [0x50, 0x4b, 0x03, 0x04, 0x00, 0x00],
    });
    expect(validateSubmissionFile(file)).toBeNull();
  });

  it('rejects an exe disguised as pdf', () => {
    const file = makeFile({
      name: 'evil.pdf',
      bytes: [0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00],
    });
    expect(validateSubmissionFile(file)).toMatch(/does not match/);
  });

  it('rejects unknown extension', () => {
    const file = makeFile({
      name: 'shell.sh',
      bytes: [0x23, 0x21, 0x2f, 0x62, 0x69, 0x6e],
    });
    expect(validateSubmissionFile(file)).toMatch(/not allowed/);
  });

  it('rejects file larger than limit', () => {
    const file = makeFile({
      name: 'big.pdf',
      bytes: [0x25, 0x50, 0x44, 0x46],
      size: MAX_SUBMISSION_FILE_SIZE + 1,
    });
    expect(validateSubmissionFile(file)).toMatch(/too large/);
  });

  it('accepts plain text with valid UTF-8 content', () => {
    const file = makeFile({
      name: 'notes.txt',
      bytes: [...Buffer.from('Hello, this is a note.')],
    });
    expect(validateSubmissionFile(file)).toBeNull();
  });

  it('rejects binary content disguised as txt', () => {
    const file = makeFile({
      name: 'fake.txt',
      bytes: [0x00, 0x01, 0x02, 0x03],
    });
    expect(validateSubmissionFile(file)).toMatch(/does not match/);
  });

  it('returns error when file is missing', () => {
    expect(validateSubmissionFile(undefined as never)).toMatch(/required/);
  });
});
