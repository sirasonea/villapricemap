# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A Korean web service that shows villa (연립·다세대) actual transaction prices (실거래가) on a map. Individual trades show 평당가 or 전체가격 (user toggle); zoomed out, prices are aggregated as average 평당가 by 동 → 구 → 시, and clicking a region opens trade-volume and price trend charts. Requirements live in `PRD.md`; read it before larger changes.

`AGENTS.md` (ChatGPT/Codex) and `GEMINI.md` (Gemini) only point other AI tools to this file. Keep all rules here, not in those files.

## Status

Only project scaffolding exists so far (no app code yet). The planned stack below comes from `PRD.md` section 5; update this file as it is actually set up.

## Stack (planned)

- Next.js (App Router) + TypeScript + Tailwind CSS.
- Map: Kakao Maps JavaScript SDK. Geocoding/search: Kakao Local REST API (server only).
- Data source: 공공데이터포털 국토교통부 연립다세대 매매 실거래가 API (`RTMSDataSvcRHTrade`, queried by 5-digit 시군구 code + `YYYYMM`). Exclude cancelled (해제) trades.
- Firebase Firestore (Authentication later, P2). Rules and indexes versioned in the repo.
- Charts: Recharts. Daily ingestion: Vercel Cron hitting a route handler protected by `CRON_SECRET`.

## Secrets

All keys come from environment variables. Real values go in `.env.local` (git-ignored) and in the Vercel project settings, never in the repo. Keep a `.env.example` with variable names only, in sync when adding a variable. Only `NEXT_PUBLIC_*` variables may be used in client code; the data.go.kr key, Kakao REST key and Firebase Admin credentials stay server-side.

## Deployment

GitHub repo `https://github.com/sirasonea/myreal` (private). Vercel is to be connected to it and deploy automatically: a push to `main` is a production deploy, any other branch or PR gets a preview URL. When the owner asks to "deploy" (배포) or "push" (푸시), the job is only: commit and `git push origin main`. Never deploy with the Vercel CLI or anywhere else.

## Running

Dev server runs on port 3001 (port 3000 is used by `02_real`). Preview configs: `.claude/launch.json` entry `myreal` here, `03_myreal` at the workspace level.
