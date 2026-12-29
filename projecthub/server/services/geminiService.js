const axios = require('axios');

const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

async function postToGeminiWithFallback(apiKey, body, timeout = 30000) {
  for (const model of GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey.trim()
      )}`;
      return await axios.post(url, body, {
        headers: { 'Content-Type': 'application/json' },
        timeout,
      });
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.error?.message || err.message;
      console.error(`Gemini (${model}) failed:`, msg);
      if (model === GEMINI_MODELS[GEMINI_MODELS.length - 1] || (status && status < 500 && status !== 429)) {
        throw err;
      }
    }
  }
  return null;
}

/**
 * Call Google Gemini API from the backend only (never exposing GEMINI_API_KEY to the frontend).
 * Returns null if GEMINI_API_KEY is not configured or request fails.
 */
async function callGemini(promptText, systemInstruction = '') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }

  try {
    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: promptText }],
        },
      ],
      ...(systemInstruction
        ? {
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
          }
        : {}),
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 1024,
      },
    };

    const res = await postToGeminiWithFallback(apiKey, body, 30000);
    const text = res?.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? text.trim() : null;
  } catch (err) {
    return null;
  }
}

const EXPENSE_EXTRACTION_PROMPT = [
  'You are an accurate financial expense extractor for a company project management system.',
  'The user may speak or write in English, Tamil, or Tanglish (Tamil written in English letters).',
  'CRITICAL RULES:',
  '1. Never invent missing fields. If project, date, or paymentMethod is not explicitly stated, set it to null or "".',
  '2. If multiple expenses are mentioned in one sentence (e.g. "I spent 500 rupees for project travel and 200 rupees for food"), extract EACH item separately in the "expenses" array and compute "totalAmount".',
  '3. List any unclear or missing fields in "unclearFields" (e.g. ["project", "paymentMethod"]).',
  '4. Return ONLY valid JSON matching this exact schema:',
  '{',
  '  "transcript": "exact verbatim transcription of what was said",',
  '  "expenses": [',
  '    {',
  '      "amount": number or null,',
  '      "category": "Food | Utilities | Software | Travel | Salary | Hardware | Marketing | Operations | Other",',
  '      "description": "concise expense description",',
  '      "date": "YYYY-MM-DD or empty string if not mentioned",',
  '      "project": "project name if mentioned or empty string",',
  '      "paymentMethod": "Cash | UPI | Card | Bank Transfer | Company Account | Other | empty string if not mentioned"',
  '    }',
  '  ],',
  '  "totalAmount": number,',
  '  "unclearFields": ["list of missing/unclear fields to confirm"]',
  '}',
].join('\n');

function normalizeExtractedPayload(parsed, fallbackTranscript = '', source = 'gemini') {
  const items = Array.isArray(parsed?.expenses) ? parsed.expenses : [];
  const normalizedItems = items.map((it) => ({
    amount: it.amount !== undefined && it.amount !== null ? Number(it.amount) || 0 : 0,
    category: String(it.category || 'Other').trim(),
    description: String(it.description || '').trim(),
    date: String(it.date || '').trim(),
    project: String(it.project || '').trim(),
    paymentMethod: String(it.paymentMethod || '').trim(),
  }));

  const totalAmount = normalizedItems.reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
  const unclearFields = Array.isArray(parsed?.unclearFields)
    ? parsed.unclearFields.map((f) => String(f))
    : [];

  return {
    transcript: String(parsed?.transcript || fallbackTranscript || '').trim(),
    expenses: normalizedItems,
    totalAmount,
    unclearFields,
    source,
  };
}

/**
 * Transcribe & extract structured multi-item expense details from Tamil, Tanglish, or English audio using Gemini API.
 */
async function parseExpenseAudioWithGemini(audioBuffer, mimeType = 'audio/webm') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }

  try {
    const base64Audio = audioBuffer.toString('base64');
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: EXPENSE_EXTRACTION_PROMPT },
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: base64Audio,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json',
      },
    };

    const res = await postToGeminiWithFallback(apiKey, body, 30000);
    const rawText = res?.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText.replace(/```json|```/gi, '').trim());
    return normalizeExtractedPayload(parsed, '', 'gemini-audio');
  } catch (err) {
    console.error('Gemini Audio parse failed:', err.response?.data?.error?.message || err.message);
    return null;
  }
}

/**
 * Extract structured multi-item expense details from text using Gemini API.
 */
async function parseExpenseTextWithGemini(transcript) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim() || !transcript.trim()) {
    return null;
  }

  try {
    const rawText = await callGemini(
      `${EXPENSE_EXTRACTION_PROMPT}\n\nSpoken/written sentence:\n"${transcript.trim()}"`,
      'Return strict JSON only.'
    );
    if (!rawText) return null;
    const parsed = JSON.parse(rawText.replace(/```json|```/gi, '').trim());
    return normalizeExtractedPayload(parsed, transcript, 'gemini-text');
  } catch {
    return null;
  }
}

const QUOTATION_EXTRACTION_PROMPT = [
  'You are an accurate B2B quotation PDF data extractor.',
  'Extract ONLY information that is explicitly present in the provided quotation document/text.',
  'CRITICAL RULES:',
  '1. NEVER invent or guess missing values. If a field is not present, return null for numbers or "" for strings.',
  '2. Return ONLY valid JSON with these exact keys:',
  '{',
  '  "quotationNumber": "string or empty",',
  '  "clientName": "string or empty",',
  '  "quotationDate": "YYYY-MM-DD or empty",',
  '  "expiryDate": "YYYY-MM-DD or empty",',
  '  "projectName": "string or empty",',
  '  "description": "primary item/service description or empty",',
  '  "quantity": number or null,',
  '  "unitPrice": number or null,',
  '  "subTotal": number or null,',
  '  "taxAmount": number or null,',
  '  "discount": number or null,',
  '  "totalAmount": number or null,',
  '  "currency": "INR | USD | EUR | GBP | empty",',
  '  "uncertainFields": ["list of any unclear or unreadable field names"]',
  '}',
].join('\n');

async function extractQuotationFromTextWithGemini(rawText) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim() || !rawText || !rawText.trim()) return null;

  try {
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${QUOTATION_EXTRACTION_PROMPT}\n\nQuotation Text:\n"""\n${rawText.slice(0, 12000)}\n"""`,
            },
          ],
        },
      ],
      systemInstruction: { parts: [{ text: 'Return strict JSON only.' }] },
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json',
      },
    };
    const res = await postToGeminiWithFallback(apiKey, body, 8000);
    const resText = res?.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!resText) return null;
    return JSON.parse(resText.replace(/```json|```/gi, '').trim());
  } catch {
    return null;
  }
}

async function extractQuotationFromPdfWithGemini(pdfBuffer) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim() || !pdfBuffer) return null;

  try {
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: QUOTATION_EXTRACTION_PROMPT },
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: pdfBuffer.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json',
      },
    };
    const res = await postToGeminiWithFallback(apiKey, body, 22000);
    const raw = res?.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    return JSON.parse(raw.replace(/```json|```/gi, '').trim());
  } catch (err) {
    console.error('Gemini PDF OCR failed:', err.response?.data?.error?.message || err.message);
    return null;
  }
}

module.exports = {
  callGemini,
  parseExpenseAudioWithGemini,
  parseExpenseTextWithGemini,
  extractQuotationFromTextWithGemini,
  extractQuotationFromPdfWithGemini,
};
