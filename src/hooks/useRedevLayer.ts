"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import type { View } from "@/components/MapView";
import { REDEV_STAGE_LABEL, decodeRing, redevColor, type RedevCategory, type RedevZone } from "@/lib/redev/types";

/** Zones show up to this level (구 bubbles); name labels only when zoomed in further. */
export const REDEV_MAX_LEVEL = 8;
const LABEL_MAX_LEVEL = 6;
const LABEL_H = 22;

interface Drawn {
  zone: RedevZone;
  polygon: kakao.maps.Polygon | null;
  bounds: { s: number; n: number; w: number; e: number };
  shown: boolean;
}

/**
 * Draws redevelopment zones: a filled boundary where one is known, otherwise a diamond at the
 * representative address. Polygons sit under every marker and bubble.
 */
export function useRedevLayer({
  mapRef,
  view,
  zones,
  layers,
  selectedId,
  onSelect,
}: {
  mapRef: RefObject<kakao.maps.Map | null>;
  view: View | null;
  zones: RedevZone[] | undefined;
  layers: Record<RedevCategory, boolean>;
  selectedId: string | null;
  onSelect: (z: RedevZone) => void;
}) {
  const drawn = useRef(new Map<string, Drawn>());
  const labels = useRef(new Map<string, { overlay: kakao.maps.CustomOverlay; el: HTMLButtonElement }>());

  // Decoded once per data load; polygons are created when first seen.
  const shapes = useMemo(
    () =>
      (zones ?? []).map((zone) => {
        const rings = (zone.rings ?? []).map(decodeRing);
        const pts = rings.length ? rings.flat() : [[zone.lat, zone.lng]];
        const lats = pts.map((p) => p[0]);
        const lngs = pts.map((p) => p[1]);
        return { zone, rings, bounds: { s: Math.min(...lats), n: Math.max(...lats), w: Math.min(...lngs), e: Math.max(...lngs) } };
      }),
    [zones],
  );

  const inView = useMemo(() => {
    if (!view || view.level > REDEV_MAX_LEVEL) return [];
    const { swLat, swLng, neLat, neLng } = view.bounds;
    return shapes.filter(
      ({ zone, bounds: b }) => layers[zone.category] && b.n >= swLat && b.s <= neLat && b.e >= swLng && b.w <= neLng,
    );
  }, [shapes, view, layers]);

  // Boundaries.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const keep = new Set(inView.map((s) => s.zone.id));
    for (const [id, d] of drawn.current) {
      if (d.shown && !keep.has(id)) {
        d.polygon?.setMap(null);
        d.shown = false;
      }
    }
    for (const { zone, rings, bounds } of inView) {
      if (!rings.length) continue;
      let d = drawn.current.get(zone.id);
      if (!d) {
        const polygon = new window.kakao.maps.Polygon({
          path: rings.map((r) => r.map(([lat, lng]) => new window.kakao.maps.LatLng(lat, lng))),
          strokeColor: redevColor(zone.stage),
          fillColor: redevColor(zone.stage),
        });
        window.kakao.maps.event.addListener(polygon, "click", () => onSelect(zone));
        d = { zone, polygon, bounds, shown: false };
        drawn.current.set(zone.id, d);
      }
      const sel = zone.id === selectedId;
      d.polygon!.setOptions({ strokeWeight: sel ? 4 : 2, strokeOpacity: 0.9, fillOpacity: sel ? 0.4 : 0.2 });
      if (!d.shown) {
        d.polygon!.setMap(map);
        d.shown = true;
      }
    }
  }, [mapRef, inView, selectedId, onSelect]);

  // Name labels (also the only mark for a zone without a boundary), largest zones first.
  const named = view !== null && view.level <= LABEL_MAX_LEVEL;
  const marks = useMemo(() => {
    if (!view) return [];
    const placed: { x: number; y: number; w: number }[] = [];
    return [...inView]
      .sort((a, b) => Number(b.zone.id === selectedId) - Number(a.zone.id === selectedId) || (b.zone.area ?? 0) - (a.zone.area ?? 0))
      .flatMap(({ zone, rings }) => {
        const text = `${zone.name} · ${REDEV_STAGE_LABEL[zone.stage].split(" ")[0]}`;
        const p = view.toPoint(zone.lat, zone.lng);
        const w = text.length * 10 + 16;
        const free = named && !placed.some((q) => Math.abs(q.x - p.x) < (q.w + w) / 2 && Math.abs(q.y - p.y) < LABEL_H);
        if (free) placed.push({ ...p, w });
        if (!free && rings.length) return [];
        return [{ zone, text: free ? text : null, dot: !rings.length }];
      });
  }, [view, inView, named, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const keep = new Set(marks.map((m) => m.zone.id));
    for (const [id, o] of labels.current) {
      if (!keep.has(id)) {
        o.overlay.setMap(null);
        labels.current.delete(id);
      }
    }
    for (const { zone, text, dot } of marks) {
      let o = labels.current.get(zone.id);
      if (!o) {
        const el = document.createElement("button");
        el.type = "button";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelect(zone);
        });
        const overlay = new window.kakao.maps.CustomOverlay({
          position: new window.kakao.maps.LatLng(zone.lat, zone.lng),
          content: el,
          yAnchor: 0.5,
          clickable: true,
        });
        overlay.setMap(map);
        o = { overlay, el };
        labels.current.set(zone.id, o);
      }
      const sel = zone.id === selectedId;
      const color = redevColor(zone.stage);
      o.el.replaceChildren();
      if (dot) {
        const i = document.createElement("i");
        i.className = `block h-3 w-3 shrink-0 rotate-45 border-2 border-white shadow ${sel && !text ? "scale-150" : ""}`;
        i.style.background = color;
        o.el.append(i);
      }
      if (text) o.el.append(text);
      o.el.className = text
        ? `flex items-center gap-1.5 whitespace-nowrap rounded border bg-white/90 px-1.5 text-[11px] font-semibold leading-[18px] shadow-sm ${sel ? "ring-2 ring-zinc-900" : ""}`
        : "block p-1";
      o.el.style.color = color;
      o.el.style.borderColor = text ? color : "transparent";
      o.el.setAttribute("aria-label", `정비구역 ${zone.name} ${REDEV_STAGE_LABEL[zone.stage]}`);
      o.overlay.setZIndex(sel ? 9 : 0);
    }
  }, [mapRef, marks, selectedId, onSelect]);
}
