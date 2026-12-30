import { GoogleGenAI } from '@google/genai';
import '../config/env.js'; // loads server/.env from an explicit path before the API key is read

/**
 * Data minimization (Rule 28.1, Batch 12): the OCR extracts ONLY the fields the verification needs. For the MTOP: the operator, the franchise number, the plate and the
 * expiry. The make, engine number, chassis number and issue date are not asked for and not kept.
 */
export interface MtopParsedData {
  operatorName: string;
  franchiseNumber: string;
  plateNumber: string;
  expirationDate: string;
  rawConfidence?: number;
}

const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

/**
 * Extracts MTOP data using Gemini Vision with structured JSON output
 */
export async function extractMtopWithGemini(
  imageBuffer: Buffer,
  mimeType = 'image/jpeg'
): Promise<{ success: boolean; data?: MtopParsedData; error?: string }> {
  if (!ai || !apiKey) {
    return {
      success: false,
      error: 'GEMINI_API_KEY is not configured in server/.env. Please add your free Google AI Studio API key to enable high-accuracy Gemini OCR.',
    };
  }

  try {
    const base64Image = imageBuffer.toString('base64');

    const prompt = `You are an expert document understanding engine for Philippine government transport documents.
Analyze this image of a Motorized Tricycle Operator's Permit (MTOP) / Tricycle Franchise Permit (often from Calapan City or other Philippine LGUs).
Extract the permit details with high precision even if there are official wet ink stamps, dot-matrix typography, signatures, folds, or angled captures.

Return ONLY a valid JSON object with EXACTLY these keys:
{
  "operatorName": string, // Full name of the operator/grantee/owner (in UPPERCASE)
  "franchiseNumber": string, // The 3 to 6-digit MTOP / Franchise / Case number
  "plateNumber": string, // Plate number or MV file number
  "expirationDate": string // Expiration or validity date formatted as MM/DD/YYYY
}

Extract nothing else: do not read or return the engine number, chassis number, make or any other field.

Do not include markdown fences, code blocks, or extra commentary. Return only the JSON object.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                data: base64Image,
                mimeType,
              },
            },
          ],
        },
      ],
    });

    const text = response.text || '';
    const cleanJson = text.replace(/```json/gi, '').replace(/```/g, '').trim();
    const parsed: MtopParsedData = JSON.parse(cleanJson);

    return {
      success: true,
      data: parsed,
    };
  } catch (err: any) {
    console.error('[geminiOcrService] MTOP Extraction Error:', err);
    return {
      success: false,
      error: err.message || 'Failed to extract MTOP details with Gemini.',
    };
  }
}
