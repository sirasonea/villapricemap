"use client";

import { apiFetch } from "@/lib/apiFetch";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import Script from "next/script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AuctionPanel from "@/components/AuctionPanel";
import BuildingPanel from "@/components/BuildingPanel";
import PriceToggle from "@/components/PriceToggle";
import RedevPanel from "@/components/RedevPanel";
import RegionPanel from "@/components/RegionPanel";
import { useAuctions } from "@/hooks/useAuctions";
import { usePriceMode, type PriceMode } from "@/hooks/usePriceMode";
import { useRedev } from "@/hooks/useRedev";
import { REDEV_MAX_LEVEL, useRedevLayer } from "@/hooks/useRedevLayer";
import { AUCTION_KINDS, type AuctionItem, type AuctionKind } from "@/lib/auctions/types";
import type { BuildingMarker, RegionBubble } from "@/lib/data/types";
import { formatPpp, formatPrice } from "@/lib/format";
import { tilesForBounds, type Bounds } from "@/lib/geo";
import { REDEV_CATEGORIES, REDEV_CATEGORY_LABEL, REDEV_PHASES, type RedevCategory, type RedevZone } from "@/lib/redev/types";
import { MARKER_MAX_LEVEL, REGION_LABEL, ZOOM_INTO, regionLevelFor, tierOf, type Tier } from "@/lib/mapLevels";

const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;
// 데이터가 적재된 서울 마포구(망원·합정) 근처에서 시작
const DEFAULT_CENTER = { lat: 37.5555, lng: 126.9105 };
const DEFAULT_LEVEL = 3;
const MAX_MARKERS = 300;
const MARKER_H = 24; // px, marker height incl. gap
const MARKER_GAP = 4;
const BUBBLE_W = 96; // px, approximate region bubble size incl. gap
const BUBBLE_H = 58;
/** Auction items show up to this level (구 bubbles); as labeled pins up to MARKER_MAX_LEVEL, dots above. */
const AUCTION_MAX_LEVEL = 8;
const MAX_AUCTIONS = 600;
const AUCTION_COLOR: Record<AuctionKind, string> = {
  villa: "border-red-700 bg-red-600",
  rebuild: "border-violet-800 bg-violet-600",
};

export interface View {
  level: number;
  bounds: Bounds;
  /** lat/lng → container pixel for this view (captured when the map went idle). */
  toPoint: (lat: number, lng: number) => { x: number; y: number };
}

type TileResponse = { tile: string; buildings: BuildingMarker[] };

// Stable function so useQueries can memoize the combined result.
const combineTiles = (results: UseQueryResult<TileResponse>[]) => ({
  buildings: results.flatMap((r) => r.data?.buildings ?? []),
  loading: results.some((r) => r.isPending),
  failed: results.some((r) => r.isError),
});

function markerLabel(b: BuildingMarker, mode: PriceMode) {
  return mode === "ppp" ? formatPpp(b.latest.pricePerPyeong) : formatPrice(b.latest.price);
}

/** Fill a marker element: price, optional "/평" unit, and a trade-count badge. */
function renderMarker(el: HTMLButtonElement, b: BuildingMarker, mode: PriceMode, selected: boolean) {
  el.className = `relative -translate-y-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold shadow-md transition-colors ${
    selected ? "border-blue-700 bg-blue-600 text-white" : "border-zinc-300 bg-white text-zinc-900 hover:border-blue-500"
  }`;
  el.replaceChildren();
  el.append(markerLabel(b, mode));
  if (mode === "ppp") {
    const unit = document.createElement("span");
    unit.className = `ml-0.5 font-normal ${selected ? "text-blue-100" : "text-zinc-400"}`;
    unit.textContent = "/평";
    el.append(unit);
  }
  if (b.txCount > 1) {
    const badge = document.createElement("span");
    badge.className = "absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-orange-500 px-1 text-center text-[10px] leading-4 text-white";
    badge.textContent = String(b.txCount);
    el.append(badge);
  }
  el.setAttribute(
    "aria-label",
    `${b.name || "건물"} 최근 거래 ${formatPrice(b.latest.price)}, 평당 ${formatPpp(b.latest.pricePerPyeong)}`,
  );
}

