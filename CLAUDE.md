# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A Korean web service that shows villa (연립·다세대) actual transaction prices (실거래가) on a map. Individual trades show 평당가 or 전체가격 (user toggle); zoomed out, prices are aggregated as average 평당가 by 동 → 구 → 시, and clicking a region opens trade-volume and price trend charts. Requirements live in `PRD.md`; step-by-step account, database and API setup lives in `SETUP.md`. Read both before larger changes, and keep `SETUP.md` in sync when setup steps or environment variables change.

`AGENTS.md` (ChatGPT/Codex) and `GEMINI.md` (Gemini) only point other AI tools to this file. Keep all rules here, not in those files.

## Status

M0 (environment setup), M1 (data ingestion), M2 (building markers), M3 (region bubbles) and M4 (trend panel) are done, which completes the MVP: 서울 마포구 (11440), 2021-12 ~ 2026-11, is loaded into Firestore (7,193 trades, 2,324 buildings, 26 regions), the map shows building markers with the 평당가/전체가격 toggle and a detail panel, 동/구/시 bubbles when zoomed out, and a trend panel when a bubble is clicked. M5 (daily sync, 서울 25개 구) is running: as of 2026-12-27, 7 구 are loaded (마포·서대문·은평·양천·강서·영등포·동작), three more per day after that. Vercel is connected and production is https://villazip.net (also https://villapricemap.vercel.app). The 경매검색 tab (옥션원 auction items, also drawn on the map) was added on 2026-12-27. Members-only login (구글, 카카오 and, since 2026-12-31, 네이버; until 네이버 검수 passes, only the app's owner and registered testers can log in with 네이버), the 3-day trial with owner approval, `/admin` and `/privacy` were added on 2026-12-29. The 투자비교 tab, the 정비구역 (재개발·재건축) map layer and the 개발가설계 tab were added on 2026-12-31. Filters and search (PRD 3.5/3.6) come after.

## Stack

- Next.js 16 (App Router, `src/` dir, `cacheComponents` on) + TypeScript + Tailwind CSS 4. This Next.js version differs from older docs: read the guide in `node_modules/next/dist/docs/` before writing Next.js code. `next.config.ts` sets `agentRules: false` and `experimental.agentUpgrade: false` so Next.js does not write its own blocks into `AGENTS.md`; keep it that way.
- Map: Kakao Maps JavaScript SDK, loaded in `src/components/KakaoMap.tsx` with `autoload=false`. Types come from `kakao.maps.d.ts` (referenced in `src/types/kakao.d.ts`).
- Geocoding/search: Kakao Local REST API, server only (`src/lib/kakao.ts`).
- Data source: 공공데이터포털 국토교통부 연립다세대 매매 실거래가 (dataset 15126467), XML, queried by 5-digit 시군구 code + `YYYYMM`. Client: `src/lib/datagokr.ts`. Default endpoint `RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2`, overridable with `DATA_GO_KR_RH_TRADE_URL`. The key must be the *Decoding* key (the client URL-encodes it). Exclude cancelled (해제) trades.
- Firebase Firestore through the Admin SDK only (`src/lib/firebase/admin.ts`, `server-only`); the browser never touches Firestore, and `firestore.rules` denies everything. `src/lib/firebase/client.ts` is for login later (P2). Rules and indexes are versioned in `firestore.rules` / `firestore.indexes.json`; deploy with `npm run firestore:deploy` (Firebase CLI is a devDependency; `.firebaserc` points at Firebase project `villapricemap`, Firestore in `asia-northeast3`, Blaze plan since 2026-12-21 with a free-trial credit; the daily free tier still applies and usage beyond it is billed).
- Charts: Recharts. Client data fetching: TanStack Query. Geo queries: geofire-common. Scripts: `tsx`.
- Daily ingestion: Vercel Cron (`vercel.json`) hits `/api/cron/sync?slot=1..6` at 17–22 UTC (02–07 KST); the route checks `Authorization: Bearer $CRON_SECRET`. Hobby: each cron once a day, timing within the hour, functions max 300 s (`maxDuration = 300`). Functions run in `icn1` (Seoul). Handlers must be idempotent.

