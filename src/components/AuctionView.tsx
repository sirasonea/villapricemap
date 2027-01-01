"use client";

import { useMemo, useState } from "react";
import { RiskBadge, area } from "@/components/AuctionPanel";
import { useAuctions } from "@/hooks/useAuctions";
import { AUCTION_KINDS, AUCTION_KIND_LABEL, RISK_LABEL, minRate, type AuctionItem, type AuctionKind, type RiskLevel } from "@/lib/auctions/types";
import { formatDate, formatPrice } from "@/lib/format";

/** "서울 마포구 망원동 …" → "서울 마포구"; "경기 수원시 팔달구 …" → "경기 수원시". */
const regionOf = (address: string) => address.split(/\s+/).slice(0, 2).join(" ");

type Sort = "saleDate" | "minPrice" | "rate";

/** 경매검색 탭: 옥션원에서 모은 진행 물건을 종류별로 정리한 목록. */
export default function AuctionView({ onShowOnMap, onDevelop }: { onShowOnMap: (item: AuctionItem) => void; onDevelop: (item: AuctionItem) => void }) {
  const [kind, setKind] = useState<AuctionKind>("villa");
  const [region, setRegion] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("saleDate");
  const [risk, setRisk] = useState<RiskLevel | "">("");
  const { data, isPending, error } = useAuctions(kind);
  const items = useMemo(() => data?.items ?? [], [data]);

  const regions = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) m.set(regionOf(it.address), (m.get(regionOf(it.address)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ko"));
  }, [items]);

  const rows = useMemo(() => {
    const q = query.trim();
    const out = items.filter(
      (it) =>
        (!region || regionOf(it.address) === region) &&
        (!risk || it.risk === risk) &&
        (!q || `${it.address} ${it.caseNo} ${it.usage} ${it.status} ${it.note}`.includes(q)),
    );
    const key: Record<Sort, (a: AuctionItem) => number | string> = {
      saleDate: (a) => a.saleDate ?? "9999",
      minPrice: (a) => a.minPrice ?? Infinity,
      rate: (a) => minRate(a) ?? Infinity,
    };
    return out.sort((a, b) => (key[sort](a) < key[sort](b) ? -1 : key[sort](a) > key[sort](b) ? 1 : 0));
  }, [items, region, query, sort, risk]);

  const failCounts = useMemo(() => {
    const newCount = rows.filter((r) => r.failCount === 0).length;
    return { newCount, failed: rows.length - newCount };
  }, [rows]);

  return (
    <div className="flex h-full flex-col bg-ink-50">
      <div className="px-3 pt-3 sm:px-5 sm:pt-5">
        <div className="flex gap-2" role="tablist" aria-label="경매 물건 종류">
          {AUCTION_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => {
                setKind(k);
                setRegion("");
              }}
              className={`rounded-full border-2 border-ink-700 px-4 py-1.5 text-sm font-bold ${
                kind === k ? "bg-ink-700 text-white" : "bg-white text-ink-700 hover:bg-ink-100"
              }`}
            >
              {AUCTION_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 py-3 text-sm sm:px-5">
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          aria-label="지역"
          className="rounded-lg border-2 border-ink-200 bg-white px-2 py-1.5"
        >
          <option value="">전체 지역 ({items.length})</option>
          {regions.map(([r, n]) => (
            <option key={r} value={r}>
              {r} ({n})
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label="정렬"
          className="rounded-lg border-2 border-ink-200 bg-white px-2 py-1.5"
        >
          <option value="saleDate">매각기일 빠른 순</option>
          <option value="minPrice">최저가 낮은 순</option>
          <option value="rate">최저가율 낮은 순</option>
        </select>
        <select
          value={risk}
          onChange={(e) => setRisk(e.target.value as RiskLevel | "")}
          aria-label="권리분석"
          className="rounded-lg border-2 border-ink-200 bg-white px-2 py-1.5"
        >
          <option value="">권리분석 전체</option>
          {(["safe", "caution", "danger"] as RiskLevel[]).map((l) => (
            <option key={l} value={l}>
              {RISK_LABEL[l]} ({items.filter((it) => it.risk === l).length})
            </option>
          ))}
        </select>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="주소·사건번호·상태 검색"
          className="min-w-40 flex-1 rounded-lg border-2 border-ink-200 bg-white px-3 py-1.5"
        />
        <span className="text-xs text-ink-500 md:hidden">
          {rows.length.toLocaleString("ko-KR")}건 (신건 {failCounts.newCount} · 유찰 {failCounts.failed})
          {data?.collectedAt && ` · ${new Date(data.collectedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })} 수집`}
        </span>
      </div>

      {data && items.length > 0 && (
        <dl className="mx-5 mb-4 hidden grid-cols-4 gap-4 md:grid">
          {[
            { label: "찾은 물건", value: rows.length, color: "bg-coral-400", sub: data.collectedAt && `${new Date(data.collectedAt).toLocaleDateString("ko-KR", { dateStyle: "short" })} 수집` },
            { label: "신건", value: failCounts.newCount, color: "bg-teal-400" },
            { label: "유찰", value: failCounts.failed, color: "bg-sun-400" },
            { label: RISK_LABEL.safe, value: rows.filter((r) => r.risk === "safe").length, color: "bg-mint-400" },
          ].map((t) => (
            <div key={t.label} className={`rounded-[1.25rem] px-5 py-3 ${t.color}`}>
              <dt className="text-sm font-bold">{t.label}</dt>
              <dd className="flex items-baseline justify-between gap-2">
                <span className="text-3xl font-black tabular-nums">{t.value.toLocaleString("ko-KR")}</span>
                {t.sub && <span className="truncate text-xs">{t.sub}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="card mx-3 min-h-0 flex-1 overflow-auto sm:mx-5">
        {error && <p className="p-4 text-sm text-coral-600">{(error as Error).message}</p>}
        {isPending && <p className="p-4 text-sm text-ink-500">불러오는 중…</p>}
        {data && items.length === 0 && (
          <p className="p-6 text-sm text-ink-500">아직 수집된 물건이 없습니다. 옥션원에서 수집한 뒤 여기에 표시됩니다.</p>
        )}
        {rows.length > 0 && (
          <table className="w-full min-w-[64rem] border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-10 bg-ink-100 text-left text-xs text-ink-700">
              <tr>
                {["매각기일", "사건번호", "용도", "소재지", "면적 (건물 / 대지)", "감정가", "최저가", "상태", "권리분석", ""].map((h) => (
                  <th key={h} className="border-b border-ink-200 px-3 py-2.5 font-bold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white">
              {rows.map((it) => {
                const rate = minRate(it);
                return (
                  <tr key={it.id} className="align-top hover:bg-ink-50">
                    <td className="border-b border-ink-100 px-3 py-2 tabular-nums whitespace-nowrap">
                      {it.saleDate ? formatDate(it.saleDate) : "-"}
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 whitespace-nowrap">
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-700 hover:underline">
                        {it.caseNo}
                        {it.itemNo && it.itemNo !== "1" && ` [${it.itemNo}]`}
                      </a>
                      <div className="text-xs text-ink-500">{it.court}</div>
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 whitespace-nowrap">{it.usage}</td>
                    <td className="min-w-64 border-b border-ink-100 px-3 py-2">
                      {it.address}
                      {it.note && <div className="text-xs text-sun-700">{it.note}</div>}
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 text-xs tabular-nums whitespace-nowrap">
                      {area(it.buildingArea)}
                      <br />
                      {area(it.landArea)}
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 tabular-nums whitespace-nowrap">
                      {it.appraisal != null ? formatPrice(it.appraisal) : "-"}
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 tabular-nums whitespace-nowrap">
                      <span className="font-semibold">{it.minPrice != null ? formatPrice(it.minPrice) : "-"}</span>
                      {rate != null && <span className="ml-1 text-xs text-coral-600">{rate}%</span>}
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 whitespace-nowrap">
                      <span className={it.failCount === 0 ? "text-teal-700" : "text-coral-600"}>{it.status}</span>
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 whitespace-nowrap">
                      {it.risk ? <RiskBadge level={it.risk} /> : <span className="text-xs text-ink-400">-</span>}
                    </td>
                    <td className="border-b border-ink-100 px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={it.lat == null}
                        onClick={() => onShowOnMap(it)}
                        title="지도에서 위치와 등기·임차인·권리분석 보기"
                        className="rounded-full border-2 border-ink-700 px-2.5 py-0.5 text-xs font-bold text-ink-700 hover:bg-ink-100 disabled:opacity-40"
                      >
                        지도에서 보기
                      </button>
                      {it.kind === "rebuild" && (
                        <button
                          type="button"
                          onClick={() => onDevelop(it)}
                          title="이 땅의 용도별 규모와 수지 계산"
                          className="ml-1 rounded-full border-2 border-mint-400 bg-mint-400 px-2.5 py-0.5 text-xs font-bold text-ink-900 hover:brightness-95"
                        >
                          개발가설계
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="px-4 py-1.5 text-[11px] sm:px-6 text-ink-400">
        출처: 옥션원(auction1.co.kr) · 진행 물건만, 수집 시점 기준 · 서울, 인천, 경기 수원·성남·하남·부천·과천
      </p>
    </div>
  );
}
