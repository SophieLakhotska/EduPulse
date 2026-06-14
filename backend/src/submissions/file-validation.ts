import { FileValidator } from '@nestjs/common';

export const MAX_SUBMISSION_FILE_SIZE = 25 * 1024 * 1024;

interface FileTypeRule {
  mime: string;
  extensions: string[];
  signatures: Array<{ offset: number; bytes: number[] }>;
}

const ALLOWED_FILE_TYPES: FileTypeRule[] = [
  {
    mime: 'application/pdf',
    extensions: ['pdf'],
    signatures: [{ offset: 0, bytes: [0x25, 0x50, 0x44, 0x46] }],
  },
  {
    mime: 'image/png',
    extensions: ['png'],
    signatures: [{ offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
  },
  {
    mime: 'image/jpeg',
    extensions: ['jpg', 'jpeg'],
    signatures: [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }],
  },
  {
    mime: 'image/gif',
    extensions: ['gif'],
    signatures: [
      { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },
      { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
    ],
  },
  {
    mime: 'image/webp',
    extensions: ['webp'],
    signatures: [{ offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] }],
  },
  {
    mime: 'application/zip',
    extensions: ['zip', 'docx', 'pptx', 'xlsx', 'odt', 'ods', 'odp'],
    signatures: [
      { offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04] },
      { offset: 0, bytes: [0x50, 0x4b, 0x05, 0x06] },
      { offset: 0, bytes: [0x50, 0x4b, 0x07, 0x08] },
    ],
  },
  {
    mime: 'text/plain',
    extensions: ['txt', 'md', 'csv'],
    signatures: [],
  },
];

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function matchesSignature(buffer: Buffer, sig: { offset: number; bytes: number[] }): boolean {
  if (buffer.length < sig.offset + sig.bytes.length) return false;
  for (let i = 0; i < sig.bytes.length; i++) {
    if (buffer[sig.offset + i] !== sig.bytes[i]) return false;
  }
  return true;
}

function isProbablyText(buffer: Buffer): boolean {
  const sample = buffer.slice(0, Math.min(buffer.length, 512));
  for (const byte of sample) {
    if (byte === 0) return false;
    if (byte < 9 || (byte > 13 && byte < 32 && byte !== 27)) return false;
  }
  return true;
}

export function validateSubmissionFile(file: Express.Multer.File): string | null {
  if (!file) return 'File is required';
  if (file.size > MAX_SUBMISSION_FILE_SIZE) {
    return `File too large (max ${MAX_SUBMISSION_FILE_SIZE / 1024 / 1024} MB)`;
  }

  const ext = getExtension(file.originalname);
  const rule = ALLOWED_FILE_TYPES.find((r) => r.extensions.includes(ext));
  if (!rule) {
    return `File extension ".${ext}" is not allowed`;
  }

  if (rule.signatures.length === 0) {
    if (!isProbablyText(file.buffer)) {
      return 'File content does not match the declared extension';
    }
    return null;
  }

  const matches = rule.signatures.some((sig) => matchesSignature(file.buffer, sig));
  if (!matches) {
    return 'File content does not match the declared extension';
  }
  return null;
}

export class SubmissionFileValidator extends FileValidator<Record<string, unknown>, Express.Multer.File> {
  constructor() {
    super({});
  }

  isValid(file?: Express.Multer.File): boolean {
    if (!file) return false;
    return validateSubmissionFile(file) === null;
  }

  buildErrorMessage(file: Express.Multer.File): string {
    return validateSubmissionFile(file) ?? 'Invalid file';
  }
}
