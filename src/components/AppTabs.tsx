"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AuctionView from "@/components/AuctionView";
import InvestGuide from "@/components/InvestGuide";
import LogoutButton from "@/components/LogoutButton";
import MapView from "@/components/MapView";
import type { AuctionItem } from "@/lib/auctions/types";

type Tab = "map" | "auction" | "guide";
const TABS: { id: Tab; label: string }[] = [
  { id: "map", label: "지도" },
  { id: "auction", label: "경매검색" },
  { id: "guide", label: "투자비교" },
];

/** 상단 탭: 지도(실거래가 + 경매 물건) / 경매검색(목록) / 투자비교(빌라·아파트 설명). The map stays mounted under the others. */
export default function AppTabs({ name, isAdmin, trialLeft }: { name: string; isAdmin: boolean; trialLeft: string | null }) {
  const [tab, setTab] = useState<Tab>("map");
  const [focusAuction, setFocusAuction] = useState<AuctionItem | null>(null);

  // #auction and #guide in the URL open that tab directly (shareable, survives reload).
  useEffect(() => {
    const read = () => setTab(TABS.find((t) => t.id !== "map" && window.location.hash === `#${t.id}`)?.id ?? "map");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const go = useCallback((t: Tab) => {
    setTab(t);
    history.replaceState(null, "", t !== "map" ? `#${t}` : window.location.pathname + window.location.search);
  }, []);

  return (
    <div className="flex h-dvh flex-col">
      <nav className="z-30 flex h-11 shrink-0 items-center gap-1 border-b border-zinc-200 bg-white px-3" aria-label="화면">
        <span className="mr-3 hidden whitespace-nowrap text-sm font-bold text-zinc-900 sm:inline">빌라 실거래가</span>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => go(t.id)}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium ${
              tab === t.id ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            {t.label}
          </button>
        ))}
        <div className="ml-auto flex shrink-0 items-center gap-3 whitespace-nowrap text-xs">
          {trialLeft && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-700">체험 {trialLeft} 남음</span>}
          <span className="hidden max-w-32 truncate text-zinc-600 sm:inline">{name}</span>
          {isAdmin && <Link href="/admin" className="font-medium text-zinc-900 hover:underline">회원 관리</Link>}
          <LogoutButton />
        </div>
      </nav>
      <div className="relative flex-1 overflow-hidden">
        <MapView focusAuction={focusAuction} onFocusHandled={() => setFocusAuction(null)} />
        {tab === "auction" && (
          <div className="absolute inset-0 z-30">
            <AuctionView
              onShowOnMap={(item) => {
                setFocusAuction(item);
                go("map");
              }}
            />
          </div>
        )}
        {tab === "guide" && (
          <div className="absolute inset-0 z-30">
            <InvestGuide />
          </div>
        )}
      </div>
    </div>
  );
}
