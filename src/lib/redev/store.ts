import "server-only";
import { cacheLife } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import type { RedevData, RedevStats, RedevZone } from "./types";

/** Zones live in `redev_index/meta` (chunks, collectedAt, stats) + `redev_index/zones-{n}`. */
export const REDEV_CHUNK = 400;

export async function getRedevZones(): Promise<RedevData> {
  "use cache";
  cacheLife("hours");
  const col = adminDb().collection("redev_index");
  const meta = (await col.doc("meta").get()).data();
  if (!meta) return { collectedAt: null, stats: { zone: [], small: [] }, zones: [] };
  const chunks = await Promise.all(
    Array.from({ length: meta.chunks as number }, (_, i) => col.doc(`zones-${i}`).get()),
  );
  return {
    collectedAt: (meta.collectedAt as string) ?? null,
    stats: meta.stats as RedevStats,
    zones: chunks.flatMap((d) => (d.data()?.zones as RedevZone[]) ?? []),
  };
}
