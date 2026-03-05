const { subDays, format } = require('date-fns');

function sanitizeText(text) {
  return String(text || '').trim().replace(/[<>]/g, '');
}

function normalizePhone(phone) {
  if (!phone) return '';
  return phone.replace('whatsapp:', '').replace(/\s+/g, '');
}

function parseBrazilianNumber(rawValue) {
  if (rawValue === null || rawValue === undefined) return null;
  const cleaned = String(rawValue)
    .replace(/r\$/gi, '')
    .replace(/reais?/gi, '')
    .replace(/\./g, '')
    .replace(',', '.')
    .replace(/[^0-9.-]/g, '');
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function parseRelativeDate(text) {
  const lower = String(text || '').toLowerCase();
  const today = new Date();

  if (lower.includes('anteontem')) return format(subDays(today, 2), 'yyyy-MM-dd');
  if (lower.includes('ontem')) return format(subDays(today, 1), 'yyyy-MM-dd');
  if (lower.includes('hoje')) return format(today, 'yyyy-MM-dd');

  const match = lower.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (match) {
    const day = String(match[1]).padStart(2, '0');
    const month = String(match[2]).padStart(2, '0');
    const year = match[3] ? String(match[3]).padStart(4, '20') : String(today.getFullYear());
    return `${year}-${month}-${day}`;
  }

  return format(today, 'yyyy-MM-dd');
}

module.exports = {
  sanitizeText,
  normalizePhone,
  parseBrazilianNumber,
  parseRelativeDate
};
