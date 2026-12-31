"use client";

import { useState } from "react";
import { DESIGN_CONST, cityOf, designSite, northSetback, zonesFor, type Scenario } from "@/lib/auctions/design";
import type { AuctionItem } from "@/lib/auctions/types";
import { toPyeong } from "@/lib/format";

const UNIT_COLOR = { A: "#6366f1", B: "#0ea5e9" } as const;

/** 단면 그림: 1층 필로티 주차 + 주거층, 층마다 세대 박스, 북쪽(오른쪽) 일조사선 경계. */
function Section({ s, sunlight5m, landSide }: { s: Scenario; sunlight5m: boolean | null; landSide: number }) {
  const W = 420;
  const H = 230;
  const ground = H - 28;
  const x0 = 104;
  const totalH = DESIGN_CONST.PILOTI_H + DESIGN_CONST.FLOOR_H * 4 + 1;
  const scale = Math.min((W - x0 - 40) / landSide, (ground - 22) / totalH);
  const lot = landSide * scale;
  const xN = x0 + lot; // north lot line
  const pilotiH = DESIGN_CONST.PILOTI_H * scale;
  const floorH = DESIGN_CONST.FLOOR_H * scale;
  // 층 깊이(남북) = 바닥면적 ÷ 동서 폭. 남쪽 이격을 두고 놓으므로 북쪽 이격이 계산값과 같게 그려진다.
  const xS = x0 + DESIGN_CONST.SIDE_GAP * scale;
  const depthOf = (area: number) => (area / (landSide - DESIGN_CONST.SIDE_GAP)) * scale;
  const baseW = depthOf(s.floors[0]?.area ?? 0);
  const cars = Math.min(s.parkingNeeded, 12);
  const color = UNIT_COLOR[s.type.key];
  // 일조사선: 10m 바로 위에서 꺾인다 (totalH 는 17m 보다 낮다)
  const sun = [0, 10, 10.001, totalH].map((h) => `${xN - northSetback(h, sunlight5m === true) * scale},${ground - h * scale}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${s.type.label} ${s.units}세대 단면도`}>
      <line x1={x0 - 6} x2={W - 6} y1={ground} y2={ground} stroke="#a1a1aa" />
      <rect x={x0} y={ground} width={lot} height={5} fill="#e4e4e7" />
      <line x1={xN} x2={xN} y1={ground + 5} y2={18} stroke="#d4d4d8" strokeDasharray="2 3" />
      <text x={xN + 3} y={14} fontSize="10" fill="#71717a">북</text>
      <text x={x0 + lot / 2} y={ground + 19} textAnchor="middle" fontSize="10" fill="#71717a">
        대지 폭 약 {landSide.toFixed(1)}m (정사각형 가정)
      </text>
      <rect x={xS} y={ground - pilotiH} width={baseW} height={pilotiH} fill="#f4f4f5" stroke="#a1a1aa" />
      {Array.from({ length: cars }).map((_, i) => {
        const cw = Math.min(16, (baseW - 8) / Math.max(cars, 1) - 2);
        return <rect key={i} x={xS + 4 + i * (cw + 2)} y={ground - pilotiH * 0.5} width={cw} height={pilotiH * 0.38} rx={2} fill="#a1a1aa" />;
      })}
      <text x={x0 - 6} y={ground - pilotiH / 2 + 3} fontSize="9" fill="#52525b" textAnchor="end">1층 주차 {s.parkingNeeded}대</text>
      {s.floors.map((f, i) => {
        const w = depthOf(f.area);
        const y = ground - pilotiH - floorH * (i + 1);
        const core = Math.max(8, (15 / f.area) * w);
        const uw = (w - core) / f.units;
        return (
          <g key={f.floor}>
            <rect x={xS} y={y} width={w} height={floorH} fill="white" stroke="#52525b" />
            <rect x={xS} y={y} width={core} height={floorH} fill="#e4e4e7" />
            {Array.from({ length: f.units }).map((_, k) => (
              <g key={k}>
                <rect x={xS + core + k * uw + 1} y={y + 2} width={uw - 2} height={floorH - 4} fill={color} opacity={0.18} stroke={color} />
                {uw > 14 && (
                  <text x={xS + core + k * uw + uw / 2} y={y + floorH / 2 + 3} textAnchor="middle" fontSize="9" fill={color} fontWeight={600}>
                    {s.type.key}
                  </text>
                )}
              </g>
            ))}
            <text x={x0 - 6} y={y + floorH / 2 + 3} fontSize="9" fill="#52525b" textAnchor="end">
              {f.floor + 1}층 {f.units}세대 · {f.area}㎡
            </text>
          </g>
        );
      })}
      {sunlight5m !== null && (
        <>
          <polyline points={sun.join(" ")} fill="none" stroke="#f59e0b" strokeWidth={1.5} strokeDasharray="4 3" />
          <text x={xN + 3} y={ground - 10 * scale} fontSize="8" fill="#b45309">일조사선</text>
        </>
      )}
    </svg>
  );
}

