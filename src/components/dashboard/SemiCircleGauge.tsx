import type { GaugeColor } from '../../types/database';

interface SemiCircleGaugeProps {
  value: number | null;
  color: GaugeColor;
  size?: 'lg' | 'sm';
  label?: string;
  hasIssueOverride?: boolean;
}

const COLOR_MAP: Record<GaugeColor, { stroke: string; text: string; bgBadge: string }> = {
  gray: { stroke: '#94A3B8', text: 'text-slate-500', bgBadge: 'bg-slate-100 text-slate-600' },
  red: { stroke: '#DC2626', text: 'text-red-700', bgBadge: 'bg-red-100 text-red-800' },
  amber: { stroke: '#D97706', text: 'text-amber-700', bgBadge: 'bg-amber-100 text-amber-800' },
  green: { stroke: '#16A34A', text: 'text-emerald-700', bgBadge: 'bg-emerald-100 text-emerald-800' },
};

const COLOR_THAI_LABEL: Record<GaugeColor, string> = {
  gray: 'ยังไม่มีงาน',
  red: 'ต้องติดตามเร่งด่วน',
  amber: 'กำลังดำเนินการ',
  green: 'อยู่ในเกณฑ์ดี',
};

export function SemiCircleGauge({
  value,
  color,
  size = 'sm',
  label = 'ความคืบหน้าเฉลี่ย',
  hasIssueOverride = false,
}: SemiCircleGaugeProps) {
  const isLarge = size === 'lg';
  const width = isLarge ? 220 : 128;
  const height = isLarge ? 124 : 74;
  const strokeWidth = isLarge ? 20 : 12;
  const radius = isLarge ? 86 : 48;
  const cx = width / 2;
  const cy = isLarge ? 108 : 64;

  const arcLength = Math.PI * radius;
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const dashOffset = arcLength * (1 - clamped / 100);
  const palette = COLOR_MAP[color];

  const ariaLabel =
    value === null
      ? `${label}: ยังไม่มีงาน`
      : `${label}: ${clamped}% (${COLOR_THAI_LABEL[color]})`;

  return (
    <div className="flex flex-col items-center">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="overflow-visible"
      >
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {value !== null && clamped > 0 && (
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={palette.stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        )}
        <text
          x={cx}
          y={isLarge ? cy - 12 : cy - 6}
          textAnchor="middle"
          className={`fill-current font-bold ${palette.text}`}
          style={{ fontSize: isLarge ? (value === null ? '18px' : '38px') : value === null ? '11px' : '22px' }}
        >
          {value === null ? 'ยังไม่มีงาน' : `${clamped}%`}
        </text>
        {isLarge && value !== null && (
          <text
            x={cx}
            y={cy + 10}
            textAnchor="middle"
            className="fill-slate-500"
            style={{ fontSize: '12px', fontWeight: 500 }}
          >
            {label}
          </text>
        )}
      </svg>

      {hasIssueOverride && value !== null && value >= 40 && color === 'red' && (
        <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${palette.bgBadge}`}>
          มีงานติดปัญหา/เกินกำหนด
        </span>
      )}
    </div>
  );
}
