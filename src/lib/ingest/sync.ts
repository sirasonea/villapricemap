import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { SYNC_TARGET_NAMES, SYNC_TARGETS } from "@/lib/regions";
import { lastMonth, monthRange, ymShift } from "./months";
import { ingestSigungu } from "./pipeline";
import { rebuildRegionIndex } from "./summaries";

/*
 * Daily sync (M5), run by Vercel Cron several times each early morning (vercel.json) and locally
 * with `npm run sync`. Each run, within a time budget:
 *   1. Refresh: every loaded 시군구 not yet refreshed today (KST) re-fetches the last
 *      REFRESH_MONTHS full months plus the current month (new, corrected and cancelled trades).
 *   2. Backfill: the next 시군구 in SYNC_TARGETS that is not fully loaded gets the next chunk of
 *      BACKFILL_CHUNK months, newest first, until it reaches TARGET_MONTHS. Backfill is capped
 *      per day (Firestore free tier: 50k reads / 20k writes per day; beyond it Blaze bills).
 * State lives in sync_state/{sggCd}; sync_state/_meta holds a lock and the daily backfill count.
 * Every step is an idempotent ingestSigungu call, so a run cut off by the time limit is safe.
 */

const REFRESH_MONTHS = 3;
const TARGET_MONTHS = 60;
const BACKFILL_CHUNK = 12;
/**
 * 시군구-months of backfill per day. One 구 × 60 months ≈ 10k writes / 20k reads.
 * Default 180 (three 구 a day) since the project moved to the Blaze plan; was 60 on Spark.
 */
const backfillPerDay = () => Number(process.env.SYNC_BACKFILL_MONTHS_PER_DAY ?? 180);
const LOCK_MS = 6 * 60 * 1000;

export interface SyncState {
  sggCd: string;
  name: string;
  /** Oldest month loaded so far (backfill goes backwards from the newest). null = nothing yet. */
  loadedFrom: string | null;
  /** Newest month the backfill started from. */
  loadedTo: string | null;
  complete: boolean;
  /** KST date (YYYY-MM-DD) of the last refresh. */
  refreshedOn: string | null;
  lastRun: { at: string; kind: "refresh" | "backfill"; months: string; trades: number; seconds: number } | null;
}

export interface SyncStep {
  sggCd: string;
  name: string;
  kind: "refresh" | "backfill";
  months: string;
  trades?: number;
  seconds: number;
  error?: string;
}

export interface SyncReport {
  ok: boolean;
  skipped?: string;
  steps: SyncStep[];
  remaining: { refresh: number; backfill: number };
}

const kstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const currentMonth = (d = new Date()) => kstDate(d).slice(0, 7).replace("-", "");

const emptyState = (sggCd: string): SyncState => ({
  sggCd,
  name: SYNC_TARGET_NAMES[sggCd] ?? sggCd,
  loadedFrom: null,
  loadedTo: null,
  complete: false,
  refreshedOn: null,
  lastRun: null,
});

export async function readSyncStates(): Promise<SyncState[]> {
  const db = adminDb();
  const codes = SYNC_TARGETS.map(([c]) => c);
  const snaps = await db.getAll(...codes.map((c) => db.collection("sync_state").doc(c)));
  return snaps.map((s, i) => (s.exists ? ({ ...emptyState(codes[i]), ...s.data() } as SyncState) : emptyState(codes[i])));
}

/** Record a 시군구 that was loaded by hand (npm run ingest) so the sync does not load it again. */
export async function markLoaded(sggCd: string, from: string, to: string) {
  const months = monthRange(from, to).length;
  await adminDb()
    .collection("sync_state")
    .doc(sggCd)
    .set({ ...emptyState(sggCd), loadedFrom: from, loadedTo: to, complete: months >= TARGET_MONTHS }, { merge: true });
}

async function acquireLock(): Promise<boolean> {
  const db = adminDb();
  const ref = db.collection("sync_state").doc("_meta");
  return db.runTransaction(async (tx) => {
    const until = (await tx.get(ref)).data()?.lockUntil ?? 0;
    if (until > Date.now()) return false;
    tx.set(ref, { lockUntil: Date.now() + LOCK_MS }, { merge: true });
    return true;
  });
}

async function releaseLock() {
  await adminDb().collection("sync_state").doc("_meta").set({ lockUntil: 0 }, { merge: true });
}

