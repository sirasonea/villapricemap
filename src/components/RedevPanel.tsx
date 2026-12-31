"use client";

import { useEffect } from "react";
import { formatDate, toPyeong } from "@/lib/format";
import {
  REDEV_CATEGORY_LABEL,
  REDEV_STAGES,
  REDEV_STAGE_LABEL,
  estimateRedev,
  redevColor,
  type RedevStage,
  type RedevStats,
  type RedevZone,
} from "@/lib/redev/types";

const SOURCE: Record<RedevZone["region"], { label: string; asOf: string | null }> = {
  seoul: { label: "정비사업 정보몽땅", asOf: null },
  incheon: { label: "인천광역시 정비사업 추진현황 (공공데이터포털)", asOf: "2026-11-30" },
  gyeonggi: { label: "경기데이터드림 일반 정비사업 추진현황", asOf: "2025-09-30" },
};

/** Stages shown in the timeline; small projects skip 구역 지정, 관리처분 and 이주 unless dated. */
function timeline(z: RedevZone): RedevStage[] {
  return REDEV_STAGES.filter(
    (s) => s !== "plan" && (z.category !== "small" || z.stage === s || z.dates[s] || !["zone", "committee", "dispose", "move"].includes(s)),
  );
}

const years = (y: number) => (y < 1 ? `${Math.max(1, Math.round(y * 12))}개월` : `${y.toFixed(1).replace(/\.0$/, "")}년`);
const num = (n: number) => n.toLocaleString("ko-KR");

