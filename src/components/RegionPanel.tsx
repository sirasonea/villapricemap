"use client";

import { apiFetch } from "@/lib/apiFetch";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RegionTrend } from "@/lib/data/types";
import { formatPpp } from "@/lib/format";
import { REGION_LABEL } from "@/lib/mapLevels";

type Month = RegionTrend["months"][number];

const PERIODS = [
  { months: 12, label: "1년" },
  { months: 36, label: "3년" },
  { months: 60, label: "5년" },
] as const;

/** A month with fewer trades than this is shown faded (PRD 3.4). */
const LOW_CONFIDENCE = 3;

const ymLabel = (ym: string) => `${ym.slice(2, 4)}.${ym.slice(4)}`;
const ymLong = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(4))}월`;

/** Trimmed average over several months (same rule as the stored stats). */
function avgOf(months: Month[]): number | null {
  const sum = months.reduce((a, m) => a + m.trimmedSum, 0);
  const n = months.reduce((a, m) => a + m.trimmedCount, 0);
  return n ? sum / n : null;
}

async function fetchTrend(code: string): Promise<RegionTrend> {
  const res = await apiFetch(`/api/regions/${code}`);
  if (!res.ok) throw new Error(`지역 추이를 불러오지 못했습니다 (${res.status})`);
  return res.json();
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-zinc-50 px-3 py-2">
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className="text-base font-semibold tabular-nums text-zinc-900">{value}</div>
      {sub && <div className="text-[11px] tabular-nums">{sub}</div>}
    </div>
  );
}

/** 지역 추이: 데스크톱은 오른쪽 패널, 모바일은 하단 시트. */
export default function RegionPanel({
  code,
  onClose,
  onZoomIn,
}: {
  code: string;
  onClose: () => void;
  onZoomIn?: () => void;
}) {
  const { data, error, isPending } = useQuery({ queryKey: ["region", code], queryFn: () => fetchTrend(code) });
  const [period, setPeriod] = useState<number>(36);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const view = useMemo(() => {
    if (!data) return null;
    const all = data.months;
    const months = all.slice(-period);
    const last12 = all.slice(-12);
    const prev12 = all.slice(-24, -12);
    const cur = avgOf(last12);
    const prev = prev12.length === 12 ? avgOf(prev12) : null;
    return {
      months,
      count: months.reduce((a, m) => a + m.count, 0),
      avg: avgOf(months),
      yoy: cur != null && prev != null ? ((cur - prev) / prev) * 100 : null,
      from: months[0]?.ym,
      to: months.at(-1)?.ym,
      chart: months.map((m) => ({ ...m, label: ymLabel(m.ym) })),
    };
  }, [data, period]);

  const region = data?.region;

  return (
    <aside
      aria-label="지역 거래 추이"
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[70dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-[26rem] md:rounded-2xl"
    >
      <header className="flex items-start justify-between gap-3 border-b border-zinc-100 p-4">
        <div className="min-w-0">
          <div className="text-xs text-zinc-500">{region ? `${REGION_LABEL[region.level]} 단위 거래 추이` : " "}</div>
          <h2 className="truncate text-lg font-semibold text-zinc-900">
            {region?.name ?? (isPending ? "불러오는 중…" : "지역 정보")}
          </h2>
        </div>
        <div className="flex items-center gap-1">
          {onZoomIn && (
            <button
              type="button"
              onClick={onZoomIn}
              className="rounded-full border border-zinc-200 px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
            >
              확대해서 보기
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-full p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            ✕
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        {error && <p className="text-sm text-red-600">{(error as Error).message}</p>}

        <div role="group" aria-label="기간" className="mb-3 inline-flex rounded-full bg-zinc-100 p-0.5 text-sm">
          {PERIODS.map((p) => (
            <button
              key={p.months}
              type="button"
              aria-pressed={period === p.months}
              onClick={() => setPeriod(p.months)}
              className={`rounded-full px-3 py-1 font-medium ${
                period === p.months ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {view && (
          <>
            <p className="mb-2 text-xs text-zinc-500">
              {view.from && view.to && `${ymLong(view.from)} ~ ${ymLong(view.to)}`}
              {view.months.length < period && " (데이터가 있는 기간만)"}
            </p>
            <div className="mb-5 grid grid-cols-3 gap-2">
              <Stat label="거래 건수" value={`${view.count.toLocaleString("ko-KR")}건`} />
              <Stat label="평균 평당가" value={view.avg != null ? `${formatPpp(view.avg)}` : "-"} />
              <Stat
                label="전년 대비"
                value={view.yoy != null ? `${view.yoy > 0 ? "+" : ""}${view.yoy.toFixed(1)}%` : "-"}
                sub={<span className="text-zinc-400">최근 12개월 평균</span>}
              />
            </div>

            <h3 className="mb-1 text-sm font-semibold text-zinc-800">거래량 추이</h3>
            <div className="mb-5 h-40">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={view.chart} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                  <CartesianGrid vertical={false} stroke="#f4f4f5" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} minTickGap={16} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: "#f4f4f5" }}
                    formatter={(v) => [`${Number(v).toLocaleString("ko-KR")}건`, "거래"]}
                    labelFormatter={(_, p) => (p?.[0] ? ymLong((p[0].payload as Month).ym) : "")}
                  />
                  <Bar dataKey="count" fill="#3b82f6" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <h3 className="mb-1 text-sm font-semibold text-zinc-800">평균 평당가 추이 (만원/평)</h3>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={view.chart} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
                  <CartesianGrid vertical={false} stroke="#f4f4f5" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} minTickGap={16} />
                  <YAxis
                    domain={["auto", "auto"]}
                    tick={{ fontSize: 10, fill: "#71717a" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => v.toLocaleString("ko-KR")}
                  />
                  <Tooltip
                    formatter={(v, _n, item) => {
                      const m = item.payload as Month;
                      const note = m.count < LOW_CONFIDENCE ? " (거래 적음)" : "";
                      return [`${formatPpp(Number(v))}/평 · ${m.count}건${note}`, "평균"];
                    }}
                    labelFormatter={(_, p) => (p?.[0] ? ymLong((p[0].payload as Month).ym) : "")}
                  />
                  <Line
                    type="monotone"
                    dataKey="avgPricePerPyeong"
                    stroke="#e11d48"
                    strokeWidth={2}
                    connectNulls
                    isAnimationActive={false}
                    dot={(props) => {
                      const { cx, cy, payload, index } = props as {
                        cx?: number;
                        cy?: number;
                        payload: Month;
                        index: number;
                      };
                      if (cx == null || cy == null || payload.avgPricePerPyeong == null) return <g key={index} />;
                      const weak = payload.count < LOW_CONFIDENCE;
                      return (
                        <circle
                          key={index}
                          cx={cx}
                          cy={cy}
                          r={weak ? 2.5 : 3}
                          fill={weak ? "#fff" : "#e11d48"}
                          stroke="#e11d48"
                          strokeOpacity={weak ? 0.35 : 1}
                        />
                      );
                    }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] text-zinc-400">
              빈 점은 거래 {LOW_CONFIDENCE}건 미만인 달로 신뢰도가 낮습니다. 평균은 ±3σ 이상치를 제외한 값입니다.
            </p>
          </>
        )}
      </div>
      <p className="border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-400">
        출처: 국토교통부 실거래가 공개시스템 · 해제된 거래 제외 · 평당가는 전용면적 기준
      </p>
    </aside>
  );
}