/** Run sync steps until `budgetMs` has passed (a step already started is allowed to finish). */
export async function runSync({
  budgetMs = 200_000,
  log = () => {},
  only,
}: {
  budgetMs?: number;
  log?: (msg: string) => void;
  /** Limit to one 시군구 (local testing). */
  only?: string;
} = {}): Promise<SyncReport> {
  const started = Date.now();
  const db = adminDb();
  const metaRef = db.collection("sync_state").doc("_meta");
  if (!(await acquireLock())) return { ok: true, skipped: "다른 동기화가 실행 중", steps: [], remaining: { refresh: 0, backfill: 0 } };

  const steps: SyncStep[] = [];
  const today = kstDate();
  const full = lastMonth();
  const refreshMonths = [...monthRange(ymShift(full, -(REFRESH_MONTHS - 1)), full), currentMonth()];
  const oldestTarget = ymShift(full, -(TARGET_MONTHS - 1));

  try {
    let states = await readSyncStates();
    if (only) states = states.filter((s) => s.sggCd === only);
    const meta = (await metaRef.get()).data() ?? {};
    let backfilledToday: number = meta.backfillDate === today ? (meta.backfillMonths ?? 0) : 0;

    const save = (s: SyncState) => db.collection("sync_state").doc(s.sggCd).set(s);
    const timeLeft = () => Date.now() - started < budgetMs;

    const run = async (s: SyncState, kind: "refresh" | "backfill", months: string[]) => {
      const label = `${months[0]}~${months.at(-1)}`;
      const t0 = Date.now();
      log(`${s.name}(${s.sggCd}) ${kind === "refresh" ? "갱신" : "적재"} ${label}`);
      try {
        const r = await ingestSigungu({ sggCd: s.sggCd, months, log: (m) => log(`  ${m}`) });
        const seconds = Math.round((Date.now() - t0) / 1000);
        steps.push({ sggCd: s.sggCd, name: s.name, kind, months: label, trades: r.trades, seconds });
        s.lastRun = { at: new Date().toISOString(), kind, months: label, trades: r.trades, seconds };
        return true;
      } catch (e) {
        const error = (e as Error).message.slice(0, 300);
        log(`  실패: ${error}`);
        steps.push({ sggCd: s.sggCd, name: s.name, kind, months: label, seconds: Math.round((Date.now() - t0) / 1000), error });
        return false;
      }
    };

    // 1. Refresh loaded 시군구, least recently refreshed first.
    const toRefresh = states
      .filter((s) => s.loadedFrom && s.refreshedOn !== today)
      .sort((a, b) => (a.refreshedOn ?? "").localeCompare(b.refreshedOn ?? ""));
    for (const s of toRefresh) {
      if (!timeLeft()) break;
      if (await run(s, "refresh", refreshMonths)) {
        s.refreshedOn = today;
        await save(s);
      } else break; // quota or API trouble: stop and retry on the next run
    }

    // 2. Backfill, in SYNC_TARGETS order, within the daily cap.
    for (const s of states) {
      if (s.complete) continue;
      while (timeLeft() && !s.complete && backfilledToday < backfillPerDay()) {
        const first = !s.loadedFrom;
        const to = first ? full : ymShift(s.loadedFrom!, -1);
        const chunkFrom = ymShift(to, -(BACKFILL_CHUNK - 1));
        const from = chunkFrom < oldestTarget ? oldestTarget : chunkFrom;
        // The first chunk also takes the current month, so it counts as today's refresh.
        const months = [...monthRange(from, to), ...(first ? [currentMonth()] : [])];
        if (!(await run(s, "backfill", months))) break;
        s.loadedFrom = from;
        s.loadedTo ??= to;
        s.complete = from <= oldestTarget;
        if (first) s.refreshedOn = today;
        await save(s);
        backfilledToday += months.length - (first ? 1 : 0);
        await metaRef.set({ backfillDate: today, backfillMonths: backfilledToday }, { merge: true });
      }
      if (!s.complete) break; // finish one 시군구 before starting the next
    }

    // Region bubbles index (one doc per level) once per run, if anything was loaded.
    if (steps.some((s) => !s.error)) {
      const n = await rebuildRegionIndex();
      log(`지역 인덱스 변경 저장 ${n}건`);
    }

    const fresh = await readSyncStates();
    return {
      ok: steps.every((s) => !s.error),
      steps,
      remaining: {
        refresh: fresh.filter((s) => s.loadedFrom && s.refreshedOn !== today).length,
        backfill: fresh.filter((s) => !s.complete).length,
      },
    };
  } finally {
    await releaseLock();
  }
}
