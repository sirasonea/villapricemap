"use client";

import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useRedev } from "@/hooks/useRedev";
import { apiFetch } from "@/lib/apiFetch";
import { cityOf, zoneRule, zonesFor } from "@/lib/auctions/design";
import type { AuctionItem } from "@/lib/auctions/types";
import type { RegionTrend } from "@/lib/data/types";
import type { Mass, MassFloor } from "@/lib/develop/massing";
import {
  FIELDS, GRADE_LABEL, bestUse, breakEvenPrice, compareUses, defaults, maxLandPrice, newBuild, remodel, reviewFar,
  type Assumptions, type Existing, type ProForma, type UseResult,
} from "@/lib/develop/proforma";
import { PARKING, USE_KEYS, USE_LABEL, type UseKey } from "@/lib/develop/rules";
import { siteFlags, type SiteInfo, type SourceState } from "@/lib/develop/site";
import { formatDate, formatPrice, toPyeong } from "@/lib/format";
import { REDEV_CATEGORY_LABEL, REDEV_STAGE_LABEL, decodeRing, inRing } from "@/lib/redev/types";

export interface DevelopRequest {
  n: number;
  item: AuctionItem | null;
}

const RULES_AS_OF = "2026-12-31";
/** 땅값을 모를 때: 공시지가 × 이 배수 (가정) */
const OFFICIAL_PRICE_MULTIPLE = 1.5;

const money = (m: number) => (m < 0 ? `-${formatPrice(Math.round(-m))}` : formatPrice(Math.round(m)));
const num = (n: number, d = 0) => n.toLocaleString("ko-KR", { maximumFractionDigits: d });
const sqm = (m2: number) => `${num(m2, 1)}㎡ (${toPyeong(m2)}평)`;

const GRADE_STYLE = {
  good: "border-mint-200 bg-mint-50 text-mint-700",
  fair: "border-sun-200 bg-sun-50 text-sun-800",
  weak: "border-coral-200 bg-coral-50 text-coral-700",
} as const;
const SOURCE_TEXT: Record<Exclude<SourceState, "ok">, string> = {
  nokey: "아직 연결되지 않았습니다 (인증키 또는 활용신청 필요)",
  empty: "등록된 자료가 없습니다",
  error: "지금은 불러오지 못했습니다",
};
const FLOOR_COLOR: Record<MassFloor["kind"], string> = {
  retail: "#ffcf7d", office: "#00b4be", home: "#00cfa6", officetel: "#ff8672", hotel: "#8fb3c2", parking: "#d3dfe5",
};
const FLOOR_LABEL: Record<MassFloor["kind"], string> = { retail: "상가", office: "사무실", home: "주택", officetel: "오피스텔", hotel: "호텔", parking: "주차·기계실" };

interface Edits {
  zone?: string;
  landArea?: number | null;
  roadWidth?: number | null;
  landPrice?: number | null;
  totalArea?: number | null;
  far?: number | null;
  floorsUp?: number | null;
  approvedYear?: number | null;
  useTemp?: boolean;
  basement?: boolean;
}

function Num({ label, unit, value, onChange, title }: { label: string; unit: string; value: number | null; onChange: (v: number | null) => void; title?: string }) {
  return (
    <label className="block text-xs text-ink-500" title={title}>
      {label}
      <span className="mt-1 flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          step="any"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}
          className="w-full min-w-0 rounded-lg border-2 border-ink-200 px-2 py-1.5 text-sm tabular-nums text-ink-900"
        />
        <span className="shrink-0">{unit}</span>
      </span>
    </label>
  );
}

