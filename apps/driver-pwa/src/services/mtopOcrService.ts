import { createWorker } from 'tesseract.js';
import type { MtopExtractedData } from './driverOnboardingCache';
import { cropRoiCanvas } from './imageEnhancementService';
import { formatDateToMmDdYyyy } from './licenseOcrService';

export interface OcrProgressCallback {
  (progress: number, status?: string): void;
}

export interface MtopOcrExtractionResult {
  data: MtopExtractedData;
  isSuccessful: boolean;
  confidenceScore: number;
  missingFields: string[];
}

/**
 * Normalizes text lines to recover wrapped or broken words from OCR scans
 */
export function normalizeMtopText(text: string): string {
  if (!text) return '';
  return text
    .replace(/Decembe\s*\n[^\n]*\s*r/gi, 'December')
    .replace(/Januar\s*\n[^\n]*\s*y/gi, 'January')
    .replace(/Februar\s*\n[^\n]*\s*y/gi, 'February')
    .replace(/Novembe\s*\n[^\n]*\s*r/gi, 'November')
    .replace(/Octobe\s*\n[^\n]*\s*r/gi, 'October')
    .replace(/Septembe\s*\n[^\n]*\s*r/gi, 'September');
}

/**
 * 1. Operator / Owner Name Parser (Supports MTOP, OR, and CR)
 */