export default function SiteDesign({ item }: { item: AuctionItem }) {
  const city = cityOf(item.address);
  const land = item.land;
  const zones = city ? zonesFor(city) : [];
  const [zone, setZone] = useState<string>(land?.zone && zones.includes(land.zone) ? land.zone : "제2종일반주거지역");
  const [useTemp, setUseTemp] = useState(true);
  const landArea = land?.parcels.reduce((a, p) => a + (p.area ?? 0), 0) || item.landArea || 0;
  const result = city && landArea ? designSite({ zone, city, landArea, roadWidth: land?.roadWidth ?? null, blindLot: land?.blindLot, useTemp }) : null;
  if (!city || !landArea) return <p className="text-sm text-zinc-500">대지면적 또는 지역 정보가 없어 계산할 수 없습니다.</p>;
  const temp = city === "서울" && (zone === "제2종일반주거지역" || zone === "제3종일반주거지역");

  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-lg bg-zinc-50 p-3">
        <p className="mb-1 text-xs font-semibold text-zinc-500">토지 정보 (토지이용계획)</p>
        {land?.parcels.length ? (
          <ul className="space-y-1">
            {land.parcels.map((p) => (
              <li key={p.jibun}>
                <span className="font-medium">{p.jibun}</span> · 지목 <b>{p.jimok ?? "-"}</b> · {p.area ?? "-"}㎡
                {p.price != null && <> · 공시지가 {p.price.toLocaleString("ko-KR")}원/㎡</>}
                <br />
                <span className="text-xs text-zinc-500">{p.uses}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-zinc-500">아직 수집하지 못했습니다. 아래에서 용도지역을 골라 계산해 보세요.</p>
        )}
        {land?.roadWidth != null && <p className="mt-1 text-xs text-zinc-600">접한 도로: 폭 약 {land.roadWidth}m</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-zinc-500" htmlFor="zone">용도지역</label>
        <select id="zone" value={zone} onChange={(e) => setZone(e.target.value)} className="rounded border border-zinc-300 px-2 py-1 text-sm">
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
              {z === land?.zone ? " (토지이용계획)" : ""}
            </option>
          ))}
        </select>
        {temp && (
          <label className="flex items-center gap-1 text-xs text-zinc-600">
            <input type="checkbox" checked={useTemp} onChange={(e) => setUseTemp(e.target.checked)} />
            서울시 한시 상향 용적률 적용
          </label>
        )}
      </div>

      {result && (
        <>
          <p className="text-xs text-zinc-600">
            대지 {landArea.toFixed(1)}㎡ ({toPyeong(landArea)}평) · 건폐율 {result.bcr}% · 용적률 {result.far}%
            {result.tempApplied && <span className="text-indigo-600"> (기본 {result.farBase}% → 한시 상향)</span>} · 최대 연면적{" "}
            {result.maxGfa.toLocaleString("ko-KR")}㎡
          </p>
          {result.warnings.map((w) => (
            <p key={w} className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800">⚠ {w}</p>
          ))}
          <div className="grid grid-cols-2 gap-2">
            {result.scenarios.map((s) => (
              <div key={s.type.key} className="rounded-lg border border-zinc-200 p-2 text-center">
                <p className="text-xs text-zinc-500">
                  {s.type.label} (전용 {s.type.exclusive}㎡)
                </p>
                <p className="text-2xl font-bold" style={{ color: UNIT_COLOR[s.type.key] }}>
                  {s.units}세대
                </p>
                <p className="text-[11px] text-zinc-500">
                  {s.floors.length}개층 · 주차 {s.parkingNeeded}/{s.parkingCapacity}대 · 제한: {s.limit}
                </p>
              </div>
            ))}
          </div>
          {result.scenarios.map((s) =>
            s.units > 0 ? (
              <figure key={s.type.key} className="rounded-lg border border-zinc-200 p-2">
                <figcaption className="mb-1 text-xs font-semibold" style={{ color: UNIT_COLOR[s.type.key] }}>
                  {s.type.label} 배치 단면 — {s.units}세대
                </figcaption>
                <Section s={s} sunlight5m={result.sunlight5m} landSide={Math.sqrt(landArea)} />
              </figure>
            ) : null,
          )}
          <details className="text-xs text-zinc-500">
            <summary className="cursor-pointer">계산 가정</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {result.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
              <li>서울시 제2·3종 일반주거지역 용적률 한시 상향: 2025-05-19부터 3년, 250%·300%</li>
            </ul>
          </details>
          <p className="text-[11px] text-zinc-400">
            개략 검토입니다. 대지 모양·방위, 도로 사선, 지구단위계획, 주차 조례에 따라 달라지므로 실제 설계는 건축사에게 확인하세요.
          </p>
        </>
      )}
    </div>
  );
}
