import { Router, type Request, type Response } from 'express';
import { extractMtopWithGemini, extractLicenseWithGemini } from '../services/geminiOcrService.js';
import { detectFileKind } from '../utils/fileSignature.js';

/**
 * POST /api/ocr/mtop and /api/ocr/license: document photo -> fields, through the Gemini API (which costs money per call).
 * `requireAuth` + `requireRole('driver')` and the per-user limit run before this router (see index.ts); the body parser for this
 * path allows large photos, every other path allows 100 kB.
 */
const router = Router();

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 9 * 1024 * 1024;
/** The Gemini call is paid per use and has no deadline of its own: a slow answer must not hold a driver's request (and a paid call) open for minutes */
export const OCR_TIMEOUT_MS = 45_000;
const MIME_OF_KIND = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

export class OcrTimeoutError extends Error {
  constructor() { super('The scan took too long.'); this.name = 'OcrTimeoutError'; }
}

/** Rejects with OcrTimeoutError when `work` has not settled after `ms` (the underlying call is not cancelled, but the request no longer waits for it) */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new OcrTimeoutError()), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => { clearTimeout(timer); reject(error); },
    );
  });
}

/** Returns the decoded image, or an error text for the client. */
export function readImage(body: unknown): { buffer: Buffer; mimeType: string } | { error: string } {
  const { imageBase64, mimeType = 'image/jpeg' } = (body ?? {}) as { imageBase64?: unknown; mimeType?: unknown };
  if (typeof imageBase64 !== 'string' || imageBase64.length === 0) return { error: 'Missing imageBase64 in request body.' };
  if (typeof mimeType !== 'string' || !ALLOWED_MIME.has(mimeType)) return { error: 'Unsupported image type. Use JPEG, PNG or WebP.' };
  // Strip data:image/...;base64, prefix if present
  const cleanBase64 = imageBase64.replace(/^data:image\/[\w.+-]+;base64,/, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64.slice(0, 1024))) return { error: 'The image is not valid base64.' };
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) return { error: 'The image is empty.' };
  if (buffer.length > MAX_IMAGE_BYTES) return { error: 'The image is too large (maximum 9 MB).' };
  // The type the client wrote is only a claim: the first bytes say what the file is (the same check the stored uploads get), and Gemini is told what it really is
  const kind = detectFileKind(buffer);
  if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') return { error: 'The file is not a JPEG, PNG or WebP image.' };
  return { buffer, mimeType: MIME_OF_KIND[kind] };
}

type Extractor = (buffer: Buffer, mimeType: string) => Promise<{ success: boolean; data?: unknown; error?: string }>;

const handler = (label: string, extract: Extractor) => async (req: Request, res: Response): Promise<void> => {
  try {
    const image = readImage(req.body);
    if ('error' in image) {
      res.status(400).json({ success: false, error: image.error });
      return;
    }
    const result = await withTimeout(extract(image.buffer, image.mimeType), OCR_TIMEOUT_MS);
    if (!result.success) {
      res.status(400).json({ success: false, error: result.error || `Failed to extract ${label} details with Gemini.` });
      return;
    }
    res.json({ success: true, data: result.data, engine: 'gemini-vision' });
  } catch (err) {
    if (err instanceof OcrTimeoutError) {
      console.error(`[OCR Route] ${label} timed out after ${OCR_TIMEOUT_MS} ms`);
      res.status(504).json({ success: false, error: 'The scan took too long. Please try again.' });
      return;
    }
    console.error(`[OCR Route] ${label} error:`, err instanceof Error ? err.message : err);
    res.status(500).json({ success: false, error: `Internal server error during ${label} OCR.` });
  }
};

router.post('/mtop', handler('MTOP', extractMtopWithGemini as Extractor));
router.post('/license', handler('License', extractLicenseWithGemini as Extractor));

export default router;
