export interface ReportCsvRow {
  index: number;
  title: string;
  description: string;
  assigneeName: string;
  position: string;
  unit: string;
  accountStatus: string;
  dueDateThai: string;
  statusThai: string;
  overdueLabel: string;
  progress: number;
  note: string;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Escapes CSV cells per RFC 4180 and neutralizes Excel/Sheets formula injection
 * for values starting with =, +, -, @, tab, or CR (even after leading spaces).
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  const needsFormulaGuard =
    FORMULA_PREFIX_RE.test(str) || FORMULA_PREFIX_RE.test(str.trimStart());
  if (needsFormulaGuard) {
    str = `'${str}`;
  }

  const needsQuotes =
    needsFormulaGuard ||
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildReportCsv(rows: ReportCsvRow[]): string {
  const headers = [
    'ลำดับ',
    'ชื่องาน',
    'รายละเอียด',
    'ผู้รับผิดชอบ',
    'ตำแหน่ง',
    'หน่วยงาน',
    'สถานะบัญชี',
    'กำหนดส่ง (พ.ศ.)',
    'สถานะงาน',
    'เกินกำหนด',
    'ความคืบหน้า (%)',
    'หมายเหตุ',
  ];

  const lines = [headers.map((h) => sanitizeCsvCell(h)).join(',')];

  for (const row of rows) {
    lines.push(
      [
        row.index,
        row.title,
        row.description,
        row.assigneeName,
        row.position,
        row.unit,
        row.accountStatus,
        row.dueDateThai,
        row.statusThai,
        row.overdueLabel,
        row.progress,
        row.note,
      ]
        .map((cell) => sanitizeCsvCell(cell))
        .join(','),
    );
  }

  // Prepend UTF-8 BOM for proper Thai character rendering in Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
