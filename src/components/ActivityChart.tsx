import { useState } from 'react';
import type { DailyActivityPoint } from '../../shared/adminAnalytics';

interface ActivityChartProps {
  series: DailyActivityPoint[];
  range: 7 | 30;
  onRangeChange: (range: 7 | 30) => void;
  labels: {
    title: string;
    subtitle: string;
    newUsers: string;
    games: string;
    days7: string;
    days30: string;
    empty: string;
  };
}

export function ActivityChart({
  series,
  range,
  onRangeChange,
  labels,
}: ActivityChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const totalUsers = series.reduce((sum, p) => sum + p.newUsers, 0);
  const totalGames = series.reduce((sum, p) => sum + p.games, 0);
  const maxVal = Math.max(
    1,
    ...series.map((p) => Math.max(p.newUsers, p.games)),
  );
  const yStep = Math.max(1, Math.ceil(maxVal / 4));
  const yMax = yStep * 4;
  const yTicks = [0, yStep, yStep * 2, yStep * 3, yMax];

  const width = 680;
  const height = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const count = Math.max(1, series.length);
  const slotW = plotW / count;
  const barGap = range === 7 ? 6 : 2;
  const barW = Math.max(3, Math.min(20, (slotW - barGap - (range === 7 ? 14 : 4)) / 2));

  const xLabelStride = range === 7 ? 1 : 5;
  const hovered = hoveredIdx !== null ? series[hoveredIdx] ?? null : null;

  return (
    <section
      data-testid="admin-activity-chart"
      className="rounded-xl border border-white/8 bg-[#171C2B] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-[#F4F5FA]">{labels.title}</h3>
          <p className="mt-0.5 text-xs text-[#9299AD]">{labels.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-[#C2C9DC]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#7657FF]" />
              <span>{labels.newUsers}:</span>
              <strong className="font-semibold tabular-nums text-[#F4F5FA]">
                {totalUsers}
              </strong>
            </span>
            <span className="flex items-center gap-1.5 text-[#C2C9DC]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#28C5FF]" />
              <span>{labels.games}:</span>
              <strong className="font-semibold tabular-nums text-[#F4F5FA]">
                {totalGames}
              </strong>
            </span>
          </div>

          <div
            role="group"
            aria-label={labels.title}
            className="inline-flex rounded-lg border border-white/10 bg-[#111522] p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => onRangeChange(7)}
              aria-pressed={range === 7}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                range === 7
                  ? 'bg-[#7657FF] text-white'
                  : 'text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {labels.days7}
            </button>
            <button
              type="button"
              onClick={() => onRangeChange(30)}
              aria-pressed={range === 30}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                range === 30
                  ? 'bg-[#7657FF] text-white'
                  : 'text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {labels.days30}
            </button>
          </div>
        </div>
      </div>

      <div className="relative mt-4">
        <div className="mb-1 flex h-5 items-center justify-end text-xs tabular-nums text-[#C2C9DC]">
          {hovered ? (
            <div className="flex items-center gap-3 rounded-md border border-white/10 bg-[#111522] px-2.5 py-0.5">
              <span className="font-mono text-[#9299AD]">{hovered.dateKey}</span>
              <span className="text-[#7657FF]">
                {labels.newUsers}: <strong>{hovered.newUsers}</strong>
              </span>
              <span className="text-[#28C5FF]">
                {labels.games}: <strong>{hovered.games}</strong>
              </span>
            </div>
          ) : totalUsers === 0 && totalGames === 0 ? (
            <span className="text-[#9299AD]">{labels.empty}</span>
          ) : null}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full select-none overflow-visible"
          role="img"
          aria-label={labels.title}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {yTicks.map((tick) => {
            const y = padTop + plotH - (tick / yMax) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={tick === 0 ? '0.28' : '0.14'}
                  strokeDasharray={tick === 0 ? undefined : '3 4'}
                  className="text-[#9299AD]"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  className="fill-current tabular-nums text-[#9299AD]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {series.map((point, idx) => {
            const centerX = padLeft + slotW * idx + slotW / 2;
            const userH = (point.newUsers / yMax) * plotH;
            const gameH = (point.games / yMax) * plotH;
            const userX = centerX - barGap / 2 - barW;
            const gameX = centerX + barGap / 2;
            const isHovered = hoveredIdx === idx;
            const showLabel =
              idx % xLabelStride === 0 || idx === series.length - 1;

            return (
              <g
                key={point.dateKey}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + slotW * idx}
                  y={padTop}
                  width={slotW}
                  height={plotH}
                  fill="currentColor"
                  fillOpacity={isHovered ? '0.08' : '0'}
                  rx="4"
                  className="text-[#9299AD]"
                />
                <rect
                  x={userX}
                  y={padTop + plotH - userH}
                  width={barW}
                  height={Math.max(point.newUsers > 0 ? 2 : 0, userH)}
                  rx={range === 7 ? 3 : 1.5}
                  fill="#7657FF"
                  fillOpacity={hoveredIdx !== null && !isHovered ? 0.55 : 0.95}
                />
                <rect
                  x={gameX}
                  y={padTop + plotH - gameH}
                  width={barW}
                  height={Math.max(point.games > 0 ? 2 : 0, gameH)}
                  rx={range === 7 ? 3 : 1.5}
                  fill="#28C5FF"
                  fillOpacity={hoveredIdx !== null && !isHovered ? 0.55 : 0.95}
                />
                {showLabel && (
                  <text
                    x={centerX}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="10"
                    className="fill-current tabular-nums text-[#9299AD]"
                  >
                    {point.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
