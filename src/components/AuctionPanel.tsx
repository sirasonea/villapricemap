"use client";

import { useEffect } from "react";
import { AUCTION_KIND_LABEL, minRate, type AuctionItem } from "@/lib/auctions/types";
import { formatDate, formatPrice, toPyeong } from "@/lib/format";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="shrink-0 text-sm text-zinc-500">{label}</dt>
      <dd className="text-right text-sm font-medium tabular-nums text-zinc-900">{children}</dd>
    </div>
  );
}

export const area = (m2: number | null) => (m2 != null ? `${m2}㎡ (${toPyeong(m2)}평)` : "-");

/** 경매 물건 상세: 데스크톱은 오른쪽 패널, 모바일은 하단 시트. */
export default function AuctionPanel({ item, onClose }: { item: AuctionItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const rate = minRate(item);

  return (
    <aside
      aria-label="경매 물건 상세"
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[60dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-96 md:rounded-2xl"
    >
      <header className="flex items-start justify-between gap-3 border-b border-zinc-100 p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-red-600">
            경매 · {AUCTION_KIND_LABEL[item.kind]}
          </p>
          <h2 className="truncate text-lg font-semibold text-zinc-900">
            {item.caseNo}
            {item.itemNo && item.itemNo !== "1" && <span className="text-zinc-500"> [{item.itemNo}]</span>}
          </h2>
          <p className="text-sm text-zinc-500">{item.address}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-zinc-600">
            <span className="rounded bg-zinc-100 px-1.5 py-0.5">{item.usage}</span>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5">{item.court}</span>
            <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-600">{item.status}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="-m-1 rounded-full p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        >
          ✕
        </button>
      </header>
      <dl className="divide-y divide-zinc-100 overflow-y-auto px-4">
        <Row label="감정가">{item.appraisal != null ? formatPrice(item.appraisal) : "-"}</Row>
        <Row label="최저가">
          {item.minPrice != null ? formatPrice(item.minPrice) : "-"}
          {rate != null && <span className="ml-1 text-red-600">({rate}%)</span>}
        </Row>
        <Row label="유찰">{item.failCount}회</Row>
        <Row label="매각기일">{item.saleDate ? formatDate(item.saleDate) : "-"}</Row>
        <Row label="건물면적">{area(item.buildingArea)}</Row>
        <Row label="대지면적">{area(item.landArea)}</Row>
        {item.note && <Row label="비고">{item.note}</Row>}
      </dl>
      <div className="mt-auto border-t border-zinc-100 p-4">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-lg bg-zinc-900 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-700"
        >
          옥션원에서 자세히 보기 ↗
        </a>
        <p className="mt-2 text-[11px] text-zinc-400">출처: 옥션원(auction1.co.kr) · 수집 시점 기준이며 실제 진행은 법원 공고를 확인하세요</p>
      </div>
    </aside>
  );
}
