import { decodeUpload, MAX_DOCUMENT_BYTES, sanitizeFileName, sniffMimeType } from './documents.logic';

const b64 = (bytes: number[] | Buffer) => Buffer.from(bytes).toString('base64');
const PDF = Buffer.from('%PDF-1.7\n%test');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')]);

describe('sniffMimeType', () => {
  it.each([
    [PDF, 'application/pdf'],
    [PNG, 'image/png'],
    [JPEG, 'image/jpeg'],
    [WEBP, 'image/webp'],
  ])('recognises %#', (bytes, type) => expect(sniffMimeType(bytes)).toBe(type));

  it('rejects other files and RIFF files that are not WEBP', () => {
    expect(sniffMimeType(Buffer.from('<html><script>'))).toBeNull();
    expect(sniffMimeType(Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WAVE')]))).toBeNull();
    expect(sniffMimeType(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});

describe('decodeUpload', () => {
  it('accepts a file whose bytes match its type', () => {
    const result = decodeUpload('application/pdf', b64(PDF));
    expect(result).toMatchObject({ ok: true, mimeType: 'application/pdf' });
    expect(result.ok && result.bytes.equals(PDF)).toBe(true);
  });

  it('ignores line breaks in the base64', () => {
    const text = b64(PNG);
    expect(decodeUpload('image/png', `${text.slice(0, 4)}\n${text.slice(4)}`).ok).toBe(true);
  });

  it('rejects types outside the list', () => {
    expect(decodeUpload('text/html', b64(PDF))).toEqual({ ok: false, error: 'Upload a PDF, PNG, JPEG or WEBP file' });
    expect(decodeUpload('image/svg+xml', b64(PDF)).ok).toBe(false);
  });

  it('rejects content that does not match the claimed type', () => {
    expect(decodeUpload('image/png', b64(PDF))).toEqual({ ok: false, error: 'The file content does not match its type' });
    expect(decodeUpload('application/pdf', b64(Buffer.from('MZ executable')))).toMatchObject({ ok: false });
  });

  it('rejects malformed or empty base64', () => {
    expect(decodeUpload('application/pdf', 'not base64!!')).toEqual({ ok: false, error: 'The file data is not valid base64' });
    expect(decodeUpload('application/pdf', '')).toMatchObject({ ok: false });
    expect(decodeUpload('application/pdf', 'abc')).toMatchObject({ ok: false });
  });

  it('checks the real size after decoding', () => {
    const exact = Buffer.concat([PDF, Buffer.alloc(MAX_DOCUMENT_BYTES - PDF.length)]);
    expect(decodeUpload('application/pdf', b64(exact)).ok).toBe(true);
    const over = Buffer.concat([exact, Buffer.alloc(1)]);
    expect(decodeUpload('application/pdf', b64(over))).toEqual({ ok: false, error: 'The file is larger than 2 MB' });
  });
});

describe('sanitizeFileName', () => {
  it('keeps a plain name', () => {
    expect(sanitizeFileName('Aadhaar card.pdf', 'application/pdf')).toBe('Aadhaar card.pdf');
    expect(sanitizeFileName('photo.JPEG', 'image/jpeg')).toBe('photo.JPEG');
  });

  it('drops paths and characters that could break the header', () => {
    expect(sanitizeFileName('../../etc/passwd.pdf', 'application/pdf')).toBe('passwd.pdf');
    expect(sanitizeFileName('C:\\Users\\me\\a.pdf', 'application/pdf')).toBe('a.pdf');
    expect(sanitizeFileName('evil"\r\nX-Header: 1.pdf', 'application/pdf')).toBe('evil_X-Header_ 1.pdf');
    expect(sanitizeFileName('résumé.pdf', 'application/pdf')).toBe('r_sum_.pdf');
  });

  it('adds the extension of the real type', () => {
    expect(sanitizeFileName('invoice.html', 'application/pdf')).toBe('invoice.html.pdf');
    expect(sanitizeFileName('scan', 'image/png')).toBe('scan.png');
  });

  it('falls back to a name when nothing is left, and hides no dot-files', () => {
    expect(sanitizeFileName('"""', 'image/webp')).toBe('document.webp');
    expect(sanitizeFileName('.hidden.pdf', 'application/pdf')).toBe('hidden.pdf');
  });

  it('limits the length but keeps the extension', () => {
    const name = sanitizeFileName(`${'a'.repeat(300)}.pdf`, 'application/pdf');
    expect(name).toHaveLength(100);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});
