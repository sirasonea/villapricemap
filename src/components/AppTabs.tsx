"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AuctionView from "@/components/AuctionView";
import DevelopView, { type DevelopRequest } from "@/components/DevelopView";
import InvestGuide from "@/components/InvestGuide";
import Icon from "@/components/icons";
import LogoutButton from "@/components/LogoutButton";
import MapView from "@/components/MapView";
import type { AuctionItem } from "@/lib/auctions/types";

type Tab = "map" | "auction" | "develop" | "guide";
const TABS: { id: Tab; label: string }[] = [
  { id: "map", label: "지도" },
  { id: "auction", label: "경매검색" },
  { id: "develop", label: "개발가설계" },
  { id: "guide", label: "투자비교" },
];

/** 메뉴(넓은 화면은 왼쪽 세로, 휴대폰은 아래): 지도(실거래가 + 경매 물건) / 경매검색(목록) / 개발가설계(주소로 용도별 규모·수지) / 투자비교(빌라·아파트 설명). The map stays mounted under the others. */
export default function AppTabs({ name, isAdmin, trialLeft }: { name: string; isAdmin: boolean; trialLeft: string | null }) {
  const [tab, setTab] = useState<Tab>("map");
  const [focusAuction, setFocusAuction] = useState<AuctionItem | null>(null);

  // Opened from an auction item: its address and land data fill the form. `n` remounts the view per request.
  const [develop, setDevelop] = useState<DevelopRequest>({ n: 0, item: null });

  // #auction, #develop and #guide in the URL open that tab directly (shareable, survives reload).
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

  const openDevelop = useCallback((item: AuctionItem) => {
    setDevelop((d) => ({ n: d.n + 1, item }));
    go("develop");
  }, [go]);

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <header className="flex h-11 shrink-0 items-center gap-3 bg-ink-700 px-3 text-xs text-white md:hidden">
        <Icon name="home" className="h-5 w-5 shrink-0" />
        <span className="truncate text-sm font-bold">빌라 실거래가</span>
        <div className="ml-auto flex shrink-0 items-center gap-3 whitespace-nowrap">
          {trialLeft && <span className="rounded-full bg-sun-400 px-2 py-0.5 font-bold text-ink-900">체험 {trialLeft}</span>}
          {isAdmin && <Link href="/admin" aria-label="회원 관리" className="p-1"><Icon name="members" className="h-5 w-5" /></Link>}
          <LogoutButton className="p-1"><Icon name="logout" className="h-5 w-5" /><span className="sr-only">로그아웃</span></LogoutButton>
        </div>
      </header>

      <div className="order-last flex shrink-0 bg-ink-700 text-white md:order-none md:w-[5.5rem] md:flex-col md:overflow-y-auto">
        <div className="hidden flex-col items-center gap-1 px-1 py-4 text-center text-xs font-bold leading-4 md:flex">
          <Icon name="home" className="h-9 w-9" />
          빌라
          <br />
          실거래가
        </div>
        <nav aria-label="화면" className="flex flex-1 md:flex-none md:flex-col">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => go(t.id)}
              className={`flex flex-1 flex-col items-center justify-center gap-1 whitespace-nowrap py-2 text-[11px] font-bold -outline-offset-4 md:h-[4.75rem] md:flex-none md:text-xs ${
                tab === t.id ? "bg-ink-50 text-coral-600" : "hover:bg-ink-800"
              }`}
            >
              <Icon name={t.id} className="h-6 w-6 md:h-7 md:w-7" />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto hidden flex-col items-center gap-3 px-1.5 py-4 text-center text-[11px] md:flex">
          {trialLeft && <span className="w-full rounded-lg bg-sun-400 px-1 py-1 font-bold leading-4 text-ink-900">체험<br />{trialLeft} 남음</span>}
          <span className="max-w-full truncate" title={name}>{name}</span>
          {isAdmin && (
            <Link href="/admin" className="flex flex-col items-center gap-0.5 hover:underline">
              <Icon name="members" />
              회원 관리
            </Link>
          )}
          <LogoutButton className="flex flex-col items-center gap-0.5 hover:underline"><Icon name="logout" />로그아웃</LogoutButton>
        </div>
      </div>
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <MapView focusAuction={focusAuction} onFocusHandled={() => setFocusAuction(null)} onDevelop={openDevelop} />
        {tab === "auction" && (
          <div className="absolute inset-0 z-30">
            <AuctionView
              onDevelop={openDevelop}
              onShowOnMap={(item) => {
                setFocusAuction(item);
                go("map");
              }}
            />
          </div>
        )}
        {/* Stays mounted so the numbers typed in survive a look at the map. */}
        <div className={`absolute inset-0 z-30 ${tab === "develop" ? "" : "hidden"}`}>
          <DevelopView key={develop.n} request={develop} />
        </div>
        {tab === "guide" && (
          <div className="absolute inset-0 z-30">
            <InvestGuide />
          </div>
        )}
      </div>
    </div>
  );
}