/** 정비구역 상세: 현재 단계, 준공까지 남은 기간 추정, 단계별 날짜, 사업 개요. */
export default function RedevPanel({
  zone,
  stats,
  collectedAt,
  onClose,
}: {
  zone: RedevZone;
  stats: RedevStats;
  collectedAt: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const est = estimateRedev(zone, stats, today);
  const color = redevColor(zone.stage);
  const at = REDEV_STAGES.indexOf(zone.stage);
  const steps = timeline(zone);
  const source = SOURCE[zone.region];
  const asOf = source.asOf ?? collectedAt;
  const thisYear = Number(today.slice(0, 4)) + Number(today.slice(5, 7)) / 12;

  const units =
    zone.unitsAfter ?? (zone.unitsSale || zone.unitsRent ? (zone.unitsSale ?? 0) + (zone.unitsRent ?? 0) : undefined);
  const facts: [string, string][] = [];
  if (zone.area) facts.push(["구역 면적", `${num(Math.round(zone.area))}㎡ (${num(Math.round(Number(toPyeong(zone.area))))}평)`]);
  if (units) facts.push(["계획 세대수", `${num(units)}세대${zone.unitsRent ? ` (임대 ${num(zone.unitsRent)})` : ""}`]);
  if (zone.unitsBefore) facts.push(["기존 세대수", `${num(zone.unitsBefore)}세대`]);
  if (zone.members) facts.push([zone.region === "seoul" ? "조합원·소유자" : "토지등소유자", `${num(zone.members)}명`]);
  if (zone.far) facts.push(["계획 용적률", `${num(zone.far)}%`]);
  if (zone.floors && /지상:?\s*[1-9]/.test(zone.floors)) facts.push(["층수", zone.floors.replace(/\/?지하:$/, "").replace(/:/g, " ").replace("/", " · ")]);

  return (
    <aside
      aria-label="정비구역 상세"
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[70dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-96 md:rounded-2xl"
    >
      <header className="flex items-start justify-between gap-3 border-b border-zinc-100 p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium" style={{ color }}>
            정비구역 · {REDEV_CATEGORY_LABEL[zone.category]}
          </p>
          <h2 className="text-lg font-semibold leading-snug text-zinc-900">{zone.name}</h2>
          <p className="text-sm text-zinc-500">{zone.address}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="rounded px-1.5 py-0.5 font-medium text-white" style={{ background: color }}>
              {REDEV_STAGE_LABEL[zone.stage]}
            </span>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-600">{zone.type}</span>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="닫기" className="-m-1 rounded-full p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
          ✕
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {zone.note && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">{zone.note}</p>}

        {est ? (
          <section className="rounded-xl bg-zinc-50 p-4">
            <p className="text-xs text-zinc-500">{est.fromZone ? "구역으로 지정된 뒤 준공까지 (추정)" : "준공까지 남은 기간 (추정)"}</p>
            <p className="mt-1 text-2xl font-bold text-zinc-900">
              약 {years(est.mid)}
              {!est.fromZone && <span className="ml-2 text-sm font-medium text-zinc-500">{Math.floor(thisYear + est.mid)}년 무렵</span>}
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              빠르면 {years(est.low)}, 늦으면 {years(est.high)} 이상
            </p>
            {est.elapsed !== null && (
              <p className="mt-2 text-xs text-zinc-600">
                {REDEV_STAGE_LABEL[zone.stage === "move" ? "dispose" : zone.stage]} 후 {years(est.elapsed)} 지났습니다.
              </p>
            )}
            {est.elapsed === null && !est.fromZone && (
              <p className="mt-2 text-xs text-zinc-600">현재 단계가 시작된 날짜 자료가 없어, 이 단계를 막 시작한 것으로 보고 계산했습니다.</p>
            )}
            {est.delayed && (
              <p className="mt-2 rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">
                이 단계에 머문 기간이 완료된 사례 대부분보다 깁니다. 사업이 멈춰 있을 수 있어 실제 기간은 추정보다 길 수 있습니다.
              </p>
            )}
            <ul className="mt-3 space-y-1 border-t border-zinc-200 pt-2 text-xs text-zinc-600">
              {est.steps.map((s) => (
                <li key={s.from} className="flex justify-between gap-2 tabular-nums">
                  <span>
                    {REDEV_STAGE_LABEL[s.from]} → {REDEV_STAGE_LABEL[s.to]}
                  </span>
                  <span>{years(s.mid)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : zone.stage === "done" ? (
          <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-700">준공된 구역입니다. 이전고시 등 마무리 절차가 남아 있을 수 있습니다.</p>
        ) : (
          !zone.note && <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-600">비교할 사례가 적어 남은 기간을 추정하지 않았습니다.</p>
        )}

        <h3 className="mt-5 text-sm font-semibold text-zinc-900">진행 단계</h3>
        <ol className="mt-2">
          {steps.map((s, i) => {
            const idx = REDEV_STAGES.indexOf(s);
            const now = s === zone.stage;
            const past = idx < at;
            const skipped = past && !zone.dates[s];
            return (
              <li key={s} className="relative flex items-center gap-3 py-1.5" aria-current={now ? "step" : undefined}>
                {i < steps.length - 1 && <span className={`absolute left-[7px] top-1/2 h-full w-0.5 ${past ? "bg-zinc-400" : "bg-zinc-200"}`} />}
                <span
                  className={`relative z-10 h-4 w-4 shrink-0 rounded-full border-2 ${now ? "" : past ? "border-zinc-400 bg-zinc-400" : "border-zinc-300 bg-white"}`}
                  style={now ? { background: color, borderColor: color } : undefined}
                />
                <span className={`text-sm ${now ? "font-semibold text-zinc-900" : past ? "text-zinc-700" : "text-zinc-400"}`}>
                  {REDEV_STAGE_LABEL[s]}
                  {now && <span className="ml-1.5 text-xs font-medium" style={{ color }}>현재</span>}
                </span>
                <span className="ml-auto text-xs tabular-nums text-zinc-500">
                  {zone.dates[s] ? formatDate(zone.dates[s]) : now || skipped ? "날짜 자료 없음" : ""}
                </span>
              </li>
            );
          })}
        </ol>

        {facts.length > 0 && (
          <>
            <h3 className="mt-5 text-sm font-semibold text-zinc-900">사업 개요</h3>
            <dl className="mt-1 divide-y divide-zinc-100">
              {facts.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <dt className="shrink-0 text-zinc-500">{k}</dt>
                  <dd className="text-right font-medium tabular-nums text-zinc-900">{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}

        <div className="mt-4 space-y-1.5 border-t border-zinc-100 pt-3 text-[11px] leading-snug text-zinc-500">
          {!zone.rings && <p className="font-medium text-zinc-700">지도의 점은 대표 주소이며 정확한 구역 경계가 아닙니다.</p>}
          {zone.rings && <p>경계는 서울 열린데이터광장 자료로, 법적 효력이 없으며 실제와 다를 수 있습니다.</p>}
          {est && <p>남은 기간은 서울에서 각 단계를 마친 사업의 실제 기간(단계별 {est.cases}건 이상)으로 계산한 추정입니다. 끝까지 간 사업만 반영되어 실제는 더 길 수 있습니다.</p>}
          <p>
            출처:{" "}
            {zone.url ? (
              <a href={zone.url} target="_blank" rel="noreferrer" className="underline hover:text-zinc-800">
                {source.label}
              </a>
            ) : (
              source.label
            )}
            {asOf && ` · ${formatDate(asOf)} 기준`}
          </p>
        </div>
      </div>
    </aside>
  );
}
