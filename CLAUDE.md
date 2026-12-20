# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A Korean web service that shows villa (연립·다세대) actual transaction prices (실거래가) on a map. Individual trades show 평당가 or 전체가격 (user toggle); zoomed out, prices are aggregated as average 평당가 by 동 → 구 → 시, and clicking a region opens trade-volume and price trend charts. Requirements live in `PRD.md`; step-by-step account, database and API setup lives in `SETUP.md`. Read both before larger changes, and keep `SETUP.md` in sync when setup steps or environment variables change.

`AGENTS.md` (ChatGPT/Codex) and `GEMINI.md` (Gemini) only point other AI tools to this file. Keep all rules here, not in those files.

## Status

M0 (environment setup) and M1 (data ingestion) are done: 서울 마포구 (11440), 2021-12 ~ 2026-11, is loaded into Firestore (7,193 trades, 2,324 buildings, 26 regions). The map does not show data yet (M2), and the cron route is still a stub.

## Stack

- Next.js 16 (App Router, `src/` dir, `cacheComponents` on) + TypeScript + Tailwind CSS 4. This Next.js version differs from older docs: read the guide in `node_modules/next/dist/docs/` before writing Next.js code. `next.config.ts` sets `agentRules: false` and `experimental.agentUpgrade: false` so Next.js does not write its own blocks into `AGENTS.md`; keep it that way.
- Map: Kakao Maps JavaScript SDK, loaded in `src/components/KakaoMap.tsx` with `autoload=false`. Types come from `kakao.maps.d.ts` (referenced in `src/types/kakao.d.ts`).
- Geocoding/search: Kakao Local REST API, server only (`src/lib/kakao.ts`).
- Data source: 공공데이터포털 국토교통부 연립다세대 매매 실거래가 (dataset 15126467), XML, queried by 5-digit 시군구 code + `YYYYMM`. Client: `src/lib/datagokr.ts`. Default endpoint `RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2`, overridable with `DATA_GO_KR_RH_TRADE_URL`. The key must be the *Decoding* key (the client URL-encodes it). Exclude cancelled (해제) trades.
- Firebase Firestore through the Admin SDK only (`src/lib/firebase/admin.ts`, `server-only`); the browser never touches Firestore, and `firestore.rules` denies everything. `src/lib/firebase/client.ts` is for login later (P2). Rules and indexes are versioned in `firestore.rules` / `firestore.indexes.json`; deploy with `npm run firestore:deploy` (Firebase CLI is a devDependency; `.firebaserc` points at Firebase project `villapricemap`, Firestore in `asia-northeast3`, Spark plan).
- Charts: Recharts. Client data fetching: TanStack Query. Geo queries: geofire-common. Scripts: `tsx`.
- Daily ingestion: Vercel Cron (`vercel.json`, 19:00 UTC = 04:00 KST) hitting `/api/cron/sync`, which checks `Authorization: Bearer $CRON_SECRET`. Hobby plan allows once a day; handlers must be idempotent.

## Data pipeline (`src/lib/ingest/`)

- Run locally: `npm run ingest -- --sgg 11440 [--from YYYYMM --to YYYYMM | --months 60]` (`scripts/ingest.mts`; runs with `--conditions=react-server` so `server-only` imports work outside Next.js). The cron route should call the same `ingestSigungu`.
- `normalize.ts`: raw item → `Trade`. Prices in 만원, 평당가 on 전용면적 (`src/lib/pricing.ts`). Cancelled trades (`cdealType` set) are stored with `cancelled: true` and excluded from stats and building summaries.
- IDs: `txId` = hash of the trade's fields; identical rows in one month (several units sold the same day at the same price) get `-1`, `-2` suffixes. `buildingId` = hash of 시군구 + 법정동 + 지번.
- Regions come from Kakao geocoding, not a 법정동코드 file: Kakao returns the 10-digit `b_code` and names. Codes: 시도 `XX00000000`, 시군구 `XXXXX00000`, 법정동 = `b_code`. Geocoding only accepts a match whose `b_code` starts with the 시군구 code.
- Stats (`region_stats/{code}_{ym}`): 시군구/동 computed from the full month fetch; 시도 summed from its 시군구 docs (no median). Averages drop ±3σ outliers when n ≥ 10; `trimmedSum`/`trimmedCount` are kept so larger regions and periods can be aggregated.
- Quotas: Firestore Spark = 50k reads / 20k writes per day. `writeChanged` reads each target doc and writes only real changes, and building summaries are recomputed only for buildings whose trades changed. A full 60-month first load of one 구 costs ~10k writes, so load one or two 구 per day. Kakao Local has a per-second limit; geocoding runs 3 at a time with backoff.

## Secrets

All keys come from environment variables. Real values go in `.env.local` (git-ignored) and in the Vercel project settings, never in the repo. The GitHub repo is **public**, so never commit keys or service-account JSON. `.env.example` lists the variable names only; keep it (and the table in `SETUP.md`) in sync when adding a variable. Only `NEXT_PUBLIC_*` variables may be used in client code; the data.go.kr key, Kakao REST key, Firebase Admin credentials and `CRON_SECRET` stay server-side. Read server variables through `requireEnv` in `src/lib/env.ts`.

## Deployment

Vercel is to be connected to the GitHub repo `https://github.com/sirasonea/villapricemap` and deploy automatically: a push to `main` is a production deploy, any other branch or PR gets a preview URL. When the owner asks to "deploy" (배포) or "push" (푸시), the job is only: commit and `git push origin main`. Never deploy with the Vercel CLI or anywhere else.

## Running

`npm run dev` (http://localhost:3001; port 3000 is used by `02_real`), `npm run build`, `npm run lint`, `npm run typecheck`. `GET /api/health` (dev only, 404 in production) checks Firestore, data.go.kr, Kakao Local and required env vars. Preview configs: `.claude/launch.json` entry `myreal` here, `03_myreal` at the workspace level.
