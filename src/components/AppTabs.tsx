"use client";

import { useCallback, useEffect, useState } from "react";
import AuctionView from "@/components/AuctionView";
import MapView from "@/components/MapView";
import type { AuctionItem } from "@/lib/auctions/types";

type Tab = "map" | "auction";
const TABS: { id: Tab; label: string }[] = [
  { id: "map", label: "지도" },
  { id: "auction", label: "경매검색" },
];

/** 상단 탭: 지도(실거래가 + 경매 물건) / 경매검색(목록). The map stays mounted under the list. */
export default function AppTabs() {
  const [tab, setTab] = useState<Tab>("map");
  const [focusAuction, setFocusAuction] = useState<AuctionItem | null>(null);

  // #auction in the URL opens the list directly (shareable, survives reload).
  useEffect(() => {
    const read = () => setTab(window.location.hash === "#auction" ? "auction" : "map");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const go = useCallback((t: Tab) => {
    setTab(t);
    history.replaceState(null, "", t === "auction" ? "#auction" : window.location.pathname + window.location.search);
  }, []);

  return (
    <div className="flex h-dvh flex-col">
      <nav className="z-30 flex h-11 shrink-0 items-center gap-1 border-b border-zinc-200 bg-white px-3" aria-label="화면">
        <span className="mr-3 text-sm font-bold text-zinc-900">빌라 실거래가</span>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => go(t.id)}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              tab === t.id ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            {t.label}
          </button>
        ))}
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
      </div>
    </div>
  );
}
