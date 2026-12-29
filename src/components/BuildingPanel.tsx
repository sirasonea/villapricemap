"use client";

import { apiFetch } from "@/lib/apiFetch";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import type { BuildingDetail } from "@/lib/data/types";
import { formatDate, formatPpp, formatPrice, toPyeong } from "@/lib/format";

async function fetchBuilding(id: string): Promise<BuildingDetail> {
  const res = await apiFetch(`/api/buildings/${id}`);
  if (!res.ok) throw new Error(`건물 정보를 불러오지 못했습니다 (${res.status})`);
  return res.json();
}

/** 건물 상세: 데스크톱은 오른쪽 패널, 모바일은 하단 시트. */
export default function BuildingPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, isPending } = useQuery({ queryKey: ["building", id], queryFn: () => fetchBuilding(id) });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const active = data?.trades.filter((t) => !t.cancelled) ?? [];

  return (
    <aside
      aria-label="건물 거래 내역"
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[60dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-96 md:rounded-2xl"
    >
      <header className="flex items-start justify-between gap-3 border-b border-zinc-100 p-4">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-zinc-900">
            {data ? data.name || "이름 없는 건물" : isPending ? "불러오는 중…" : "건물 정보"}
          </h2>
          {data && (
            <>
              <p className="truncate text-sm text-zinc-500">{data.addressName ?? `${data.umdNm} ${data.jibun}`}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-zinc-600">
                {data.houseType && <span className="rounded bg-zinc-100 px-1.5 py-0.5">{data.houseType}</span>}
                {data.buildYear && <span className="rounded bg-zinc-100 px-1.5 py-0.5">{data.buildYear}년 준공</span>}
                <span className="rounded bg-zinc-100 px-1.5 py-0.5">거래 {active.length}건</span>
              </div>
            </>
          )}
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

      <div className="overflow-y-auto p-2">
        {error && <p className="p-3 text-sm text-red-600">{(error as Error).message}</p>}
        <ul className="divide-y divide-zinc-100">
          {data?.trades.map((t) => (
            <li key={t.txId} className={`px-2 py-3 ${t.cancelled ? "text-zinc-400" : ""}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm tabular-nums">{formatDate(t.dealDate)}</span>
                <span className={`text-base font-semibold tabular-nums ${t.cancelled ? "line-through" : "text-zinc-900"}`}>
                  {formatPrice(t.price)}
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2 text-xs text-zinc-500">
                <span className="tabular-nums">
                  전용 {t.area}㎡ ({toPyeong(t.area)}평){t.floor != null && ` · ${t.floor}층`}
                  {t.dealingGbn && ` · ${t.dealingGbn}`}
                </span>
                <span className="tabular-nums">{formatPpp(t.pricePerPyeong)}/평</span>
              </div>
              {t.cancelled && (
                <span className="mt-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-500">
                  해제된 거래{t.cancelDate && ` (${formatDate(t.cancelDate)})`}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-400">
        출처: 국토교통부 실거래가 공개시스템 · 평당가는 전용면적 기준
      </p>
    </aside>
  );
}