## Design

- Flat dashboard look taken from the owner's template (2027-01-01): navy menu rail on the left (`AppTabs`; top bar + bottom tabs below `md`), solid coral / mint / teal / sun cards, white cards with a 2px navy outline, pill buttons, no shadows. Only the style was rebuilt; the template is a Freepik file, so never commit its artwork.
- Theme colors are in `src/app/globals.css` (`ink`, `coral`, `mint`, `teal`, `sun`) with the shared classes `.card`, `.panel` (map detail panels) and `.map-chip`. Use these, not Tailwind's default palette. On the solid `-400` colors write in `text-ink-900` (white is unreadable there); colored text on white uses the 600–800 steps.
- Menu icons are our own SVGs in `src/components/icons.tsx`. Digits and Latin letters use Lato (`next/font`), Korean the system font.

## Map (M2–M4)

- Zoom (`src/lib/mapLevels.ts`): Kakao level 1–4 building markers, 5–7 동, 8–10 구, 11+ 시 bubbles. In bubble levels the price toggle is disabled (평당가 only).
- The client covers the viewport with geohash-6 tiles (`src/lib/geo.ts`, max 80) and fetches `GET /api/tiles/{hash}` per tile (TanStack Query, 1 h stale; not CDN-cached, members only). `GET /api/buildings/{id}` returns a building with all its trades. Both read through `src/lib/data/map.ts` (`'use cache'` + `cacheLife('hours')`). A tile costs one Firestore read: the summary doc `tiles/{geohash6}` (`{ markers }`); only a tile without a summary falls back to the geohash range query on `buildings`.
- Markers are Kakao `CustomOverlay` buttons (`src/components/MapView.tsx`), placed most-recent-trade-first; a marker that would overlap one already placed is skipped until the user zooms in. Max 300.
- Price mode (`usePriceMode`, stored in localStorage) switches markers between 평당가 and 전체가격; the detail panel always shows both. Formatting lives in `src/lib/format.ts`.
- Region bubbles: `GET /api/regions?level=dong|sigungu|sido` returns every region of that level with its center and `summary1y` (count, trimmed average 평당가), from the one-doc index `region_index/{level}` (fallback: query `regions`); the client filters to the viewport. Color = ±10% against the trade-weighted mean of bubbles on screen; overlapping bubbles are skipped (busiest first). Clicking a bubble opens the trend panel.
- Trend panel (`src/components/RegionPanel.tsx`): `GET /api/regions/{code}` returns the region and all its monthly stats (gaps filled with count 0); the client slices 1/3/5 years (default 3), and shows total count, trimmed average (sum of `trimmedSum` / `trimmedCount`), year-over-year change of the last 12 months, a Recharts bar chart of counts and a line chart of averages (months with < 3 trades drawn hollow). "확대해서 보기" zooms one unit finer. Month helpers live in `src/lib/ingest/months.ts` (no server-only imports).
- `tsconfig.json` excludes `.next/**/* ?.ts`: iCloud sync of `~/Documents` creates "file 2.ts" copies in `.next` that break `tsc`.
- Dev data: `npm run dev-snapshot -- --sgg 11440` writes `data/dev/11440.json` (git-ignored: buildings, trades, regions, monthly stats) from data.go.kr + Kakao without touching Firestore; with `DEV_DATA_FILE` set (ignored in production) the data layer reads that file. Use it for UI work to save the Firestore read quota.

## Data pipeline (`src/lib/ingest/`)

