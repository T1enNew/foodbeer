import React from 'react';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
  displayValue?: string;
}

/** Biểu đồ tròn Donut SVG sắc nét, chuẩn Dashboard hiện đại */
export function DonutChartCard({
  title,
  subtitle,
  centerValue,
  centerLabel,
  segments,
}: {
  title: string;
  subtitle?: string;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
}) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  let accumulated = 0;

  return (
    <div className="flex flex-col justify-between rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm">
      <div>
        <h3 className="font-display text-lg font-bold text-[#231914]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-[#746358]">{subtitle}</p>}
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        <div className="relative h-40 w-40 shrink-0">
          <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="#F3ECE1"
              strokeWidth="18"
            />
            {total > 0 &&
              segments.map((seg) => {
                const ratio = Math.max(0, seg.value) / total;
                const dash = ratio * circumference;
                const offset = -accumulated * circumference;
                accumulated += ratio;
                if (dash <= 0) return null;
                return (
                  <circle
                    key={seg.label}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="18"
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={offset}
                    strokeLinecap="butt"
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-black tabular-nums text-[#231914]">{centerValue}</span>
            <span className="text-[11px] font-semibold text-[#8A796E]">{centerLabel}</span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-2.5 text-xs">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
            return (
              <div key={seg.label} className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate font-semibold text-[#4A3B33]">{seg.label}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="font-extrabold text-[#231914]">
                    {seg.displayValue ?? seg.value}
                  </span>
                  <span className="w-9 text-right text-[11px] font-bold text-[#8A796E]">
                    {pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface VerticalBarDatum {
  label: string;
  value: number;
  displayValue: string;
  color: string;
  subLabel?: string;
}

/** Biểu đồ cột đứng chuẩn Dashboard với vạch chia lưới và nhãn giá trị căn rõ ràng */
export function VerticalBarChartCard({
  title,
  subtitle,
  data,
  action,
}: {
  title: string;
  subtitle?: string;
  data: VerticalBarDatum[];
  action?: React.ReactNode;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="flex flex-col justify-between rounded-3xl border border-[#E8DDD0] bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold text-[#231914]">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-[#746358]">{subtitle}</p>}
        </div>
        {action}
      </div>

      <div className="mt-6">
        <div className="relative grid h-48 items-end gap-3 border-b border-[#EFE6DA] pb-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))` }}>
          {/* Vạch lưới mờ ngang */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[#F5EFE6]" />
          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-[#F5EFE6]" />
          <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-[#F5EFE6]" />

          {data.map((d) => {
            const pct = Math.max(d.value > 0 ? 10 : 3, Math.round((d.value / maxVal) * 100));
            return (
              <div key={d.label} className="relative z-10 flex h-full flex-col items-center justify-end gap-1.5">
                <span className="text-[11px] font-extrabold tabular-nums text-[#231914]">
                  {d.displayValue}
                </span>
                <div className="flex h-36 w-full max-w-[56px] items-end justify-center rounded-t-xl bg-[#FAF7F2]">
                  <div
                    className="w-full rounded-t-xl transition-all duration-500"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: d.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div
          className="mt-2.5 grid gap-3 text-center"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))` }}
        >
          {data.map((d) => (
            <div key={d.label} className="min-w-0">
              <div className="truncate text-xs font-bold text-[#231914]">{d.label}</div>
              {d.subLabel && (
                <div className="truncate text-[10.5px] font-medium text-[#8A796E]">
                  {d.subLabel}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
