const pdfParse = require('pdf-parse');
const {
  extractQuotationFromTextWithGemini,
  extractQuotationFromPdfWithGemini,
} = require('./geminiService');

function parseNum(str) {
  if (str === null || str === undefined || str === '') return null;
  const cleaned = String(str).replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normalizeDateString(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return '';
}

function detectCurrency(text = '') {
  if (/₹|\bINR\b|\bRs\.?\b|\bRupees?\b/i.test(text)) return 'INR';
  if (/\$|\bUSD\b/i.test(text)) return 'USD';
  if (/€|\bEUR\b/i.test(text)) return 'EUR';
  if (/£|\bGBP\b/i.test(text)) return 'GBP';
  return 'INR';
}

/**
 * Deterministic regex extractor for text-based PDFs (never invents missing values).
 */
function parseQuotationTextDeterministic(text = '') {
  const matchField = (regex) => {
    const m = text.match(regex);
    return m && m[1] ? m[1].trim() : '';
  };

  const quotationNumber = matchField(
    /(?:Quotation\s*(?:No|Number|#)|Quote\s*(?:No|Number|#)|Ref(?:erence)?\s*(?:No|#))\s*[:\-]?\s*([A-Z0-9\-\/]+)/i
  );
  const clientName = matchField(
    /(?:Client\s*Name|Customer\s*Name|Bill\s*To|Company\s*Name|To)\s*[:\-]\s*([^\r\n]+)/i
  );
  const quotationDateRaw = matchField(
    /(?:Quotation\s*Date|Quote\s*Date|Date)\s*[:\-]\s*(\d{1,4}[\/\-]\d{1,2}[\/\-]\d{1,4})/i
  );
  const expiryDateRaw = matchField(
    /(?:Expiry\s*Date|Valid\s*(?:Until|Till)|Due\s*Date)\s*[:\-]\s*(\d{1,4}[\/\-]\d{1,2}[\/\-]\d{1,4})/i
  );
  const projectName = matchField(
    /(?:Project\s*Name|Project|Subject)\s*[:\-]\s*([^\r\n]+)/i
  );
  const description = matchField(
    /(?:Item\s*(?:\/|\s)*Service\s*Description|Service\s*Description|Description|Particulars)\s*[:\-]\s*([^\r\n]+)/i
  );

  const CURR = '(?:[₹$€£]|INR|USD|EUR|GBP|Rs\\.?)?\\s*';
  const qtyRaw = matchField(/(?:Quantity|Qty)\s*[:\-]\s*(\d+(?:\.\d+)?)/i);
  const unitPriceRaw = matchField(
    new RegExp(`(?:Unit\\s*Price|Rate|Price)\\s*[:\\-]\\s*${CURR}([\\d,]+(?:\\.\\d{1,2})?)`, 'i')
  );
  const subTotalRaw = matchField(
    new RegExp(`(?:Sub\\s*-?\\s*Total|Subtotal)\\s*[:\\-]?\\s*${CURR}([\\d,]+(?:\\.\\d{1,2})?)`, 'i')
  );
  const taxRaw = matchField(
    new RegExp(`(?:GST|Tax(?:\\s*Amount)?|IGST|CGST\\s*\\+?\\s*SGST)\\s*(?:\\(\\s*\\d+%?\\s*\\))?\\s*[:\\-]?\\s*${CURR}([\\d,]+(?:\\.\\d{1,2})?)`, 'i')
  );
  const discountRaw = matchField(
    new RegExp(`(?:Discount)\\s*(?:\\(\\s*\\d+%?\\s*\\))?\\s*[:\\-]?\\s*${CURR}([\\d,]+(?:\\.\\d{1,2})?)`, 'i')
  );
  const totalRaw = matchField(
    new RegExp(`\\b(?:Final\\s*Total\\s*Amount|Grand\\s*Total|Total\\s*Amount|Net\\s*Total|Total)\\b\\s*[:\\-]?\\s*${CURR}([\\d,]+(?:\\.\\d{1,2})?)`, 'i')
  );

  return {
    quotationNumber,
    clientName,
    quotationDate: normalizeDateString(quotationDateRaw),
    expiryDate: normalizeDateString(expiryDateRaw),
    projectName,
    description,
    quantity: parseNum(qtyRaw),
    unitPrice: parseNum(unitPriceRaw),
    subTotal: parseNum(subTotalRaw),
    taxAmount: parseNum(taxRaw),
    discount: parseNum(discountRaw),
    totalAmount: parseNum(totalRaw),
    currency: detectCurrency(text),
  };
}

function mergeAndValidate(primary = {}, fallback = {}, rawText = '', extractionMethod = 'Text') {
  const pickStr = (a, b) => (a && String(a).trim()) || (b && String(b).trim()) || '';
  const pickNum = (a, b) => {
    const na = parseNum(a);
    if (na !== null) return na;
    return parseNum(b);
  };

  const fields = {
    quotationNumber: pickStr(primary.quotationNumber, fallback.quotationNumber),
    clientName: pickStr(primary.clientName, fallback.clientName),
    quotationDate: normalizeDateString(pickStr(primary.quotationDate, fallback.quotationDate)),
    expiryDate: normalizeDateString(pickStr(primary.expiryDate, fallback.expiryDate)),
    projectName: pickStr(primary.projectName, fallback.projectName),
    description: pickStr(primary.description, fallback.description),
    quantity: pickNum(primary.quantity, fallback.quantity),
    unitPrice: pickNum(primary.unitPrice, fallback.unitPrice),
    subTotal: pickNum(primary.subTotal, fallback.subTotal),
    taxAmount: pickNum(primary.taxAmount, fallback.taxAmount),
    discount: pickNum(primary.discount, fallback.discount),
    totalAmount: pickNum(primary.totalAmount, fallback.totalAmount),
    currency: pickStr(primary.currency, fallback.currency) || detectCurrency(rawText) || 'INR',
  };

  const uncertainFields = new Set(Array.isArray(primary.uncertainFields) ? primary.uncertainFields : []);

  ['quotationNumber', 'clientName', 'quotationDate', 'description', 'subTotal', 'totalAmount'].forEach((f) => {
    const val = fields[f];
    if (val === '' || val === null || val === undefined) {
      uncertainFields.add(f);
    }
  });

  // Validate totalAmount against subTotal + taxAmount - discount
  let totalValidation = { isValid: true, expectedTotal: fields.totalAmount, message: 'Totals verified.' };
  if (fields.subTotal !== null && fields.totalAmount !== null) {
    const tax = fields.taxAmount || 0;
    const disc = fields.discount || 0;
    const expected = Math.round((fields.subTotal + tax - disc) * 100) / 100;
    if (Math.abs(expected - fields.totalAmount) > 1) {
      totalValidation = {
        isValid: false,
        expectedTotal: expected,
        message: `Total (${fields.totalAmount}) does not match Subtotal (${fields.subTotal}) + Tax (${tax}) - Discount (${disc}) = ${expected}. Please review.`,
      };
      uncertainFields.add('totalAmount');
    }
  }

  return {
    ...fields,
    extractionMethod,
    extractionStatus:
      uncertainFields.size > 0
        ? 'Needs Review'
        : extractionMethod === 'OCR'
        ? 'Extracted (OCR)'
        : 'Extracted (Text)',
    uncertainFields: Array.from(uncertainFields),
    totalValidation,
    rawTextPreview: rawText ? rawText.slice(0, 1500) : '',
  };
}

/**
 * Extract structured quotation data from a PDF buffer:
 * 1. Text-based PDFs -> pdf-parse + deterministic regex + Gemini text refinement
 * 2. Scanned / image-based PDFs -> Gemini multimodal PDF OCR
 */
async function extractQuotationPdf(pdfBuffer) {
  let rawText = '';
  try {
    const parsed = await pdfParse(pdfBuffer);
    rawText = (parsed?.text || '').trim();
  } catch (err) {
    console.error('pdf-parse error:', err.message);
  }

  // Scanned / image-based PDF detection (< 30 non-whitespace characters)
  const meaningfulChars = rawText.replace(/\s+/g, '').length;
  if (meaningfulChars < 30) {
    const ocrResult = await extractQuotationFromPdfWithGemini(pdfBuffer);
    if (ocrResult) {
      return mergeAndValidate(ocrResult, {}, rawText, 'OCR');
    }
    return mergeAndValidate(
      { uncertainFields: ['quotationNumber', 'clientName', 'quotationDate', 'description', 'subTotal', 'totalAmount'] },
      {},
      rawText,
      'OCR'
    );
  }

  const deterministic = parseQuotationTextDeterministic(rawText);
  // Skip slow Gemini call when deterministic extraction already captured all key fields cleanly
  const hasCoreDeterministic =
    Boolean(deterministic.quotationNumber) &&
    Boolean(deterministic.clientName) &&
    deterministic.totalAmount !== null;

  const geminiText = hasCoreDeterministic
    ? null
    : await extractQuotationFromTextWithGemini(rawText);
  return mergeAndValidate(geminiText || {}, deterministic, rawText, 'Text');
}

module.exports = {
  extractQuotationPdf,
  parseQuotationTextDeterministic,
};
