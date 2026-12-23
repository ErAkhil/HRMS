export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

export const DOCUMENT_TYPES = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
} as const;

export type DocumentMimeType = keyof typeof DOCUMENT_TYPES;

export const isDocumentMimeType = (value: string): value is DocumentMimeType => value in DOCUMENT_TYPES;

// Base64 of MAX_DOCUMENT_BYTES, so the DTO can refuse an oversized upload before decoding it.
export const MAX_BASE64_LENGTH = Math.ceil(MAX_DOCUMENT_BYTES / 3) * 4;

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** The file type its first bytes show, whatever name or type the uploader claimed. */
export function sniffMimeType(bytes: Uint8Array): DocumentMimeType | null {
  if (startsWith(bytes, ascii('%PDF'))) return 'application/pdf';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp';
  return null;
}

export type DecodedUpload = { ok: true; bytes: Buffer; mimeType: DocumentMimeType } | { ok: false; error: string };

/** Decodes an upload and checks that it is a real, small enough file of the type it claims to be. */
export function decodeUpload(claimedType: string, dataBase64: string): DecodedUpload {
  if (!isDocumentMimeType(claimedType)) return { ok: false, error: 'Upload a PDF, PNG, JPEG or WEBP file' };
  const text = dataBase64.replace(/\s/g, '');
  // Buffer.from skips characters it can't read, so a malformed string would otherwise decode to garbage.
  if (!text || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return { ok: false, error: 'The file data is not valid base64' };
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length === 0) return { ok: false, error: 'The file is empty' };
  if (bytes.length > MAX_DOCUMENT_BYTES) return { ok: false, error: 'The file is larger than 2 MB' };
  if (sniffMimeType(bytes) !== claimedType) return { ok: false, error: 'The file content does not match its type' };
  return { ok: true, bytes, mimeType: claimedType };
}

const MAX_NAME = 100;

const hasExtension = (name: string, extension: string) =>
  name.toLowerCase().endsWith(`.${extension}`) || (extension === 'jpg' && name.toLowerCase().endsWith('.jpeg'));

/**
 * A file name safe to put in a Content-Disposition header: plain characters only, no path,
 * and ending in the extension of its real type so the download opens with the right app.
 */
export function sanitizeFileName(fileName: string, mimeType: string): string {
  const extension = isDocumentMimeType(mimeType) ? DOCUMENT_TYPES[mimeType] : null;
  const base = fileName.split(/[\\/]/).pop() ?? '';
  let clean = base
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .replace(/_+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s_-]+|[.\s]+$/g, '');
  if (!clean) clean = 'document';
  if (extension && !hasExtension(clean, extension)) clean = `${clean.slice(0, MAX_NAME - extension.length - 1)}.${extension}`;
  if (clean.length > MAX_NAME) {
    const dot = clean.lastIndexOf('.');
    const tail = dot > 0 ? clean.slice(dot) : '';
    clean = clean.slice(0, MAX_NAME - tail.length) + tail;
  }
  return clean;
}