const TIER_STYLE: Record<Tier, string> = {
  low: "border-sky-600 bg-sky-500",
  mid: "border-emerald-700 bg-emerald-600",
  high: "border-rose-700 bg-rose-500",
};

/** Fill a region bubble: name, average 평당가 and trade count. */
function renderBubble(el: HTMLButtonElement, r: RegionBubble, tier: Tier, selected: boolean) {
  el.className = `flex -translate-y-1/2 flex-col items-center rounded-2xl border-2 px-3 py-1.5 leading-tight text-white shadow-lg transition-transform hover:scale-105 ${TIER_STYLE[tier]} ${
    selected ? "scale-110 ring-4 ring-zinc-900/70" : ""
  }`;
  el.replaceChildren();
  const name = document.createElement("span");
  name.className = "text-[11px] font-medium opacity-90";
  name.textContent = r.name;
  const price = document.createElement("span");
  price.className = "text-sm font-bold";
  price.textContent = r.avgPricePerPyeong != null ? `${formatPpp(r.avgPricePerPyeong)}/평` : "-";
  const count = document.createElement("span");
  count.className = "text-[10px] opacity-80";
  count.textContent = `${r.count.toLocaleString("ko-KR")}건`;
  el.append(name, price, count);
  el.setAttribute(
    "aria-label",
    `${r.name} 최근 1년 평균 평당 ${r.avgPricePerPyeong != null ? formatPpp(r.avgPricePerPyeong) : "없음"}, 거래 ${r.count}건`,
  );
}

/** Fill an auction marker: a labeled pin when zoomed in, a dot when zoomed out. */
function renderAuction(el: HTMLButtonElement, a: AuctionItem, labeled: boolean, selected: boolean) {
  const color = AUCTION_COLOR[a.kind];
  el.replaceChildren();
  if (labeled) {
    el.className = `-translate-y-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-semibold text-white shadow-md ${color} ${
      selected ? "scale-110 ring-2 ring-zinc-900" : ""
    }`;
    el.textContent = `경매 ${a.minPrice != null ? formatPrice(a.minPrice) : a.usage}`;
  } else {
    el.className = `block h-3 w-3 rounded-full border-2 border-white shadow ${color.split(" ")[1]} ${
      selected ? "scale-150 ring-2 ring-zinc-900" : ""
    }`;
  }
  el.setAttribute("aria-label", `경매 ${a.caseNo} ${a.usage} 최저가 ${a.minPrice != null ? formatPrice(a.minPrice) : "-"}`);
}