function Block({ title, children, sub }: { title: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <section className="card mt-5 p-4 sm:p-6">
      <h2 className="text-lg font-bold text-ink-900">{title}</h2>
      {sub && <p className="mt-1 text-sm leading-6 text-ink-600">{sub}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Grade = ({ pf }: { pf: ProForma }) => (
  <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium ${GRADE_STYLE[pf.grade]}`}>{GRADE_LABEL[pf.grade]}</span>
);

/** 층별 구성: 막대 길이가 면적. */
function Floors({ mass }: { mass: Mass }) {
  const levels = [...new Set(mass.floors.map((f) => f.level))].sort((a, b) => b - a);
  const total = (l: number) => mass.floors.filter((f) => f.level === l).reduce((s, f) => s + f.area, 0);
  const max = Math.max(...levels.map(total));
  const kinds = [...new Set(mass.floors.map((f) => f.kind))];
  return (
    <div>
      <ul className="space-y-1" aria-label="층별 구성">
        {levels.map((l) => (
          <li key={l} className={`flex items-center gap-2 text-xs ${l === -1 ? "border-t-2 border-ink-400 pt-1" : ""}`}>
            <span className="w-9 shrink-0 text-right text-ink-500">{l < 0 ? "지하 1" : `${l}층`}</span>
            <span className="flex h-6 flex-1 gap-px">
              {mass.floors.filter((f) => f.level === l).map((f) => (
                <span
                  key={f.kind}
                  className="flex items-center justify-center overflow-hidden whitespace-nowrap rounded-sm text-[11px] font-bold text-ink-900"
                  style={{ width: `${(f.area / max) * 100}%`, background: FLOOR_COLOR[f.kind] }}
                  title={`${FLOOR_LABEL[f.kind]} ${f.area}㎡`}
                >
                  {f.units ? `${f.units}세대` : ""}
                </span>
              ))}
            </span>
            <span className="w-14 shrink-0 text-right tabular-nums text-ink-600">{num(total(l))}㎡</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex flex-wrap gap-3 text-xs text-ink-600">
        {kinds.map((k) => (
          <span key={k} className="flex items-center gap-1">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: FLOOR_COLOR[k] }} />
            {FLOOR_LABEL[k]}
          </span>
        ))}
      </p>
    </div>
  );
}

function ProFormaTable({ pf }: { pf: ProForma }) {
  const row = (l: { label: string; amount: number; note?: string }) => (
    <tr key={l.label} className="border-b border-ink-100">
      <td className="py-1.5 pr-2 text-ink-700">
        {l.label}
        {l.note && <span className="block text-xs text-ink-400">{l.note}</span>}
      </td>
      <td className="py-1.5 text-right align-top tabular-nums">{money(l.amount)}</td>
    </tr>
  );
  const sum = (label: string, v: number) => (
    <tr className="border-b border-ink-300 font-semibold text-ink-900">
      <td className="py-1.5">{label}</td>
      <td className="py-1.5 text-right tabular-nums">{money(v)}</td>
    </tr>
  );
  return (
    <table className="w-full text-sm">
      <tbody>
        {pf.revenueLines.map(row)}
        {sum("매출", pf.revenue)}
        {pf.costLines.map(row)}
        {sum("총사업비", pf.cost)}
        <tr className={`font-bold ${pf.profit >= 0 ? "text-mint-700" : "text-coral-600"}`}>
          <td className="py-2">세전 이익</td>
          <td className="py-2 text-right tabular-nums">{money(pf.profit)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** 개발가설계 탭: 주소 → 토지·건축물 정보 → 용도별 규모와 수지 → 리모델링과 신축 비교. */
export default function DevelopView({ request }: { request: DevelopRequest }) {
  const [item, setItem] = useState(request.item);
  const [address, setAddress] = useState(request.item?.address ?? "");
  const [query, setQuery] = useState(request.item?.address ?? "");
  const [edits, setEdits] = useState<Edits>({});
  const [over, setOver] = useState<Partial<Assumptions>>({});
  const [costOver, setCostOver] = useState<Partial<Record<UseKey, number>>>({});
  const [picked, setPicked] = useState<UseKey | null>(null);
  const edit = (e: Edits) => setEdits((prev) => ({ ...prev, ...e }));

  const site = useQuery({
    queryKey: ["site", query],
    enabled: query !== "",
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<SiteInfo> => {
      const res = await apiFetch(`/api/site?address=${encodeURIComponent(query)}`);
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? `토지 정보를 불러오지 못했습니다 (${res.status})`);
      return body;
    },
  });
  const s = site.data;

  // 빌라 평균 평당가: 동 → 시군구 → 시도 순서로, 자료가 있는 첫 지역.
  const price = useQuery({
    queryKey: ["sitePrice", s?.regionCode],
    enabled: !!s,
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const c = s!.regionCode;
      for (const code of [c, `${c.slice(0, 5)}00000`, `${c.slice(0, 2)}00000000`]) {
        const res = await apiFetch(`/api/regions/${code}`);
        if (!res.ok) continue;
        const { region } = (await res.json()) as RegionTrend;
        if (region.avgPricePerPyeong && region.count >= 5) return { value: Math.round(region.avgPricePerPyeong), name: region.name, count: region.count };
      }
      return null;
    },
  });
  const redev = useRedev(!!s);
  const inZone = s ? redev.data?.zones.filter((z) => z.rings?.length && inRing(s.lat, s.lng, decodeRing(z.rings[0]))) ?? [] : [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = address.trim();
    if (!q) return;
    if (q !== item?.address) setItem(null);
    setEdits({});
    setOver({});
    setCostOver({});
    setPicked(null);
    setQuery(q);
  };

  // ── 입력값: 고친 값 > 경매 물건의 토지 정보 > 조회한 자료 ──
  const city = cityOf(s?.address ?? query) ?? cityOf(query);
  const zones = city ? zonesFor(city) : [];
  const zoneFound = [item?.land?.zone, ...(s?.land?.zones ?? [])].find((z) => z && zones.includes(z)) ?? null;
  const zone = edits.zone ?? zoneFound ?? "";
  const itemArea = item?.land?.parcels.reduce((a, p) => a + (p.area ?? 0), 0) || item?.landArea || null;
  const b = s?.building ?? null;
  const landArea = edits.landArea !== undefined ? edits.landArea : (itemArea ?? s?.land?.area ?? b?.platArea ?? null);
  const roadWidth = edits.roadWidth !== undefined ? edits.roadWidth : (item?.land?.roadWidth ?? s?.land?.roadWidth ?? null);
  const official = item?.land?.parcels[0]?.price ?? s?.land?.price ?? null;
  const guessPrice = official && landArea ? Math.round((official * landArea * OFFICIAL_PRICE_MULTIPLE) / 1_000_000) * 100 : null;
  const landPrice = edits.landPrice !== undefined ? edits.landPrice : (item?.minPrice ?? guessPrice);
  const totalArea = edits.totalArea !== undefined ? edits.totalArea : (b?.totalArea ?? item?.buildingArea ?? null);
  const useTemp = edits.useTemp ?? true;
  const uses = s?.land?.uses.length ? s.land.uses : (item?.land?.parcels.flatMap((p) => (p.uses ?? "").split(/[,\n]/).map((u) => u.trim())) ?? []);
  const uniqueUses = [...new Set(uses.filter(Boolean))];

  const base = city ? defaults(city, zone, price.data?.value ?? null) : null;
  const a: Assumptions | null = base && { ...base, ...over, cost: { ...base.cost, ...costOver } };
  const input = city && zone && landArea ? { zone, city, landArea, roadWidth, useTemp, basement: edits.basement ?? true } : null;
  const demolish = totalArea ?? 0;
  const rows = input && a ? compareUses(input, landPrice ?? 0, demolish, a) : [];
  const best = bestUse(rows);
  const shown = rows.find((r) => r.use === picked && r.mass) ?? best ?? rows.find((r) => r.mass) ?? null;

  // ── 기존 건물 ──
  // 대장의 용적률 산정 연면적(지하 제외)이 있으면 그것으로, 없으면 전체 연면적으로 어림한다.
  const farArea = edits.totalArea === undefined ? (b?.farArea ?? null) : null;
  const farBase = farArea ?? totalArea;
  const farGuess = b?.far == null && farBase && landArea ? Math.round((farBase / landArea) * 1000) / 10 : null;
  const existing: Existing | null = totalArea
    ? {
        totalArea,
        far: edits.far !== undefined ? edits.far : (b?.far ?? farGuess),
        bcr: b?.bcr ?? null,
        floorsUp: edits.floorsUp ?? b?.floorsUp ?? 0,
        approvedOn: edits.approvedYear !== undefined ? (edits.approvedYear ? `${edits.approvedYear}-07-01` : null) : (b?.approvedOn ?? null),
        home: /주택|아파트|다세대|다가구/.test(b?.mainUse ?? item?.usage ?? ""),
      }
    : null;
  const review = existing && input ? reviewFar(existing, zone, input.city, input.landArea, useTemp, new Date().toISOString().slice(0, 10)) : null;
  const options = existing && input && a && landPrice ? remodel(existing, input, landPrice, review?.room ?? 0, a) : [];
  const newest = rows.find((r) => r.pf && r.permission.status !== "no" && r === (best ?? r)) ?? null;
  const contest = [
    ...options.map((o) => ({ key: o.key as string, label: o.label, sub: `상가로 사용${o.added ? `, ${num(o.added)}㎡ 증축` : ""}`, months: a?.remodelMonths ?? 0, pf: o.pf })),
    ...(newest?.pf ? [{ key: "new", label: "헐고 신축", sub: USE_LABEL[newest.use], months: a?.months ?? 0, pf: newest.pf }] : []),
  ].sort((x, y) => y.pf.profit - x.pf.profit);

  const flags = [
    ...(/외\s*\d+\s*(필지|건)/.test(query) ? ["여러 필지로 된 땅입니다. 건축물대장과 지구단위계획은 첫 필지만 찾아본 결과입니다."] : []),
    ...siteFlags(uniqueUses, s?.districtPlans ?? []),
    ...(s?.land?.jimok && /도로|철도|하천|구거/.test(s.land.jimok) ? [`지목이 ${s.land.jimok}인 땅입니다. 그대로는 건물을 지을 수 없을 가능성이 큽니다.`] : []),
    ...(!item && b?.platArea && s?.land?.area && b.platArea > s.land.area * 1.1 ? [`기존 건물이 여러 필지에 걸쳐 있는 것으로 보입니다(대장 대지면적 ${num(b.platArea, 1)}㎡, 이 필지 ${num(s.land.area, 1)}㎡). 함께 개발한다면 대지면적과 땅값을 전체로 고치세요.`] : []),
    ...inZone.map((z) => `${REDEV_CATEGORY_LABEL[z.category]} 구역 "${z.name}" 안에 있습니다 (${REDEV_STAGE_LABEL[z.stage]}). 건축허가가 제한될 수 있으니 구청에 먼저 확인하세요.`),
    ...(item?.land?.blindLot || s?.land?.blindLot ? ["도로에 접하지 않은 맹지입니다. 건축허가를 받으려면 폭 4m 이상 도로를 확보해야 합니다."] : []),
    ...(roadWidth != null && roadWidth < 4 ? [`접한 도로가 약 ${roadWidth}m로 4m보다 좁아 건축선을 물려야 할 수 있습니다. 대지가 줄어듭니다.`] : []),
    ...(existing?.home ? ["기존 건물이 주택이면 살 때 취득세가 1~12%로 달라집니다. 헐고 짓는 경우의 중과 제외는 등록한 주택건설·판매업자가 집을 지을 때만 적용되고, 상가나 호텔을 짓는 경우는 해당하지 않습니다."] : []),
    ...(city && PARKING[city].unverified ? [`${city}시 주차장 조례를 확인하지 못해 주차 기준을 엄격하게 잡았습니다.`] : []),
  ];

  const margin = (r: UseResult) => (landPrice && a && r.mass ? maxLandPrice((p) => newBuild(r.mass!, p, demolish, a), 15) : 0);
  const shownMax = shown?.pf ? margin(shown) : 0;
  const breakEven = shown?.pf && shown.mass && a ? breakEvenPrice(shown.mass, shown.pf, a) : null;
  const stress = shown?.pf && shown.mass && a && landPrice
    ? [
        { label: "매출이 10% 줄면", profit: shown.pf.profit - shown.pf.revenue * 0.1 * (1 - a.selling / 100) },
        { label: "공사비가 10% 오르면", profit: newBuild(shown.mass, landPrice, demolish, { ...a, cost: { ...a.cost, [shown.use]: a.cost[shown.use] * 1.1 } })!.profit },
      ]
    : [];

  return (
    <div className="h-full overflow-y-auto bg-ink-50">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">개발가설계</h1>
        <p className="mt-1 text-sm leading-6 text-ink-600">
          주소를 넣으면 그 땅에 무엇을 얼마나 지을 수 있는지, 남는 장사인지 계산합니다. 서울, 인천, 수원·성남·하남·부천·과천을 지원합니다.
        </p>
        <form onSubmit={submit} className="mt-4 flex gap-2">
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            aria-label="주소"
            placeholder="예: 서울 관악구 봉천동 1616-7"
            className="min-w-0 flex-1 rounded-full border-2 border-ink-700 bg-white px-5 py-2.5 text-sm"
          />
          <button type="submit" className="shrink-0 rounded-full bg-ink-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-ink-800">가설계</button>
        </form>
        {item && <p className="mt-2 text-xs text-coral-600">경매 {item.caseNo} 물건에서 가져왔습니다. 땅값은 최저가로 넣었으니 예상 낙찰가로 고쳐 보세요.</p>}
        {site.isFetching && <p className="mt-4 text-sm text-ink-500">토지와 건축물 정보를 찾는 중…</p>}
        {site.error && <p className="mt-4 text-sm text-coral-600">{(site.error as Error).message}</p>}
        {query && !site.isFetching && !city && (s || item) && <p className="mt-4 text-sm text-coral-600">이 지역의 건축 조례는 아직 넣지 않아 계산할 수 없습니다.</p>}

        {city && (s || item) && a && (
          <>
            <Block title="땅과 기존 건물" sub="찾은 값은 채워 두었습니다. 비어 있거나 다르면 직접 고치세요. 고치면 바로 다시 계산합니다.">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block text-xs text-ink-500">
                  용도지역
                  <select value={zone} onChange={(e) => edit({ zone: e.target.value })} className={`mt-1 w-full rounded-lg border-2 px-2 py-1.5 text-sm text-ink-900 ${zone ? "border-ink-200" : "border-coral-400"}`}>
                    <option value="" disabled>고르세요</option>
                    {zones.map((z) => <option key={z} value={z}>{z}{z === zoneFound ? " (토지이용계획)" : ""}</option>)}
                  </select>
                </label>
                <Num label="대지면적" unit="㎡" value={landArea} onChange={(v) => edit({ landArea: v })} />
                <Num label="접한 도로 폭" unit="m" value={roadWidth} onChange={(v) => edit({ roadWidth: v })} />
                <Num label="땅값 (매입가)" unit="만원" value={landPrice} onChange={(v) => edit({ landPrice: v })} />
                <Num label="기존 건물 연면적" unit="㎡" value={totalArea} onChange={(v) => edit({ totalArea: v })} />
                <Num label="기존 용적률" unit="%" value={existing?.far ?? null} onChange={(v) => edit({ far: v })} />
                <Num label="기존 지상 층수" unit="층" value={edits.floorsUp !== undefined ? edits.floorsUp : (b?.floorsUp ?? null)} onChange={(v) => edit({ floorsUp: v })} />
                <Num label="사용승인 연도" unit="년" value={edits.approvedYear !== undefined ? edits.approvedYear : b?.approvedOn ? Number(b.approvedOn.slice(0, 4)) : null} onChange={(v) => edit({ approvedYear: v })} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-700">
                {zoneRule(zone, city)?.farTemp && (
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={useTemp} onChange={(e) => edit({ useTemp: e.target.checked })} />서울시 한시 상향 용적률 적용</label>
                )}
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={edits.basement ?? true} onChange={(e) => edit({ basement: e.target.checked })} />상가·사무실·호텔에 지하 1층 만들기</label>
              </div>
              {!item && edits.landPrice === undefined && guessPrice && <p className="mt-2 text-xs text-sun-700">땅값은 공시지가의 {OFFICIAL_PRICE_MULTIPLE}배로 어림한 값입니다. 실제 매매가로 고치세요.</p>}
              {farGuess != null && edits.far === undefined && <p className="mt-2 text-xs text-sun-700">{farArea ? "대장에 용적률이 비어 있어 용적률 산정 연면적 ÷ 대지면적으로 계산했습니다." : "기존 용적률은 연면적 ÷ 대지면적으로 어림한 값입니다. 지하층이 있으면 실제보다 높게 나옵니다."}</p>}

              <dl className="mt-4 divide-y divide-ink-100 border-y border-ink-200 text-sm">
                <div className="gap-4 py-2.5 sm:flex">
                  <dt className="w-32 shrink-0 font-medium text-ink-900">토지이용계획</dt>
                  <dd className="text-ink-700">
                    {uniqueUses.length ? uniqueUses.join(" · ") : s ? SOURCE_TEXT[s.sources.land === "ok" ? "empty" : s.sources.land] : "찾는 중…"}
                    {s?.land && <span className="block text-xs text-ink-500">지목 {s.land.jimok ?? "-"} · {s.land.road ?? "도로접면 미상"} · {s.land.shape ?? "형상 미상"} · {s.land.slope ?? "지세 미상"}</span>}
                    {official != null && <span className="block text-xs text-ink-500">공시지가 {num(official)}원/㎡</span>}
                  </dd>
                </div>
                <div className="gap-4 py-2.5 sm:flex">
                  <dt className="w-32 shrink-0 font-medium text-ink-900">지구단위계획</dt>
                  <dd className="text-ink-700">
                    {s?.districtPlans.length || uniqueUses.some((u) => u.includes("지구단위계획구역"))
                      ? <>구역 안입니다{s?.districtPlans.length ? `: ${s.districtPlans.join(", ")}` : ""}. 허용 용도와 용적률은 공개 자료로 제공되지 않아 고시문을 확인해야 합니다.</>
                      : s?.sources.district === "empty" || uniqueUses.length ? "토지 자료에 지구단위계획구역 표시가 없습니다" : s ? SOURCE_TEXT[s.sources.district === "ok" ? "empty" : s.sources.district] : "찾는 중…"}
                  </dd>
                </div>
                <div className="gap-4 py-2.5 sm:flex">
                  <dt className="w-32 shrink-0 font-medium text-ink-900">건축물대장</dt>
                  <dd className="text-ink-700">
                    {b ? (
                      <>
                        {b.mainUse} · {b.structure ?? "구조 미상"} · 지상 {b.floorsUp || "?"}층{b.floorsDown ? `, 지하 ${b.floorsDown}층` : ""} · 연면적 {sqm(b.totalArea)}
                        <span className="block text-xs text-ink-500">
                          사용승인 {b.approvedOn ? formatDate(b.approvedOn) : "미상"} · 건폐율 {b.bcr ?? "-"}% · 용적률 {b.far ?? "-"}% · 주차 {b.parking}대 · 승강기 {b.elevators}대{b.count > 1 ? ` · ${b.count}개 동` : ""}. 위반건축물인지는 이 자료로 알 수 없습니다.
                        </span>
                      </>
                    ) : s ? SOURCE_TEXT[s.sources.building === "ok" ? "empty" : s.sources.building] : "찾는 중…"}
                    {!b && item?.buildingArea ? <span className="block text-xs text-ink-500">연면적은 경매 물건의 건물면적({item.buildingArea}㎡)을 넣었습니다.</span> : null}
                  </dd>
                </div>
              </dl>
              {flags.length > 0 && (
                <ul className="mt-4 space-y-1.5">
                  {flags.map((f) => <li key={f} className="rounded-xl bg-sun-50 px-3 py-2 text-sm leading-6 text-sun-900">{f}</li>)}
                </ul>
              )}
            </Block>

            {!input && (
              <p className="mt-6 text-sm text-coral-600">
                {!zone && s?.land?.otherZone
                  ? `이 땅은 ${s.land.otherZone}입니다. 이 용도지역의 건축 기준은 아직 넣지 않아 계산할 수 없습니다. 위에서 다른 용도지역을 고르면 참고용 숫자만 나옵니다.`
                  : "용도지역과 대지면적을 넣으면 계산을 시작합니다."}
              </p>
            )}
            {input && (
              <>
                <Block
                  title="어떤 용도가 가장 나을까"
                  sub={
                    !landPrice ? "땅값을 넣으면 수지까지 비교합니다."
                      : best?.pf ? (
                        best.pf.grade === "good" ? <>이 가정에서는 <b>{USE_LABEL[best.use]}</b>이 이익 {money(best.pf.profit)}으로 가장 낫습니다.</>
                          : best.pf.profit > 0 ? <><b>{USE_LABEL[best.use]}</b>이 가장 낫지만 이익률이 {num(best.pf.margin, 1)}%라 여유가 적습니다. 보통 15%는 넘어야 위험을 감당할 수 있다고 봅니다.</>
                            : <>이 땅값으로는 어떤 용도도 남지 않습니다. 손실이 가장 작은 쪽은 <b>{USE_LABEL[best.use]}</b>입니다.</>
                      ) : "수지를 계산할 수 있는 용도가 없습니다. 분양가를 넣어 보세요."
                  }
                >
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[46rem] text-sm">
                      <thead className="border-b border-ink-300 text-left text-xs text-ink-500">
                        <tr>{["용도", "허용", "규모", "매출", "총사업비", "이익", "이익률", ""].map((h, i) => <th key={i} className={`py-2 pr-3 font-medium ${i > 2 && i < 7 ? "text-right" : ""}`}>{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.use} className={`border-b border-ink-100 align-top ${shown?.use === r.use ? "bg-teal-50" : ""} ${r.mass ? "" : "text-ink-400"}`}>
                            <td className="whitespace-nowrap py-2 pl-2 pr-3 font-medium">{USE_LABEL[r.use]}{best?.use === r.use && best.pf!.profit > 0 && <span className="ml-1.5 rounded-full bg-mint-400 px-2 py-0.5 text-[11px] font-bold text-ink-900">추천</span>}</td>
                            <td className="max-w-56 py-2 pr-3 text-xs leading-5">
                              <b className={r.permission.status === "ok" ? "text-mint-700" : r.permission.status === "check" ? "text-sun-700" : ""}>{{ ok: "가능", check: "확인 필요", no: "불가" }[r.permission.status]}</b>
                              {r.permission.why && <span className="block text-ink-500">{r.permission.why}</span>}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-xs leading-5 tabular-nums">
                              {r.mass ? <>지상 {num(r.mass.farGfa)}㎡{r.mass.units > 0 && ` · ${r.mass.units}${r.mass.unitLabel}`}<span className="block text-ink-500">용적률 {num(r.mass.farPct)}% · 주차 {r.mass.parking}대</span></> : r.permission.status === "no" ? "-" : "배치가 안 됨"}
                            </td>
                            {r.pf ? (
                              <>
                                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(r.pf.revenue)}</td>
                                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(r.pf.cost)}</td>
                                <td className={`whitespace-nowrap py-2 pr-3 text-right font-semibold tabular-nums ${r.pf.profit >= 0 ? "text-mint-700" : "text-coral-600"}`}>{money(r.pf.profit)}</td>
                                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{num(r.pf.margin, 1)}% <Grade pf={r.pf} /></td>
                              </>
                            ) : <td colSpan={4} className="py-2 pr-3 text-right text-xs text-ink-400">{r.mass ? (landPrice ? "분양가 입력 필요" : "땅값 입력 필요") : ""}</td>}
                            <td className="py-2 pr-2 text-right">{r.mass && <button type="button" onClick={() => setPicked(r.use)} className="whitespace-nowrap rounded-full border-2 border-ink-700 bg-white px-2.5 py-0.5 text-xs font-bold text-ink-700 hover:bg-ink-100">자세히</button>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-ink-500">
                    주거는 5층 이하 빌라로만 계산했습니다(아파트·주상복합 제외). 집은 이 지역 빌라 평균 거래가로 팔린다고 봤습니다. 오래된 집도 섞인 평균이라 새 집 분양가를 알면 아래에서 고치세요. 상가·사무실·호텔은 임대 수익으로만 값을 매겼습니다. 실제로는 땅의 가치 때문에 이보다 비싸게 팔리는 경우가 많으니 주변 매매 사례와 함께 보세요. &quot;확인 필요&quot; 용도는 추천에서 뺐습니다.
                  </p>
                </Block>

                {shown?.mass && (
                  <Block title={`${USE_LABEL[shown.use]} 가설계와 수지`}>
                    {shown.pf && (
                      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {[
                          ["매출", money(shown.pf.revenue), "bg-teal-400"],
                          ["총사업비", money(shown.pf.cost), "bg-sun-400"],
                          ["세전 이익", money(shown.pf.profit), shown.pf.profit >= 0 ? "bg-mint-400" : "bg-coral-400"],
                          ["이익률", `${num(shown.pf.margin, 1)}%`, shown.pf.profit >= 0 ? "bg-mint-400" : "bg-coral-400"],
                        ].map(([k, v, color]) => (
                          <div key={k} className={`rounded-[1.25rem] px-4 py-3 ${color}`}>
                            <dt className="text-xs font-bold">{k}</dt>
                            <dd className="text-xl font-black tabular-nums">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <div className="grid gap-8 md:grid-cols-2">
                      <div>
                        <Floors mass={shown.mass} />
                        <dl className="mt-4 divide-y divide-ink-100 border-y border-ink-200 text-sm">
                          {[
                            ["지상 연면적", sqm(shown.mass.farGfa)],
                            ["용적률", `${num(shown.mass.farPct)}% (한도 ${shown.mass.farLimit}%)`],
                            ["높이", `약 ${num(shown.mass.height, 1)}m`],
                            ["주차", `${shown.mass.parking}대${shown.mass.towerCars ? " (기계식 주차탑)" : ""}`],
                            ...(shown.mass.units ? [[shown.mass.unitLabel === "객실" ? "객실" : "세대 구성", `${shown.mass.units}${shown.mass.unitLabel}${shown.mass.unitArea ? ` (전용 ${shown.mass.unitArea}㎡)` : ""}`]] : []),
                            ["더 크게 못 짓는 이유", shown.mass.limit],
                          ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-ink-500">{k}</dt><dd className="text-right font-medium tabular-nums text-ink-900">{v}</dd></div>)}
                        </dl>
                        {shown.pf && (
                          <dl className="mt-4 divide-y divide-ink-100 border-y border-ink-200 text-sm">
                            {[
                              ["필요한 자기자본", money(shown.pf.equity)],
                              ["자기자본 대비 이익", `${num(shown.pf.roe, 1)}%`],
                              ...(shown.pf.yieldOnCost != null ? [["사업비 대비 연 순수익", `${num(shown.pf.yieldOnCost, 1)}% (대출 금리 ${a.rate}%)`]] : []),
                              ...(breakEven != null ? [["본전이 되는 분양가", `${num(breakEven)}만원/평 (지금 ${num((shown.use === "officetel" ? a.officetelPrice : a.salePrice) ?? 0)})`]] : []),
                              ["이익률 15%가 되는 땅값", shownMax ? `${money(shownMax)} 이하` : "땅값이 0원이어도 안 됨"],
                              ...stress.map((x) => [x.label, `이익 ${money(x.profit)}`]),
                            ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-ink-500">{k}</dt><dd className="text-right font-medium tabular-nums text-ink-900">{v}</dd></div>)}
                          </dl>
                        )}
                      </div>
                      <div>{shown.pf ? <ProFormaTable pf={shown.pf} /> : <p className="text-sm text-ink-500">땅값과 분양가를 넣으면 수지표가 나옵니다.</p>}</div>
                    </div>
                  </Block>
                )}

                {existing && (
                  <Block title="고쳐 쓸까, 새로 지을까">
                    {review && (
                      <>
                        <p className="text-sm text-ink-700">지금 용적률 <b>{num(review.current, 1)}%</b> → 한도 <b>{review.limit}%</b>{review.limit !== review.limitBase && ` (기본 ${review.limitBase}%)`}</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-ink-700">{review.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                      </>
                    )}
                    {contest.length > 1 ? (
                      <>
                        <table className="mt-4 w-full text-sm">
                          <thead className="border-b border-ink-300 text-left text-xs text-ink-500"><tr><th className="py-2 font-medium">방법</th><th className="py-2 text-right font-medium">총사업비</th><th className="py-2 text-right font-medium">이익</th><th className="py-2 text-right font-medium">이익률</th><th className="hidden py-2 text-right font-medium sm:table-cell">기간</th></tr></thead>
                          <tbody>
                            {contest.map((c) => (
                              <tr key={c.key} className="border-b border-ink-100">
                                <td className="py-2"><b>{c.label}</b><span className="block text-xs text-ink-500">{c.sub}</span></td>
                                <td className="py-2 text-right tabular-nums">{money(c.pf.cost)}</td>
                                <td className={`py-2 text-right font-semibold tabular-nums ${c.pf.profit >= 0 ? "text-mint-700" : "text-coral-600"}`}>{money(c.pf.profit)}</td>
                                <td className="py-2 text-right tabular-nums">{num(c.pf.margin, 1)}%</td>
                                <td className="hidden py-2 text-right tabular-nums sm:table-cell">{c.months}개월</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="mt-3 text-sm leading-6 text-ink-800">
                          이 가정에서는 <b>{contest[0].label}</b> 쪽이 {money(contest[0].pf.profit - contest[1].pf.profit)} {contest[0].pf.profit > 0 ? "더 남습니다" : "덜 잃습니다. 다만 어느 쪽도 이익이 나지 않습니다"}.
                        </p>
                        <p className="mt-1 text-xs leading-5 text-ink-500">
                          리모델링은 상가로 바꿔 쓰는 경우입니다. 구조 상태는 반영하지 않았으니 먼저 안전진단을 받으세요. 사용승인 5년이 지난 연면적 1,000㎡ 미만 건물은 상가로 용도를 바꿀 때 주차장을 더 만들지 않아도 됩니다. 증축은 늘어난 만큼 주차가 필요하고, 정북일조도 지켜야 합니다.
                        </p>
                      </>
                    ) : <p className="mt-3 text-sm text-ink-500">{landPrice ? "비교할 수 있는 안이 부족합니다. 분양가를 넣어 보세요." : "땅값을 넣으면 리모델링과 신축을 비교합니다."}</p>}
                  </Block>
                )}
              </>
            )}

            <Block
              title="계산에 쓴 가정"
              sub={<>결과는 이 숫자에 크게 좌우됩니다. 아는 값이 있으면 고치세요.{price.data ? ` 빌라 시세는 ${price.data.name} 최근 1년 ${price.data.count}건 평균입니다.` : price.isFetched ? " 이 지역 빌라 시세가 아직 없어 분양가를 직접 넣어야 합니다." : ""}</>}
            >
              <details className="border-t border-ink-200 py-3" open={a.salePrice == null}>
                <summary className="cursor-pointer text-sm font-semibold text-ink-900">신축 공사비 (만원/평)</summary>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {USE_KEYS.map((u) => <Num key={u} label={USE_LABEL[u]} unit="만원/평" value={a.cost[u]} onChange={(v) => setCostOver((c) => ({ ...c, [u]: v ?? 0 }))} />)}
                </div>
                <p className="mt-2 text-xs text-ink-500">2025~2026년 공개된 단가표와 계약 사례의 중간값입니다. 주차층까지 포함한 면적 기준이며 부가세는 뺐습니다. 호텔은 800~1,500만원으로 차이가 큽니다.</p>
              </details>
              {FIELDS.map((g, i) => (
                <details key={g.title} className="border-t border-ink-200 py-3" open={i === 0}>
                  <summary className="cursor-pointer text-sm font-semibold text-ink-900">{g.title}</summary>
                  <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                    {g.fields.map((f) => (
                      <div key={f.key}>
                        <Num
                          label={f.label}
                          unit={f.unit}
                          value={a[f.key]}
                          onChange={(v) => setOver((o) => ({ ...o, [f.key]: f.key === "salePrice" || f.key === "officetelPrice" ? v : f.key === "capRate" || f.key === "hotelCap" ? Math.max(0.5, v ?? 0.5) : (v ?? 0) }))}
                        />
                        <p className="mt-1 text-[11px] leading-4 text-ink-400">{f.basis}</p>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </Block>
            <p className="mt-6 text-xs leading-5 text-ink-500">
              {formatDate(RULES_AS_OF)} 법령과 조례로 만든 개략 검토이며 투자 조언이 아닙니다. 대지를 정사각형으로 보고 계산해서 실제 모양, 방위, 경사, 도로 사선, 지구단위계획에 따라 달라집니다.
              소득세·법인세와 부가세는 넣지 않았습니다. 계약하기 전에 건축사, 세무사, 관할 구청에 확인하세요. 자료: 국토교통부 토지이용계획·건축물대장(브이월드, 공공데이터포털), 한국부동산원, 국가법령정보센터.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