export function parseMtopOperator(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  // Unify "Granted to\n..." across newlines
  const folded = normalized.replace(/(?:Granted|Awarded)\s*(?:to|fo|1o|2o)?[:\s]*\n\s*/gi, 'Granted to ');

  // 1. "Granted to ..." patterns in MTOP (with OCR typo tolerance)
  const grantedMatch =
    folded.match(/(?:Granted\s*(?:to|fo|1o|2o)?|Awarded\s+to)[:\s]+([A-Za-z\s,.-]+?)(?=\s+(?:residing|reslding|tesiding|at\s+Brgy|at|to\s+operate|with)\b|\r?\n\s*\r?\n|Subject|\.|$)/i) ||
    folded.match(/Granted\s+to\s+([A-Za-z\s,.-]{4,50})/i);

  if (grantedMatch) {
    const clean = grantedMatch[1]
      .replace(/residing.*/i, '')
      .replace(/to\s+operate.*/i, '')
      .replace(/[^A-Za-z\s,.-]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (clean.length > 3 && !/^(REPUBLIC|PERMIT|SECTION|BOARD|CALAPAN|PROVINCE|ORIENTAL)$/i.test(clean)) {
      return clean.toUpperCase();
    }
  }

  // 2. LTO OR / CR or form header patterns: "REGISTERED OWNER", "OPERATOR", "OWNER"
  const ownerMatch =
    normalized.match(/(?:COMPLETE\s*OWNER'?S?\s*NAME|REGISTERED\s*OWNER(?:\s*\/\s*OPERATOR)?|NAME\s*OF\s*OWNER|OPERATOR|OWNER)[:\s]*([A-Za-z\s,.-]{4,50})/i);

  if (ownerMatch) {
    const clean = ownerMatch[1]
      .replace(/ADDRESS.*/i, '')
      .replace(/[^A-Za-z\s,.-]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (clean.length > 3 && !/^(REPUBLIC|PERMIT|SECTION|BOARD|CALAPAN|LTO)$/i.test(clean)) {
      return clean.toUpperCase();
    }
  }

  return '';
}

/**
 * 2. Franchise Number Parser (Supports MTOP, Franchise, Permit, Case No.)
 */
export function parseMtopFranchiseNumber(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  // Only a number printed next to its label. A lone number somewhere on the page may be anything, so it is left for the driver.
  const patterns = [
    /\bFr[a-z]*nchise\s*(?:No\.?|Ro\.?|Number|#)\s*[:.-]?\s*([A-Z0-9-]{3,15})/i,
    /\b(?:MTOP|Permit|Case)\s*(?:No\.?|Number|#)\s*[:.-]?\s*([A-Z0-9-]{3,15})/i,
    /\b(?:Fr[a-z]*nchise|OPERATOR'?S?\s*PERMIT)\s*[:.#-]\s*([A-Z0-9-]{3,15})/i,
  ];
  for (const pattern of patterns) {
    const candidate = normalized.match(pattern)?.[1]?.trim();
    if (candidate && /\d{3}/.test(candidate)) return candidate;
  }

  return '';
}

/**
 * 3. Make Parser (Supports MTOP, OR, and CR)
 */
export function parseMtopMake(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);
  const match = normalized.match(/\b(KAWASAKI|HONDA|YAMAHA|SUZUKI|BAJAJ|TVS|SYM|RUSI|EURO|MOTORSTAR|RATO|KYMCO|BENELLI)\b/i);
  if (match) {
    return match[1].toUpperCase();
  }

  const fieldMatch = normalized.match(/MAKE[:\s]*([A-Za-z]{3,15})/i);
  if (fieldMatch) {
    return fieldMatch[1].trim().toUpperCase();
  }

  return '';
}

/**
 * 4. Year Model Parser (Supports MTOP, OR, and CR)
 */
export function parseMtopYearModel(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  const yearMatch =
    normalized.match(/(?:YEAR\s*MODEL|MODEL\s*YEAR|YEAR)[:\s]*(\d{4})/i) ||
    normalized.match(/\b(?:MODEL)\s*[:\s]*(\d{4})\b/i);

  if (yearMatch) {
    const yr = parseInt(yearMatch[1], 10);
    if (yr >= 1990 && yr <= 2035) {
      return yearMatch[1];
    }
  }

  return '';
}

/**
 * 5. Motor / Engine Number Parser (Supports MTOP, OR, and CR)
 */
export function parseMtopMotorNumber(text: string, chassisNumber?: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  const labeledMatch =
    normalized.match(/(?:MOTOR\s*NO\.?|ENGINE\s*NO\.?)[:\s]*([A-Z0-9-]{6,18})/i) ||
    normalized.match(/(?:MOTOR|ENGINE)\s*(?:NO\.?|#)?[:\s]*([A-Z0-9-]{5,18})/i);

  if (labeledMatch) {
    const res = labeledMatch[1].trim().toUpperCase();
    if (res.length >= 6 && /[0-9]/.test(res) && res !== chassisNumber && !/^(NUMBER|ENGINE|MOTOR|CHASSIS)$/i.test(res)) {
      return res;
    }
  }

  // Look for 6-14 char alphanumeric containing digits that is NOT chassis or plate
  const candidates = normalized.match(/\b([A-Z0-9]{6,14})\b/g) || [];
  for (const c of candidates) {
    const up = c.toUpperCase();
    if (/[0-9]/.test(up) && /[A-Z]/i.test(up) && up !== chassisNumber && up.length >= 7 && up.length <= 13) {
      if (!/^(PERMIT|SECTION|FRANCHISE|REGULATORY|DECEMBER|JANUARY|OPERATOR)$/i.test(up)) {
        return up;
      }
    }
  }

  return '';
}

/**
 * 6. Chassis Number / VIN Parser (Supports MTOP, OR, and CR)
 */
export function parseMtopChassisNumber(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  // Chassis / VIN is 14-18 alphanumeric characters containing both letters and digits
  const vinCandidates = normalized.match(/\b([A-HJ-NPR-Z0-9]{14,18})\b/g) || [];
  for (const c of vinCandidates) {
    if (/[A-Z]/i.test(c) && /[0-9]/.test(c) && !/^(OPERATORSPERMIT|REGULATORYBOARD|JURISDICTIONOF)$/i.test(c)) {
      return c.toUpperCase();
    }
  }

  const labeledMatch = normalized.match(/CHASSIS\s*(?:NO\.?|#)?[:\s]*([A-Z0-9-]{6,20})/i);
  if (labeledMatch) {
    const res = labeledMatch[1].trim().toUpperCase();
    if (res.length >= 10 && /[0-9]/.test(res) && !/^(NUMBER|CHASSIS|MOTOR)$/i.test(res)) {
      return res;
    }
  }

  return '';
}

/**
 * 7. Plate Number Parser (Supports Philippine Tricycle / Motorcycle Formats)
 */
export function parseMtopPlateNumber(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  // 1. A plate printed next to its label
  const labelled = normalized.match(/(?:PLATE\s*(?:NO\.?|NUMBER|#)|MV\s*FILE\s*NO\.?)\s*[:.-]?\s*(\d{3}\s?[A-Z]{3}|[A-Z]{2,3}\s?\d{3,4}|\d{4}\s?[A-Z]{2})\b/i);
  if (labelled) return labelled[1].replace(/\s+/g, ' ').toUpperCase();

  // 2. Otherwise only when the page holds exactly one thing shaped like a plate (a month and a year are not one)
  const shaped = (normalized.match(/\b(\d{3}[A-Z]{3}|\d{4}[A-Z]{2}|[A-Z]{3}\s?\d{3,4})\b/g) || [])
    .filter((p) => !/^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|PHP|LTO|NOS|SEC|ORD)\s?\d/i.test(p));
  const distinct = [...new Set(shaped.map((p) => p.replace(/\s+/g, ' ')))];
  return distinct.length === 1 ? distinct[0] : '';
}

/**
 * 8. Expiration Date Parser (Supports MTOP, OR, and CR -> MM-DD-YYYY)
 */
export function parseMtopExpiration(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  // Only a date the permit itself calls its end of validity. Other dates (issue, application, receipt) are never taken for it.
  const written =
    normalized.match(/Valid\s*(?:only\s*)?from[^\n]+?\b(?:to|fo|until)\b\W*([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})/i) ||
    normalized.match(/(?:Valid(?:ity)?\s*(?:until|to|up\s*to)|Expiration(?:\s*Date)?|Expiry(?:\s*Date)?|Expires(?:\s*on)?)\W*([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})/i);
  if (written) {
    const month = months.indexOf(written[1].toLowerCase()) + 1;
    const day = Number(written[2]);
    // a month that was not read properly is not guessed
    return month && day >= 1 && day <= 31 ? `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}-${written[3]}` : '';
  }

  const numeric = normalized.match(/(?:Valid(?:ity)?\s*(?:until|to|up\s*to)|Expiration(?:\s*Date)?|Expiry(?:\s*Date)?|Expires(?:\s*on)?)\W*(\d{4}[-/.]\d{2}[-/.]\d{2}|\d{2}[-/.]\d{2}[-/.]\d{4})/i);
  return numeric ? formatDateToMmDdYyyy(numeric[1]) || '' : '';
}

/**
 * 9. OR Number Parser (Extracts OR Number from MTOP / OR)
 */
export function parseMtopOrNumber(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  const match =
    normalized.match(/OR[.\s]*(?:Number|No\.?|#)?[:\s]*(\d{5,12})/i) ||
    normalized.match(/(?:Official\s*Receipt)[.\s]*(?:Number|No\.?|#)?[:\s]*(\d{5,12})/i) ||
    normalized.match(/\bOR\s*#?\s*(\d{5,12})\b/i);

  if (match) {
    return match[1].trim();
  }

  return '';
}

/**
 * 10. Authorized Route / Zone Parser
 */
export function parseMtopAuthorizedRoute(text: string): string {
  if (!text) return '';
  const normalized = normalizeMtopText(text);

  const match =
    normalized.match(/within\s+the\s+jurisdiction\s+of\s+([A-Za-z0-9\s,.-]+?)(?=\.\s*(?:Subject|under|\n|$)|$)/i) ||
    normalized.match(/jurisdiction\s+of\s+([A-Za-z0-9\s,.-]+?)(?=\.\s*(?:Subject|under|\n|$)|$)/i) ||
    normalized.match(/(?:Route|Zone)[:\s]*([A-Za-z0-9\s,.-]{6,60})/i);

  if (match) {
    let route = match[1]
      .replace(/under\s+OR.*/i, '')
      .replace(/Subject\s+to.*/i, '')
      .replace(/^the\s+/i, '')
      .replace(/\.$/, '')
      .replace(/\bOr\.\s*Mindoro\b/i, 'Oriental Mindoro')
      .replace(/\bOr\.\b/i, 'Oriental')
      .trim();
    if (route.length > 4 && !route.toLowerCase().includes('granted to')) {
      return route;
    }
  }
  return '';
}

/**
 * 11. Table Row Parser (Extracts Make, Motor No, Chassis No, Year Model, Plate No from table row)
 */
export function parseMtopTableLine(text: string, currentMake?: string): {
  make?: string;
  motorNumber?: string;
  chassisNumber?: string;
  yearModel?: string;
  plateNumber?: string;
} {
  const result: {
    make?: string;
    motorNumber?: string;
    chassisNumber?: string;
    yearModel?: string;
    plateNumber?: string;
  } = {};

  if (!text) return result;
  const lines = text.split('\n');

  for (const line of lines) {
    const makeMatch = line.match(/\b(KAWASAKI|HONDA|YAMAHA|SUZUKI|BAJAJ|TVS|PIAGGIO|SYM|RUSI|EURO|MOTORSTAR|RATO|KYMCO|BENELLI|HAOJUE|LONCIN)\b/i);
    if (makeMatch) {
      result.make = makeMatch[1].toUpperCase();
      const cleanedLine = line.replace(/\|/g, ' ');
      const tokens = cleanedLine
        .split(/\s+/)
        .map((t) => t.replace(/[^A-Z0-9]/gi, '').trim())
        .filter(Boolean);
      const makeIdx = tokens.findIndex((t) => t.toUpperCase() === result.make);
      if (makeIdx !== -1) {
        const afterMake = tokens.slice(makeIdx + 1);
        // Look for Chassis No. (alphanumeric 14-18 chars)
        const chassisIdx = afterMake.findIndex(
          (t) => t.length >= 14 && t.length <= 18 && /[A-Z]/i.test(t) && /[0-9]/.test(t)
        );
        if (chassisIdx !== -1) {
          result.chassisNumber = afterMake[chassisIdx].toUpperCase();
          // Motor number is column before chassis
          if (chassisIdx > 0) {
            result.motorNumber = afterMake[chassisIdx - 1].toUpperCase();
          }
          // After chassis: Year Model (column 4) and Plate Number (column 5)
          const rest = afterMake.slice(chassisIdx + 1);
          const plateTokens: string[] = [];
          for (const r of rest) {
            if (/^\d{4}$/.test(r) && parseInt(r, 10) >= 1990 && parseInt(r, 10) <= 2035) {
              result.yearModel = r;
            } else if (/^[A-Z0-9]{2,8}$/i.test(r)) {
              plateTokens.push(r.toUpperCase());
            }
          }
          // Check if plateTokens match exact plate formats
          for (const t of plateTokens) {
            if (/^\d{3}[A-Z]{3}$/i.test(t) || /^\d{4}[A-Z]{2}$/i.test(t)) {
              result.plateNumber = t.toUpperCase();
              break;
            }
          }
          if (!result.plateNumber && plateTokens.length >= 2) {
            if (/^[A-Z]{2,3}$/i.test(plateTokens[0]) && /^\d{3,4}$/.test(plateTokens[1])) {
              result.plateNumber = `${plateTokens[0]} ${plateTokens[1]}`.toUpperCase();
            }
          }
          if (!result.plateNumber && plateTokens.length > 0) {
            result.plateNumber = plateTokens[0];
          }
        }
      }
    }
  }

  // Cross-line fallback: if table columns were parsed onto separate lines
  if (!result.chassisNumber) {
    const allTokens = text
      .replace(/\|/g, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/[^A-Z0-9]/gi, '').trim())
      .filter(Boolean);

    const cIdx = allTokens.findIndex(
      (t) =>
        t.length >= 14 &&
        t.length <= 18 &&
        /[A-Z]/i.test(t) &&
        /[0-9]/.test(t) &&
        !/^(OPERATORSPERMIT|REGULATORYBOARD|JURISDICTIONOF|DESCRIPTIONOF)$/i.test(t)
    );

    if (cIdx !== -1) {
      result.chassisNumber = allTokens[cIdx].toUpperCase();
      // Motor number is column before chassis
      if (cIdx > 0 && allTokens[cIdx - 1].length >= 5 && allTokens[cIdx - 1].length <= 16) {
        result.motorNumber = allTokens[cIdx - 1].toUpperCase();
        // Make is column before motor
        if (cIdx > 1) {
          const candMake = allTokens[cIdx - 2].toUpperCase();
          if (/^(KAWASAKI|HONDA|YAMAHA|SUZUKI|BAJAJ|TVS|PIAGGIO|SYM|RUSI|EURO|MOTORSTAR|RATO|KYMCO|BENELLI|HAOJUE|LONCIN)$/i.test(candMake)) {
            result.make = candMake;
          }
        }
      }

      // Look ahead for Year Model and Plate Number
      const restTokens = allTokens.slice(cIdx + 1, cIdx + 6);
      for (const token of restTokens) {
        if (!result.yearModel && /^\d{4}$/.test(token) && parseInt(token, 10) >= 1990 && parseInt(token, 10) <= 2035) {
          result.yearModel = token;
        } else if (!result.plateNumber && (/^\d{3}[A-Z]{3}$/i.test(token) || /^\d{4}[A-Z]{2}$/i.test(token) || /^[A-Z]{2,3}\d{3,4}$/i.test(token))) {
          result.plateNumber = token.toUpperCase();
        }
      }
    }
  }

  if (!result.make) {
    result.make = parseMtopMake(text);
  }

  return result;
}

/**
 * Comprehensive parser for MTOP document text blocks
 */
export function extractAllMtopFields(text: string): Partial<MtopExtractedData> {
  const normalized = normalizeMtopText(text);

  let operatorName = parseMtopOperator(normalized);
  let franchiseNumber = parseMtopFranchiseNumber(normalized);
  let vehicleMake = parseMtopMake(normalized);
  let yearModel = parseMtopYearModel(normalized);
  let chassisNumber = '';
  let motorNumber = '';
  let plateNumber = '';
  const expirationDate = parseMtopExpiration(normalized);
  const orNumber = parseMtopOrNumber(normalized);
  const authorizedRoute = parseMtopAuthorizedRoute(normalized);

  // Table row parser for unit description row (Columns: Make | Motor | Chassis | Year | Plate)
  const tableData = parseMtopTableLine(normalized);
  if (tableData.make) vehicleMake = tableData.make;
  if (tableData.yearModel) yearModel = tableData.yearModel;
  if (tableData.motorNumber) motorNumber = tableData.motorNumber;
  if (tableData.chassisNumber) chassisNumber = tableData.chassisNumber;
  if (tableData.plateNumber) plateNumber = tableData.plateNumber;

  // Fallbacks if table row didn't catch everything
  if (!chassisNumber) chassisNumber = parseMtopChassisNumber(normalized);
  if (!motorNumber) motorNumber = parseMtopMotorNumber(normalized, chassisNumber);
  if (!plateNumber) plateNumber = parseMtopPlateNumber(normalized);

  return {
    operatorName: operatorName || '',
    franchiseNumber: franchiseNumber || '',
    plateNumber: plateNumber || '',
    chassisNumber: chassisNumber || '',
    vehicleMake: vehicleMake || '',
    motorNumber: motorNumber || '',
    yearModel: yearModel || '',
    orNumber: orNumber || '',
    expirationDate: expirationDate || '',
    authorizedRoute: authorizedRoute || '',
  };
}

/** Below this the reader itself is unsure of a word (0-100) */
export const MTOP_MIN_WORD_CONFIDENCE = 70;

export interface ReadWord {
  text: string;
  confidence: number;
}

const bare = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Keeps a value only when every part of it was read with confidence; anything else is left empty for the driver to type. For the expiry date the day and the
 * year are checked (the month is written as a word on the permit and only a correctly spelled one is accepted).
 */
export function keepSureFields(fields: Partial<MtopExtractedData>, words: ReadWord[]): Partial<MtopExtractedData> {
  const sure = words.filter((w) => w.confidence >= MTOP_MIN_WORD_CONFIDENCE).map((w) => bare(w.text));
  const wasRead = (part: string) => sure.some((w) => w.includes(part));
  const allRead = (value: string) => value.split(/[\s,.-]+/).map(bare).filter(Boolean).every(wasRead);
  const [, day = '', year = ''] = (fields.expirationDate || '').split('-');
  const kept = (value: string | undefined) => (value && allRead(value) ? value : '');
  return {
    ...fields,
    operatorName: kept(fields.operatorName),
    franchiseNumber: kept(fields.franchiseNumber),
    plateNumber: kept(fields.plateNumber),
    yearModel: kept(fields.yearModel),
    authorizedRoute: kept(fields.authorizedRoute),
    expirationDate: year && wasRead(year) && wasRead(String(Number(day))) ? fields.expirationDate : '',
  };
}

/** One reading of the page: the fields found in it, limited to what was read with confidence */
async function readFields(worker: any, canvas: HTMLCanvasElement): Promise<Partial<MtopExtractedData>> {
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
  const words: ReadWord[] = (data.blocks || []).flatMap((b: any) => b.paragraphs.flatMap((p: any) => p.lines.flatMap((l: any) => l.words)));
  return keepSureFields(extractAllMtopFields(normalizeMtopText(data.text)), words);
}

/**
 * Executes high-precision OCR extraction on captured MTOP permit image
 */
export async function parseMtopImage(
  imageDataUrl: string,
  onProgress?: OcrProgressCallback,
  rawImageDataUrl?: string
): Promise<MtopOcrExtractionResult> {
  let worker: any = null;

  let operatorName = '';
  let franchiseNumber = '';
  let plateNumber = '';
  let chassisNumber = '';
  let vehicleMake = '';
  let motorNumber = '';
  let yearModel = '';
  let orNumber = '';
  let expirationDate = '';
  let authorizedRoute = '';

  try {
    onProgress?.(25, 'Preparing the on-phone reader');
    worker = await createWorker('eng');

    // Helper to render image onto high-DPI canvas
    const createScaledCanvas = async (url: string): Promise<HTMLCanvasElement> => {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load MTOP image'));
        img.src = url;
      });

      const maxDim = Math.max(img.width || 0, img.height || 0);
      const scale = maxDim < 1800 ? 1800 / (maxDim || 1) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((img.width || 1200) * scale);
      canvas.height = Math.round((img.height || 1600) * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }
      return canvas;
    };

    onProgress?.(25, 'Processing Primary Image');
    const primaryCanvas = await createScaledCanvas(imageDataUrl);

    // STEP 1: Full-document standard pass (PSM 3 accurately parses multi-column blocks and tables)
    onProgress?.(45, 'Scanning Document Structure');
    await worker.setParameters({
      tessedit_pageseg_mode: '3' as any,
      tessedit_char_whitelist: '',
    });

    const extracted = await readFields(worker, primaryCanvas);
    if (extracted.operatorName) operatorName = extracted.operatorName;
    if (extracted.franchiseNumber) franchiseNumber = extracted.franchiseNumber;
    if (extracted.plateNumber) plateNumber = extracted.plateNumber;
    if (extracted.chassisNumber) chassisNumber = extracted.chassisNumber;
    if (extracted.vehicleMake) vehicleMake = extracted.vehicleMake;
    if (extracted.motorNumber) motorNumber = extracted.motorNumber;
    if (extracted.yearModel) yearModel = extracted.yearModel;
    if (extracted.orNumber) orNumber = extracted.orNumber;
    if (extracted.expirationDate) expirationDate = extracted.expirationDate;
    if (extracted.authorizedRoute) authorizedRoute = extracted.authorizedRoute;

    // STEP 1.5: If key fields missing and raw uncropped photo is provided, scan raw photo
    const isMissingKeyFields = !operatorName || !franchiseNumber || !plateNumber;
    if (isMissingKeyFields && rawImageDataUrl && rawImageDataUrl !== imageDataUrl) {
      onProgress?.(65, 'Analyzing Full Document Frame');
      try {
        const rawCanvas = await createScaledCanvas(rawImageDataUrl);

        const rawExtracted = await readFields(worker, rawCanvas);
        if (!operatorName && rawExtracted.operatorName) operatorName = rawExtracted.operatorName;
        if (!franchiseNumber && rawExtracted.franchiseNumber) franchiseNumber = rawExtracted.franchiseNumber;
        if (!plateNumber && rawExtracted.plateNumber) plateNumber = rawExtracted.plateNumber;
        if (!chassisNumber && rawExtracted.chassisNumber) chassisNumber = rawExtracted.chassisNumber;
        if (!vehicleMake && rawExtracted.vehicleMake) vehicleMake = rawExtracted.vehicleMake;
        if (!motorNumber && rawExtracted.motorNumber) motorNumber = rawExtracted.motorNumber;
        if (!yearModel && rawExtracted.yearModel) yearModel = rawExtracted.yearModel;
        if (!expirationDate && rawExtracted.expirationDate) expirationDate = rawExtracted.expirationDate;
        if (!orNumber && rawExtracted.orNumber) orNumber = rawExtracted.orNumber;
      } catch (rawErr) {
        console.warn('[MTOP OCR] Raw frame analysis warning:', rawErr);
      }
    }

    // STEP 2: Sparse layout pass (PSM 11) if fields are still missing
    if (!operatorName || !franchiseNumber || !plateNumber || !expirationDate) {
      onProgress?.(80, 'Analyzing Sparse Text Regions');
      await worker.setParameters({
        tessedit_pageseg_mode: '11' as any,
        tessedit_char_whitelist: '',
      });

      const psm11Extracted = await readFields(worker, primaryCanvas);
      if (!operatorName && psm11Extracted.operatorName) operatorName = psm11Extracted.operatorName;
      if (!franchiseNumber && psm11Extracted.franchiseNumber) franchiseNumber = psm11Extracted.franchiseNumber;
      if (!plateNumber && psm11Extracted.plateNumber) plateNumber = psm11Extracted.plateNumber;
      if (!chassisNumber && psm11Extracted.chassisNumber) chassisNumber = psm11Extracted.chassisNumber;
      if (!vehicleMake && psm11Extracted.vehicleMake) vehicleMake = psm11Extracted.vehicleMake;
      if (!motorNumber && psm11Extracted.motorNumber) motorNumber = psm11Extracted.motorNumber;
      if (!yearModel && psm11Extracted.yearModel) yearModel = psm11Extracted.yearModel;
      if (!expirationDate && psm11Extracted.expirationDate) expirationDate = psm11Extracted.expirationDate;
      if (!orNumber && psm11Extracted.orNumber) orNumber = psm11Extracted.orNumber;
    }

    onProgress?.(100, 'Extraction Complete');
  } catch (err: any) {
    console.error('[MTOP OCR Error]:', err);
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }

  const parsedData: MtopExtractedData = {
    photoUrl: imageDataUrl,
    operatorName: operatorName || '',
    franchiseNumber: franchiseNumber || '',
    plateNumber: plateNumber || '',
    // the chassis number, make, motor number and OR number are read by the local pass but not kept (Batch 12, Rule 28.1: only what the verification needs)
    chassisNumber: '',
    vehicleMake: '',
    motorNumber: '',
    yearModel: yearModel || '',
    orNumber: '',
    expirationDate: expirationDate || '',
    authorizedRoute: authorizedRoute || '',   // only what the permit says; the driver types it otherwise
    scannedAt: new Date().toISOString(),
  };

  const missingFields: string[] = [];
  if (!parsedData.franchiseNumber) missingFields.push('Franchise Number');
  if (!parsedData.operatorName) missingFields.push('Operator Name');
  if (!parsedData.plateNumber) missingFields.push('Plate Number');

  const confidenceScore = Math.round(((10 - missingFields.length) / 10) * 100);

  return {
    data: parsedData,
    isSuccessful: true,
    confidenceScore,
    missingFields,
  };
}