- Run locally: `npm run ingest -- --sgg 11440 [--from YYYYMM --to YYYYMM | --months 60]` (`scripts/ingest.mts`; runs with `--conditions=react-server` so `server-only` imports work outside Next.js). The cron route calls the same `ingestSigungu` through `runSync`.
- `normalize.ts`: raw item → `Trade`. Prices in 만원, 평당가 on 전용면적 (`src/lib/pricing.ts`). Cancelled trades (`cdealType` set) are stored with `cancelled: true` and excluded from stats and building summaries.
- IDs: `txId` = hash of the trade's fields; identical rows in one month (several units sold the same day at the same price) get `-1`, `-2` suffixes. `buildingId` = hash of 시군구 + 법정동 + 지번.
- Regions come from Kakao geocoding, not a 법정동코드 file: Kakao returns the 10-digit `b_code` and names. Codes: 시도 `XX00000000`, 시군구 `XXXXX00000`, 법정동 = `b_code`. Geocoding only accepts a match whose `b_code` starts with the 시군구 code.
- Stats (`region_stats/{code}_{ym}`): 시군구/동 computed from the full month fetch; 시도 summed from its 시군구 docs (no median). Averages drop ±3σ outliers when n ≥ 10; `trimmedSum`/`trimmedCount` are kept so larger regions and periods can be aggregated.
- Map summaries (`src/lib/ingest/summaries.ts`, shapes in `src/lib/data/summaries.ts`): `ingestSigungu` rebuilds `tiles/{geohash6}` for tiles whose buildings changed; `runSync` (and `npm run ingest`) rebuild `region_index/{sido|sigungu|dong}` at the end. `npm run sync -- --rebuild-summaries` rebuilds all of them from one full read of `buildings` (first setup or repair). Write helpers `pool`/`writeChanged` live in `src/lib/ingest/write.ts`.
- Quotas: Firestore free tier = 50k reads / 20k writes per day (on Blaze, usage beyond it is billed instead of blocked, so keep reads low). `writeChanged` reads each target doc and writes only real changes, and building summaries are recomputed only for buildings whose trades changed. A full 60-month first load of one 구 costs ~10k writes, so load one or two 구 per day. Kakao Local has a per-second limit; geocoding runs 3 at a time with backoff.

## Daily sync (`src/lib/ingest/sync.ts`)

