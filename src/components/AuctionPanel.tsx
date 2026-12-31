"use client";

import { apiFetch } from "@/lib/apiFetch";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  AUCTION_KIND_LABEL,
  RISK_LABEL,
  minRate,
  type AuctionDetail,
  type AuctionItem,
  type RiskLevel,
} from "@/lib/auctions/types";
import { formatDate, formatPrice, toPyeong } from "@/lib/format";
import SiteDesign from "./SiteDesign";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="shrink-0 text-sm text-zinc-500">{label}</dt>
      <dd className="text-right text-sm font-medium tabular-nums text-zinc-900">{children}</dd>
    </div>
  );
}

const RISK_STYLE: Record<RiskLevel, string> = {
  safe: "bg-emerald-50 text-emerald-700 border-emerald-200",
  caution: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
};

export function RiskBadge({ level }: { level: RiskLevel }) {
  return <span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${RISK_STYLE[level]}`}>{RISK_LABEL[level]}</span>;
}

function Section({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-t border-zinc-100">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-zinc-900">
        {title}
        <span className="text-zinc-400 transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

const fmtMan = (m: number | null) => (m == null ? "미상" : m >= 10000 ? formatPrice(m) : `${m.toLocaleString("ko-KR")}만`);

function DetailSections({ productId }: { productId: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["auctionDetail", productId],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<AuctionDetail | null> => {
      const res = await apiFetch(`/api/auctions/${productId}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`상세 정보를 불러오지 못했습니다 (${res.status})`);
      return res.json();
    },
  });
  if (isPending) return <p className="border-t border-zinc-100 px-4 py-3 text-sm text-zinc-500">권리분석 불러오는 중…</p>;
  if (error) return <p className="border-t border-zinc-100 px-4 py-3 text-sm text-red-600">{(error as Error).message}</p>;
  if (!data) return <p className="border-t border-zinc-100 px-4 py-3 text-sm text-zinc-500">이 물건은 아직 등기부·임차인 정보를 수집하지 않았습니다.</p>;
  const a = data.analysis;
  return (
    <>
      <Section title="권리분석" open>
        <div className="mb-2 flex items-center gap-2">
          <RiskBadge level={a.level} />
          {a.assumeDeposit > 0 && <span className="text-xs text-red-700">인수 예상 보증금 {fmtMan(a.assumeDeposit)}</span>}
        </div>
        <ul className="list-disc space-y-1 pl-4 text-sm text-zinc-700">
          {a.summary.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        {a.assumedRights.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-red-700">인수되는 등기상 권리</p>
            <ul className="mt-1 space-y-0.5 text-xs text-zinc-700">
              {a.assumedRights.map((r) => (
                <li key={r}>• {r}</li>
              ))}
            </ul>
          </div>
        )}
        {a.tenantRisks.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-amber-800">대항력 있는 임차인</p>
            <ul className="mt-1 space-y-0.5 text-xs text-zinc-700">
              {a.tenantRisks.map((r) => (
                <li key={r}>• {r}</li>
              ))}
            </ul>
          </div>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-zinc-600">
          <dt>말소기준권리</dt>
          <dd className="text-right text-zinc-900">{data.malsoDate ?? "-"}</dd>
          <dt>배당요구종기일</dt>
          <dd className="text-right text-zinc-900">{data.baedangEnd ?? "-"}</dd>
          {Object.entries(data.caseInfo).map(([k, v]) => (
            <div key={k} className="contents">
              <dt>{k}</dt>
              <dd className="text-right text-zinc-900">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] leading-snug text-zinc-400">
          옥션원 자료를 규칙에 따라 자동 분석한 참고용 결과이며 법률 자문이 아닙니다. 입찰 전 법원의 매각물건명세서·현황조사서·감정평가서와 등기부를 직접 확인하세요.
        </p>
      </Section>

      <Section title={`임차인현황 (${data.tenants.length}명)`}>
        {data.tenants.length === 0 ? (
          <p className="text-sm text-zinc-500">등록된 임차인이 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {data.tenants.map((t, i) => (
              <li key={i} className="rounded-lg border border-zinc-100 p-2 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-zinc-900">
                    {t.name} <span className="font-normal text-zinc-500">{t.part}</span>
                  </span>
                  <span className={t.opposable === "있음" ? "font-semibold text-red-600" : "text-zinc-500"}>
                    대항력 {t.opposable || "-"}
                  </span>
                </div>
                <div className="mt-1 grid grid-cols-3 gap-1 text-zinc-600 tabular-nums">
                  <span>전입 {t.moveIn ?? "미상"}</span>
                  <span>확정 {t.fixedDate ?? "미상"}</span>
                  <span>배당요구 {t.claimDate ?? "없음"}</span>
                </div>
                <div className="mt-1 text-zinc-800">
                  보증금 {fmtMan(t.deposit)}
                  {t.rent != null && ` / 월 ${fmtMan(t.rent)}`}
                  {t.expected && <span className="ml-1 text-zinc-500">· {t.expected.replace(/\n/g, " ")}</span>}
                </div>
                {t.etc && <p className="mt-1 whitespace-pre-line text-zinc-500">{t.etc}</p>}
              </li>
            ))}
          </ul>
        )}
        {data.tenantNote && <p className="mt-2 whitespace-pre-line text-xs text-zinc-500">{data.tenantNote}</p>}
      </Section>

      {data.registries.map((r) => (
        <Section key={r.title} title={`${r.title}${r.totalClaims ? ` (채권액 ${r.totalClaims})` : ""}`}>
          <ol className="space-y-1.5 text-xs">
            {r.entries.map((e) => (
              <li key={e.no + e.date + e.type} className="flex gap-2">
                <span className="w-20 shrink-0 tabular-nums text-zinc-500">{e.date}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-zinc-900">{e.type}</span>
                  {e.holder && <span className="text-zinc-600"> · {e.holder}</span>}
                  {e.amount && <span className="text-zinc-600"> · {e.amount}</span>}
                  {e.note && <span className="block whitespace-pre-line text-zinc-400">{e.note}</span>}
                </span>
                <span className="shrink-0">
                  {e.isMalso && <span className="mr-1 rounded bg-zinc-900 px-1 text-[10px] text-white">말소기준</span>}
                  {e.status !== "-" && (
                    <span className={`rounded px-1 text-[10px] ${e.status === "인수" ? "bg-red-600 text-white" : "bg-zinc-100 text-zinc-500"}`}>
                      {e.status}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      ))}

      {data.caution && (
        <Section title="매각물건명세서 주의사항" open={a.level !== "safe"}>
          <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-700">{data.caution}</p>
        </Section>
      )}
      {data.notes && (
        <Section title="참고사항 (감정평가·현황조사·건축물대장)">
          <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-700">{data.notes}</p>
        </Section>
      )}
    </>
  );
}

export const area = (m2: number | null) => (m2 != null ? `${m2}㎡ (${toPyeong(m2)}평)` : "-");

/** 경매 물건 상세: 데스크톱은 오른쪽 패널, 모바일은 하단 시트. */
export default function AuctionPanel({ item, onClose, onDevelop }: { item: AuctionItem; onClose: () => void; onDevelop: (item: AuctionItem) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const rate = minRate(item);

  return (
    <aside
      aria-label="경매 물건 상세"
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[70dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-[30rem] md:rounded-2xl"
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
            {item.risk && <RiskBadge level={item.risk} />}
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
      <div className="min-h-0 flex-1 overflow-y-auto">
      <dl className="divide-y divide-zinc-100 px-4">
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
      {item.kind === "rebuild" && (
        <Section title="신축 설계 검토 (빌라 몇 세대?)" open>
          <SiteDesign item={item} />
        </Section>
      )}
      <DetailSections productId={item.productId} />
      </div>
      <div className="border-t border-zinc-100 p-4">
        {item.kind === "rebuild" && (
          <button
            type="button"
            onClick={() => onDevelop(item)}
            className="mb-2 block w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-indigo-500"
          >
            개발가설계: 용도 비교와 수지 보기
          </button>
        )}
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
