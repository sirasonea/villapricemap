"use client";

import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import Script from "next/script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BuildingPanel from "@/components/BuildingPanel";
import PriceToggle from "@/components/PriceToggle";
import { usePriceMode, type PriceMode } from "@/hooks/usePriceMode";
import type { BuildingMarker } from "@/lib/data/types";
import { formatPpp, formatPrice } from "@/lib/format";
import { tilesForBounds, type Bounds } from "@/lib/geo";

const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;
// 데이터가 적재된 서울 마포구(망원·합정) 근처에서 시작
const DEFAULT_CENTER = { lat: 37.5555, lng: 126.9105 };
const DEFAULT_LEVEL = 3;
/** 카카오맵 레벨 1~4: 개별 건물 마커 (PRD 3.2). 5 이상은 동/구/시 집계(M3). */
const MARKER_MAX_LEVEL = 4;
const MAX_MARKERS = 300;
const MARKER_H = 24; // px, marker height incl. gap
const MARKER_GAP = 4;

interface View {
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

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const overlaysRef = useRef(new Map<string, { overlay: kakao.maps.CustomOverlay; el: HTMLButtonElement }>());
  const [sdkError, setSdkError] = useState<string | null>(
    KAKAO_KEY ? null : "NEXT_PUBLIC_KAKAO_MAP_KEY 가 설정되지 않았습니다. SETUP.md 를 참고하세요.",
  );
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = usePriceMode();

  const showMarkers = view !== null && view.level <= MARKER_MAX_LEVEL;
  const tiles = useMemo(() => (view && showMarkers ? tilesForBounds(view.bounds) : []), [view, showMarkers]);

  const { buildings, loading, failed } = useQueries({
    queries: tiles.map((tile) => ({
      queryKey: ["tile", tile],
      queryFn: async (): Promise<TileResponse> => {
        const res = await fetch(`/api/tiles/${tile}`);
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
      window.kakao.maps.event.addListener(map, "click", () => setSelected(null));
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

  const hint = !view
    ? null
    : !showMarkers || tiles.length === 0
      ? "지도를 더 확대하면 건물별 실거래가가 보입니다"
      : failed
          ? "일부 지역의 데이터를 불러오지 못했습니다"
          : !loading && shown.length === 0
            ? "이 지역에는 아직 표시할 거래가 없습니다"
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
          <h1 className="text-sm font-bold text-zinc-900">빌라 실거래가</h1>
          <PriceToggle mode={mode} onChange={setMode} disabled={!showMarkers} />
        </div>
        {loading && showMarkers && (
          <span className="rounded-full bg-white/95 px-3 py-1.5 text-xs text-zinc-500 shadow">불러오는 중…</span>
        )}
      </div>

      {hint && !selected && (
        <p className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 rounded-full bg-zinc-900/85 px-4 py-2 text-sm text-white shadow-lg">
          {hint}
        </p>
      )}

      {sdkError && (
        <div className="absolute inset-x-4 top-16 z-20 rounded-md bg-red-50 p-3 text-sm text-red-700 shadow">{sdkError}</div>
      )}

      {selected && <BuildingPanel id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