- Targets: `SYNC_TARGETS` in `src/lib/regions.ts`, in load order: 서울 25개 구, then 인천 11개 군·구, then 경기 수원(4 구)·성남(3 구)·하남·부천(3 구)·과천 (owner's choice 2026-12-27; 48 targets). 인천 was reorganized on 2026-07-01 and data.go.kr indexes all months under the new codes: 제물포구 28125, 영종구 28155, 서해구 28275, 검단구 28290 (old 28110/28140/28260 return nothing). 부천 uses its 2024 구 codes 41192/41194/41196 (41190 returns nothing). The 경기도 시도 bubble covers only these cities. Geocoding queries include the 시군구 name (`SYNC_TARGET_NAMES`) because 동 names repeat across 경기 cities.
- Each run (cron or `npm run sync`), within a ~200 s budget: (1) refresh every loaded 구 not refreshed today (KST): last 3 full months + current month; (2) backfill the first incomplete 구 in 12-month chunks, newest first, to 60 months, capped by `SYNC_BACKFILL_MONTHS_PER_DAY` (default 180 ≈ three 구 ≈ 30k writes; was 60 while on Spark). One 구 × 60 months loads in one cron run (~1 min), so the cap, not the 300 s limit, sets the pace. A 구's first chunk includes the current month and counts as its refresh. One 구 is finished before the next starts.
- State: `sync_state/{sggCd}` (`loadedFrom`, `loadedTo`, `complete`, `refreshedOn`, `lastRun`); `sync_state/_meta` holds a lock (6 min lease) and the daily backfill count. A failed step stops the run; the next run retries.
- A 구 loaded by hand with `npm run ingest` must be recorded with `npm run sync -- --mark-loaded <sgg> --from YYYYMM --to YYYYMM`, or the sync loads it again. `npm run sync -- --status` shows progress.

## Auctions (경매검색 tab)

- The page has four tabs (`src/components/AppTabs.tsx`): 지도 (MapView, always mounted), 경매검색 (`AuctionView`, an overlay; `#auction` in the URL opens it), 개발가설계 (`DevelopView`, `#develop`, kept mounted) and 투자비교 (`InvestGuide`, `#guide`). "지도에서 보기" in the list centers the map on the item and opens `AuctionPanel`.
- Data: 옥션원 (auction1.co.kr) in-progress items, collected on request only by Claude Code through Aside in the owner's logged-in browser (steps in `SETUP.md` 8-6), parsed by `scripts/auctions-parse.py`, geocoded and stored by `npm run auctions:import`. The owner decided to publish them on the public site knowing it may breach 옥션원's terms (2026-12-27). Never type the owner's 옥션원 password.
- Two kinds (`src/lib/auctions/types.ts`): `villa` (다세대·다가구) and `rebuild` (주택·다가구·근린주택·근린시설 with land ≥ 165.3㎡ = 50평, for teardown and new build). Service area: 서울, 인천, 경기 수원·성남·하남·부천·과천.
- Storage: `auction_index/{kind}` (meta: `chunks`, `count`, `collectedAt`) + `auction_index/{kind}-{n}` (≤ 800 items each). `GET /api/auctions?kind=` reads them (`'use cache'` + `cacheLife('minutes')`), so a re-import shows up without a deploy.
- Details: `auction_details/{productId}` (1 read per click, `GET /api/auctions/{id}`) hold 등기부, 임차인현황, 매각물건명세서 주의사항, 참고사항 and a rule-based 권리분석 (`src/lib/auctions/analyze.ts`, pure). Built by `npm run auctions:details -- --dir <folder>` from detail-page tables collected through Aside; it also copies each item's `risk` into the list chunks. Private persons' names are masked when stored (김**); institutions are kept. Never publish unmasked names. Where 옥션원 leaves 소멸여부 blank (new items), 근저당·압류·가압류·경매 and anything after the 말소기준권리 count as extinguished, and a 임차권등기 survives only if its tenant has 대항력.
- 신축 설계 검토 (rebuild items only, `src/components/SiteDesign.tsx`): `item.land` (지목, 용도지역, 지역지구, 공시지가, road width) comes from the 토지이용계획 column and 위치 text of the 옥션원 detail page (토지이음 itself could not be read: its 지적 link returned errors), stored into the list chunks by `npm run auctions:land -- --dir <folder>`. `src/lib/auctions/design.ts` (pure) estimates how many 방3·화2 (전용 59㎡) / 방2·화1 (42㎡) units fit: 1층 필로티 주차 + 4 residential floors, 조례 건폐율/용적률 per city (서울 제2·3종 한시 상향 250/300%, 2025-05-19부터 3년), 정북 일조사선 (`northSetback`: 10–17 m is 5 m since 2026-11-12, but only in cities whose 건축조례 adopted it, listed in `SUNLIGHT_5M`; 인천·수원·하남 had not as of 2026-12-31, so re-check them on law.go.kr), parking per unit by city (`src/lib/develop/rules.ts`; it was 0.8 everywhere until 2026-12-31, which is Seoul only); drawn as an SVG section. Items without land data let the user pick the 용도지역. It is a rough estimate and says so.
- Collection pace: 옥션원 showed "비정상적인 반복 접근이 감지되었습니다" after ~1,900 detail pages at ~1.4 s each while a second collector ran in parallel (2026-12-27). Run one collector at a time, slower, and stop at the first such alert; a blocked page comes back empty and the importers skip empty pages.
- Map: coral (villa) / yellow (rebuild) markers at levels ≤ 8 with on/off chips; labeled with 최저가 at marker levels, dots above.

## Redevelopment zones (정비구역 layer on the map)

- Chips 재개발 (on by default) / 재건축 / 소규모; shown at levels ≤ 8, name labels ≤ 6. `src/hooks/useRedevLayer.ts` draws filled boundaries (Kakao `Polygon`, colored by phase), or a diamond where only an address is known; `RedevPanel` shows the stage timeline, an estimated remaining time and the project outline. Kakao fires the map's click right after a polygon's, so `MapView` ignores a map click within 100 ms of a zone click.
- Storage: `redev_index/meta` (`chunks`, `collectedAt`, `stats`) + `redev_index/zones-{n}`; `GET /api/redev`. Rings are stored as encoded polylines (Firestore has no nested arrays). Refreshed on request only, steps in `SETUP.md` 8-7: `scripts/redev-collect.py` (정보몽땅, one request per ~2 s, stop at any warning) → `redev-parse.py` → `npm run redev:import`.
- Seoul projects are joined to polygons by zone id, then by the lot number falling inside a polygon of the right type and similar area, then by name. No polygon → a point at the lot number, and the panel says it is not the boundary (owner's choice 2026-12-31 for 인천·경기). Address not found → left out, never placed at a district center. The site lists some places twice (old committee and today's union): same lot number and category → the most advanced one is kept; different lots on one polygon → one keeps it, the rest become points.
- Remaining time (`estimateRedev`, pure, tested) is an estimate from completed Seoul durations per step, given the time already spent; hidden with fewer than 5 cases or when a `note` says the source is outdated. Always label it an estimate.
- The 경기 source has wrong 수원 addresses and swapped 조합설립/사업시행 dates; `redev-import.mts` works around both. Check against city notices before trusting new columns.

## 개발가설계 tab (`src/components/DevelopView.tsx`, `src/lib/develop/`)

- Address (or a `rebuild` auction item, via "개발가설계" buttons in the list and the map panel) → land and building facts → size and 수지 for six uses → best use → remodel vs new build. All calculation runs in the browser with pure, tested functions; the server only looks facts up.
- `rules.ts`: permitted uses by 용도지역 and parking per city, read from 국토계획법 시행령 and city ordinances on 2026-12-31. A combination that was not confirmed is `check`, never guessed, and `check` uses are never recommended. 성남's parking ordinance was not found, so it uses strict values and says so.
- `massing.ts`: largest floor area within 건폐율, 용적률, 정북일조 and parking (`designSite` for housing up to 5 floors, `floorCapacity` for the rest; 상업·준주거·준공업 also try a mechanical parking tower and keep the more profitable plan).
- `proforma.ts`: `defaults()` and `FIELDS` hold every assumption with its basis; one without a source says "가정" on screen. Keep that rule. Shops, offices and hotels are valued by income only; housing sells at the area's average villa price (all ages). Always label results a rough estimate, not advice.
- `GET /api/site?address=` (`src/lib/land.ts`): Kakao → PNU → VWorld (토지이용계획, 토지특성, 지구단위계획구역) + 건축HUB 건축물대장. Each source fails alone and reports `nokey`/`empty`/`error`; the page then takes typed-in values. VWorld returns errors as HTTP 200, needs the registered URL in `domain`, and blocks foreign IPs. 건축물대장 has worked since 2026-12-31 (checked on 8 real lots; old registers have 대지면적/용적률 0, and some lots have only a 총괄표제부). The VWorld parsers were checked on the same 8 lots (from this Mac and, for 4 of them, from Vercel production). The key is a development key that expires 2027-06-30 and can only be extended before that (`SETUP.md` 8-8). Zones without ordinance values (중심상업, 보전관리 …) are named in `land.otherZone` and not calculated.
- 지구단위계획 contents (uses, FAR) are not available from any API found; 위반건축물 is not in the register API either. Say "확인 필요", never "없음".

## 투자비교 tab (`src/components/InvestGuide.tsx`)

- Explains 빌라 vs 아파트 for investors: value, regulation and loans, taxes, by situation (owner's request 2026-12-31). All text and numbers are in `src/lib/guide/content.ts`, with `AS_OF` and `SOURCES`; nothing is fetched.
- Tax and regulation change often (2026-12-22 amendments, yearly rates to 2029, 토지거래허가구역 for 서울·경기 12곳 ends 2027-06-30). Re-check the sources before editing a number, update `AS_OF`, and put anything unconfirmed or conflicting in `TO_CHECK` instead of stating it. It is general information, not advice, and says so.

## Members and login

- Members only (owner's rule, 2026-12-29): a new member may use everything for 3 days from sign-up; after that only if the owner approved them. The owner can remove a member at any time and restore them. Rules are pure functions in `src/lib/auth/types.ts` (`accessOf`), tested by `npm test`.
- Login: OAuth authorization code with 카카오, 네이버, 구글, written in `src/lib/auth/oauth.ts` (no auth library, no Firebase Auth). Routes `/api/auth/{provider}/login|callback`, `/api/auth/logout`. A provider's button shows only when its keys are set. Provider tokens are never stored. 카카오 login uses its own Kakao app "빌라잡이" (ID 1703267, owner's choice 2026-12-29), not the map app; Kakao user ids are per app, so switching apps would turn every 카카오 member into a new one.
- Members: Firestore `users/{provider}_{hash}`. Removing sets `status: "removed"` and keeps the document, so the same account cannot start a new trial. Each provider account is a separate member (no linking by email).
- Session: signed httpOnly cookie holding only the member id (30 days); rights are read from Firestore on each request, remembered 30 s per server instance (`src/lib/auth/session.ts`), so a removal takes effect within 30 s.
- **Every data API route must start with `denyUnlessMember()`** (admin routes: `denyUnlessAdmin()`) and answer with `PRIVATE` headers (`private, no-store`). Never put `public`/`s-maxage` on them: the CDN would serve the data to anyone. Client code calls them through `apiFetch`.
- `/privacy` (개인정보처리방침) is public and names the owner as contact (owner's choice 2026-12-29). Update it whenever the stored member fields, cookies or outside processors change.
- Erasing (`DELETE /api/admin/users/{id}`, 삭제 button in `/admin`) deletes the document for good, for 개인정보 삭제 requests; the same account can then sign up again with a new trial.
- Admin: `/admin` (회원 관리). Admins are the emails in `ADMIN_EMAILS`, counted only when Google or Kakao says the email is verified; Naver logins can never be admin.
- Never deploy this without `AUTH_SECRET`, `ADMIN_EMAILS` and the Google keys in Vercel: nobody, including the owner, could get in.

## Secrets

All keys come from environment variables. Real values go in `.env.local` (git-ignored) and in the Vercel project settings, never in the repo. The GitHub repo is **public**, so never commit keys or service-account JSON. `.env.example` lists the variable names only; keep it (and the table in `SETUP.md`) in sync when adding a variable. Only `NEXT_PUBLIC_*` variables may be used in client code; the data.go.kr key, Kakao REST key, Firebase Admin credentials, login client secrets, `AUTH_SECRET` and `CRON_SECRET` stay server-side. Read server variables through `requireEnv` in `src/lib/env.ts`.

## Deployment

Vercel project `villapricemap` (team sirasonea, Hobby) is connected to the GitHub repo `https://github.com/sirasonea/villapricemap` and deploys automatically; production is https://villazip.net (bought through Vercel Domains on 2026-12-28, DNS on Vercel; `www.villazip.net` 308-redirects to it) and https://villapricemap.vercel.app, both registered as Kakao JavaScript SDK domains (Kakao app "실거래가 지도"; preview URLs are not, so the map does not load there): a push to `main` is a production deploy, any other branch or PR gets a preview URL. When the owner asks to "deploy" (배포) or "push" (푸시), the job is only: commit and `git push origin main`. Never deploy with the Vercel CLI or anywhere else.

## Running

`npm run dev` (http://localhost:3001; port 3000 is used by `02_real`), `npm run build`, `npm run lint`, `npm run typecheck`, `npm test` (login and access rules, redevelopment estimate, 신축 설계 setbacks, 개발가설계). `GET /api/health` (dev only, 404 in production) checks Firestore, data.go.kr, Kakao Local and required env vars. Preview configs: `.claude/launch.json` entry `myreal` here, `03_myreal` at the workspace level.