export default function MapView({
  focusAuction = null,
  onFocusHandled,
  onDevelop,
}: {
  /** An item picked in the 경매검색 list: center on it and open its panel. */
  focusAuction?: AuctionItem | null;
  onFocusHandled?: () => void;
  /** Open 개발가설계 with this item's land. */
  onDevelop: (item: AuctionItem) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const overlaysRef = useRef(new Map<string, { overlay: kakao.maps.CustomOverlay; el: HTMLButtonElement }>());
  const bubblesRef = useRef(new Map<string, { overlay: kakao.maps.CustomOverlay; el: HTMLButtonElement }>());
  const auctionsRef = useRef(new Map<string, { overlay: kakao.maps.CustomOverlay; el: HTMLButtonElement }>());
  const [sdkError, setSdkError] = useState<string | null>(
    KAKAO_KEY ? null : "NEXT_PUBLIC_KAKAO_MAP_KEY 가 설정되지 않았습니다. SETUP.md 를 참고하세요.",
  );
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<RegionBubble | null>(null);
  const [mode, setMode] = usePriceMode();
  const [selectedAuction, setSelectedAuction] = useState<AuctionItem | null>(null);
  const [auctionLayers, setAuctionLayers] = useState<Record<AuctionKind, boolean>>({ villa: true, rebuild: true });
  const [redevLayers, setRedevLayers] = useState<Record<RedevCategory, boolean>>({ redevelop: true, rebuild: false, small: false });
  const [selectedZone, setSelectedZone] = useState<RedevZone | null>(null);
  const redev = useRedev();
  const villaAuctions = useAuctions("villa");
  const rebuildAuctions = useAuctions("rebuild");

  const showMarkers = view !== null && view.level <= MARKER_MAX_LEVEL;
  const regionLevel = view ? regionLevelFor(view.level) : null;

  const regionsQuery = useQuery({
    queryKey: ["regions", regionLevel],
    enabled: regionLevel !== null,
    queryFn: async (): Promise<RegionBubble[]> => {
      const res = await apiFetch(`/api/regions?level=${regionLevel}`);
      if (!res.ok) throw new Error(`regions: ${res.status}`);
      return (await res.json()).regions;
    },
  });

  // Bubbles in view (with a margin so they don't pop at the edges), colored against their mean.
  const { bubbles, hiddenBubbles } = useMemo(() => {
    if (!view || !regionLevel || !regionsQuery.data) return { bubbles: [], hiddenBubbles: 0 };
    const { swLat, swLng, neLat, neLng } = view.bounds;
    const mLat = (neLat - swLat) * 0.1;
    const mLng = (neLng - swLng) * 0.1;
    const inView = regionsQuery.data.filter(
      (r) => r.lat >= swLat - mLat && r.lat <= neLat + mLat && r.lng >= swLng - mLng && r.lng <= neLng + mLng,
    );
    const priced = inView.filter((r) => r.avgPricePerPyeong != null);
    // Trade-weighted, so a 동 with a handful of trades doesn't shift the reference.
    const weight = priced.reduce((a, r) => a + r.count, 0);
    const mean = priced.reduce((a, r) => a + r.avgPricePerPyeong! * r.count, 0) / (weight || 1);
    // Busiest regions first; skip a bubble that would cover one already placed.
    const placed: { x: number; y: number }[] = [];
    const out: { region: RegionBubble; tier: Tier }[] = [];
    for (const r of [...inView].sort((a, b) => b.count - a.count)) {
      const p = view.toPoint(r.lat, r.lng);
      if (placed.some((q) => Math.abs(q.x - p.x) < BUBBLE_W && Math.abs(q.y - p.y) < BUBBLE_H)) continue;
      placed.push(p);
      out.push({ region: r, tier: r.avgPricePerPyeong != null ? tierOf(r.avgPricePerPyeong, mean) : "mid" });
    }
    return { bubbles: out, hiddenBubbles: inView.length - out.length };
  }, [view, regionLevel, regionsQuery.data]);
  const tiles = useMemo(() => (view && showMarkers ? tilesForBounds(view.bounds) : []), [view, showMarkers]);

  const { buildings, loading, failed } = useQueries({
    queries: tiles.map((tile) => ({
      queryKey: ["tile", tile],
      queryFn: async (): Promise<TileResponse> => {
        const res = await apiFetch(`/api/tiles/${tile}`);
        if (!res.ok) throw new Error(`tile ${tile}: ${res.status}`);
        return res.json();
      },
    })),
    combine: combineTiles,
  });

  // Buildings inside the visible bounds, most recent trade first. A marker that would overlap
  // one already placed is hidden until the user zooms in (villas are dense).
  const { shown, hidden } = useMemo(() => {
    if (!view) return { shown: [], hidden: 0 };
    const { swLat, swLng, neLat, neLng } = view.bounds;
    const inView = buildings.filter((b) => b.lat >= swLat && b.lat <= neLat && b.lng >= swLng && b.lng <= neLng);
    inView.sort((a, b) => (a.latest.dealDate < b.latest.dealDate ? 1 : -1));

    const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const out: BuildingMarker[] = [];
    for (const b of inView) {
      if (out.length >= MAX_MARKERS) break;
      const p = view.toPoint(b.lat, b.lng);
      const w = markerLabel(b, mode).length * 7 + (mode === "ppp" ? 34 : 22);
      const box = { x1: p.x - w / 2, x2: p.x + w / 2, y1: p.y - MARKER_H, y2: p.y };
      const hit = placed.some(
        (q) => box.x1 < q.x2 + MARKER_GAP && box.x2 + MARKER_GAP > q.x1 && box.y1 < q.y2 && box.y2 > q.y1,
      );
      if (hit) continue;
      placed.push(box);
      out.push(b);
    }
    // Keep the selected building's marker visible.
    if (selected && !out.some((b) => b.id === selected)) {
      const sel = inView.find((b) => b.id === selected);
      if (sel) out.push(sel);
    }
    return { shown: out, hidden: inView.length - out.length };
  }, [buildings, view, mode, selected]);

  // Auction items in view (both kinds, per layer toggle).
  const auctionsInView = useMemo(() => {
    if (!view || view.level > AUCTION_MAX_LEVEL) return [];
    const { swLat, swLng, neLat, neLng } = view.bounds;
    const all = [
      ...(auctionLayers.villa ? (villaAuctions.data?.items ?? []) : []),
      ...(auctionLayers.rebuild ? (rebuildAuctions.data?.items ?? []) : []),
    ];
    const seen = new Set<string>();
    return all
      .filter((a) => {
        const key = `${a.kind}:${a.id}`;
        if (seen.has(key) || a.lat == null || a.lng == null) return false;
        seen.add(key);
        return a.lat >= swLat && a.lat <= neLat && a.lng! >= swLng && a.lng! <= neLng;
      })
      .slice(0, MAX_AUCTIONS);
  }, [view, auctionLayers, villaAuctions.data, rebuildAuctions.data]);
  const auctionCount = (villaAuctions.data?.items.length ?? 0) + (rebuildAuctions.data?.items.length ?? 0);

  // Kakao also fires the map's own click right after a polygon's, which would close the panel again.
  const zoneClickAt = useRef(0);
  const selectZone = useCallback((z: RedevZone) => {
    zoneClickAt.current = Date.now();
    setSelected(null);
    setSelectedRegion(null);
    setSelectedAuction(null);
    setSelectedZone(z);
  }, []);
  useRedevLayer({ mapRef, view, zones: redev.data?.zones, layers: redevLayers, selectedId: selectedZone?.id ?? null, onSelect: selectZone });

  const initMap = useCallback(() => {
    window.kakao.maps.load(() => {
      if (!containerRef.current || mapRef.current) return;
      const map = new window.kakao.maps.Map(containerRef.current, {
        center: new window.kakao.maps.LatLng(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng),
        level: DEFAULT_LEVEL,
      });
      mapRef.current = map;

      let timer: ReturnType<typeof setTimeout> | undefined;
      const update = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const b = map.getBounds();
          const sw = b.getSouthWest();
          const ne = b.getNorthEast();
          const proj = map.getProjection();
          setView({
            level: map.getLevel(),
            bounds: { swLat: sw.getLat(), swLng: sw.getLng(), neLat: ne.getLat(), neLng: ne.getLng() },
            toPoint: (lat, lng) => {
              const pt = proj.containerPointFromCoords(new window.kakao.maps.LatLng(lat, lng));
              return { x: pt.x, y: pt.y };
            },
          });
        }, 300);
      };
      window.kakao.maps.event.addListener(map, "idle", update);
      window.kakao.maps.event.addListener(map, "click", () => {
        if (Date.now() - zoneClickAt.current < 100) return;
        setSelected(null);
        setSelectedRegion(null);
        setSelectedAuction(null);
        setSelectedZone(null);
      });
      update();
    });
  }, []);

  // Sync overlays with the shown buildings, price mode and selection.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const overlays = overlaysRef.current;
    const keep = new Set(shown.map((b) => b.id));
    for (const [id, o] of overlays) {
      if (!keep.has(id)) {
        o.overlay.setMap(null);
        overlays.delete(id);
      }
    }
    for (const b of shown) {
      let o = overlays.get(b.id);
      if (!o) {
        const el = document.createElement("button");
        el.type = "button";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelectedRegion(null);
          setSelectedAuction(null);
          setSelectedZone(null);
          setSelected(b.id);
        });
        const overlay = new window.kakao.maps.CustomOverlay({
          position: new window.kakao.maps.LatLng(b.lat, b.lng),
          content: el,
          yAnchor: 1,
          clickable: true,
        });
        overlay.setMap(map);
        o = { overlay, el };
        overlays.set(b.id, o);
      }
      renderMarker(o.el, b, mode, b.id === selected);
      o.overlay.setZIndex(b.id === selected ? 10 : 1);
    }
  }, [shown, mode, selected]);

  // Sync region bubbles.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const overlays = bubblesRef.current;
    const keep = new Set(bubbles.map((b) => b.region.code));
    for (const [code, o] of overlays) {
      if (!keep.has(code)) {
        o.overlay.setMap(null);
        overlays.delete(code);
      }
    }
    for (const { region, tier } of bubbles) {
      let o = overlays.get(region.code);
      if (!o) {
        const el = document.createElement("button");
        el.type = "button";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelected(null);
          setSelectedAuction(null);
          setSelectedZone(null);
          setSelectedRegion(region);
        });
        const overlay = new window.kakao.maps.CustomOverlay({
          position: new window.kakao.maps.LatLng(region.lat, region.lng),
          content: el,
          yAnchor: 0.5,
          clickable: true,
        });
        overlay.setMap(map);
        o = { overlay, el };
        overlays.set(region.code, o);
      }
      renderBubble(o.el, region, tier, region.code === selectedRegion?.code);
      o.overlay.setZIndex(region.code === selectedRegion?.code ? 10 : 1);
    }
  }, [bubbles, selectedRegion]);

  // Sync auction markers (drawn above trade markers and bubbles).
  const labeledAuctions = view !== null && view.level <= MARKER_MAX_LEVEL;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const overlays = auctionsRef.current;
    // The anchor differs between pins and dots, so the style is part of the key (recreated on switch).
    const keyOf = (a: AuctionItem) => `${a.kind}:${a.id}:${labeledAuctions ? "pin" : "dot"}`;
    const keep = new Set(auctionsInView.map(keyOf));
    for (const [k, o] of overlays) {
      if (!keep.has(k)) {
        o.overlay.setMap(null);
        overlays.delete(k);
      }
    }
    for (const a of auctionsInView) {
      const k = keyOf(a);
      let o = overlays.get(k);
      if (!o) {
        const el = document.createElement("button");
        el.type = "button";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelected(null);
          setSelectedRegion(null);
          setSelectedZone(null);
          setSelectedAuction(a);
        });
        const overlay = new window.kakao.maps.CustomOverlay({
          position: new window.kakao.maps.LatLng(a.lat!, a.lng!),
          content: el,
          yAnchor: labeledAuctions ? 1 : 0.5,
          clickable: true,
        });
        overlay.setMap(map);
        o = { overlay, el };
        overlays.set(k, o);
      }
      const sel = selectedAuction != null && keyOf(selectedAuction) === k;
      renderAuction(o.el, a, labeledAuctions, sel);
      o.overlay.setZIndex(sel ? 30 : 20);
    }
  }, [auctionsInView, labeledAuctions, selectedAuction]);

  // An item picked in the 경매검색 list: center on it, make sure its layer is on, open its panel.
  const mapReady = view !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (!focusAuction || !map || !mapReady || focusAuction.lat == null || focusAuction.lng == null) return;
    map.relayout();
    map.setLevel(3);
    map.setCenter(new window.kakao.maps.LatLng(focusAuction.lat, focusAuction.lng));
    setAuctionLayers((l) => ({ ...l, [focusAuction.kind]: true }));
    setSelected(null);
    setSelectedRegion(null);
    setSelectedZone(null);
    setSelectedAuction(focusAuction);
    onFocusHandled?.();
  }, [focusAuction, mapReady, onFocusHandled]);

  const zoomIntoRegion = useCallback((region: RegionBubble) => {
    const map = mapRef.current;
    if (!map) return;
    setSelectedRegion(null);
    map.setCenter(new window.kakao.maps.LatLng(region.lat, region.lng));
    map.setLevel(ZOOM_INTO[region.level], { animate: { duration: 300 } });
  }, []);

  const hint = !view
    ? null
    : regionLevel
      ? regionsQuery.isError
        ? "지역 데이터를 불러오지 못했습니다"
        : regionsQuery.isSuccess && bubbles.length === 0
          ? "이 지역은 아직 실거래가 데이터가 없습니다"
          : hiddenBubbles > 0
            ? `겹치는 지역 ${hiddenBubbles}곳은 확대하면 보입니다`
            : null
      : tiles.length === 0
      ? "지도를 더 확대하면 건물별 실거래가가 보입니다"
      : failed
          ? "일부 지역의 데이터를 불러오지 못했습니다"
          : !loading && shown.length === 0
            ? "이 지역은 아직 실거래가 데이터가 없습니다"
            : hidden > 0
              ? `겹치는 건물 ${hidden.toLocaleString("ko-KR")}개는 확대하면 보입니다`
              : null;

  return (
    <>
      {KAKAO_KEY && (
        <Script
          src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}&autoload=false&libraries=services,clusterer`}
          strategy="afterInteractive"
          onReady={initMap}
          onError={() =>
            setSdkError(
              "카카오맵 SDK를 불러오지 못했습니다. JavaScript 키, JavaScript SDK 도메인 등록, 카카오맵 사용 설정(ON)을 확인하세요.",
            )
          }
        />
      )}
      <div ref={containerRef} className="h-full w-full" />

      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-white/95 py-1.5 pl-4 pr-1.5 shadow-md">
          <span className="text-xs font-medium text-zinc-500">실거래가</span>
          <PriceToggle mode={mode} onChange={setMode} disabled={!showMarkers} />
        </div>
        {auctionCount > 0 && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/95 py-1 pl-3 pr-1 text-xs shadow-md">
            <span className="mr-1 font-medium text-zinc-500">경매</span>
            {AUCTION_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={auctionLayers[k]}
                onClick={() => setAuctionLayers((l) => ({ ...l, [k]: !l[k] }))}
                className={`flex items-center gap-1 rounded-full px-2 py-1 font-medium ${
                  auctionLayers[k] ? "bg-zinc-900 text-white" : "text-zinc-400 hover:bg-zinc-100"
                }`}
              >
                <i className={`h-2.5 w-2.5 rounded-full ${AUCTION_COLOR[k].split(" ")[1]}`} />
                {k === "villa" ? "빌라" : "신축부지"}
              </button>
            ))}
          </div>
        )}
        {(redev.data?.zones.length ?? 0) > 0 && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/95 py-1 pl-3 pr-1 text-xs shadow-md">
            <span className="mr-1 font-medium text-zinc-500">정비구역</span>
            {REDEV_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={redevLayers[c]}
                onClick={() => setRedevLayers((l) => ({ ...l, [c]: !l[c] }))}
                className={`rounded-full px-2 py-1 font-medium ${redevLayers[c] ? "bg-zinc-900 text-white" : "text-zinc-400 hover:bg-zinc-100"}`}
              >
                {REDEV_CATEGORY_LABEL[c]}
              </button>
            ))}
            {view && view.level <= REDEV_MAX_LEVEL && REDEV_CATEGORIES.some((c) => redevLayers[c]) && (
              <span className="hidden items-center gap-2 px-2 text-zinc-600 md:flex">
                {REDEV_PHASES.map((p) => (
                  <span key={p.label} className="flex items-center gap-1">
                    <i className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
                    {p.label}
                  </span>
                ))}
              </span>
            )}
          </div>
        )}
        {regionLevel && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs text-zinc-600 shadow">
            <span className="font-medium text-zinc-800" title="색은 화면에 보이는 지역들의 거래량 가중 평균 대비 ±10% 기준">
              {REGION_LABEL[regionLevel]}별 최근 1년 평균 평당가
            </span>
            <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-sky-500" />낮음</span>
            <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-emerald-600" />보통</span>
            <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-rose-500" />높음</span>
          </div>
        )}
        {((loading && showMarkers) || (regionLevel && regionsQuery.isPending)) && (
          <span className="rounded-full bg-white/95 px-3 py-1.5 text-xs text-zinc-500 shadow">불러오는 중…</span>
        )}
      </div>

      {hint && !selected && !selectedRegion && !selectedAuction && !selectedZone && (
        <p className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 rounded-full bg-zinc-900/85 px-4 py-2 text-sm text-white shadow-lg">
          {hint}
        </p>
      )}

      {sdkError && (
        <div className="absolute inset-x-4 top-16 z-20 rounded-md bg-red-50 p-3 text-sm text-red-700 shadow">{sdkError}</div>
      )}

      {selectedZone && redev.data && (
        <RedevPanel key={selectedZone.id} zone={selectedZone} stats={redev.data.stats} collectedAt={redev.data.collectedAt} onClose={() => setSelectedZone(null)} />
      )}
      {selectedAuction && <AuctionPanel key={selectedAuction.id} item={selectedAuction} onClose={() => setSelectedAuction(null)} onDevelop={onDevelop} />}
      {selected && <BuildingPanel id={selected} onClose={() => setSelected(null)} />}
      {selectedRegion && (
        <RegionPanel
          key={selectedRegion.code}
          code={selectedRegion.code}
          onClose={() => setSelectedRegion(null)}
          onZoomIn={() => zoomIntoRegion(selectedRegion)}
        />
      )}
    </>
  );
}
