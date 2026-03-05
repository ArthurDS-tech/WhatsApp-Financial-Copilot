function escapeCsvField(value) {
  const text = String(value ?? '');
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')];

  for (const row of rows) {
    const line = headers.map((header) => escapeCsvField(row[header])).join(',');
    lines.push(line);
  }

  return `${lines.join('\n')}\n`;
}

module.exports = { toCsv };
