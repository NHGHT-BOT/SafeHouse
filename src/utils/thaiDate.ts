const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatThaiDate(input: string | Date): string {
  const date = typeof input === 'string' ? parseIsoDateSafe(input) : input;
  if (Number.isNaN(date.getTime())) return '-';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '0');
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  const buddhistYear = year + 543;

  return `${day} ${THAI_MONTHS[month - 1]} ${buddhistYear}`;
}

function parseIsoDateSafe(input: string): Date {
  // Treat pure YYYY-MM-DD as Bangkok noon to avoid UTC midnight day-shift issues
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return new Date(`${input}T12:00:00+07:00`);
  }
  return new Date(input);
}

export function getBangkokTodayIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function addDaysToIso(baseIso: string, days: number): string {
  const d = parseIsoDateSafe(baseIso);
  d.setUTCDate(d.getUTCDate() + days);
  return getBangkokTodayIso(d);
}

export function getEndOfMonthIso(baseIso: string): string {
  const [yStr, mStr] = baseIso.split('-');
  const year = Number(yStr);
  const month = Number(mStr); // 1-12
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}
