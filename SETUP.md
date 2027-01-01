# SETUP: 개발 환경 · 데이터베이스 · API 연동 설정 가이드

이 문서는 **빌라 실거래가 지도(villapricemap)** 를 로컬에서 개발하고 Vercel에 배포하기까지 필요한 모든 설정을 순서대로 정리한 것입니다.
위에서부터 차례대로 진행하면 됩니다. 각 단계 끝의 **✅ 확인** 항목으로 제대로 됐는지 점검하세요.

> 기준일: 2026-12-21. 외부 서비스 화면의 메뉴 이름은 바뀔 수 있습니다. 다르면 각 단계의 공식 문서 링크를 기준으로 하세요.

---

## 목차

0. [전체 흐름과 준비물](#0-전체-흐름과-준비물)
1. [로컬 개발 환경](#1-로컬-개발-환경)
2. [GitHub 저장소](#2-github-저장소)
3. [Firebase (Firestore 데이터베이스)](#3-firebase-firestore-데이터베이스)
4. [공공데이터포털 (실거래가 API)](#4-공공데이터포털-실거래가-api)
5. [카카오 (지도 · 주소 검색 API)](#5-카카오-지도--주소-검색-api)
6. [CRON_SECRET 만들기](#6-cron_secret-만들기)
7. [로컬에서 전체 연결 점검](#7-로컬에서-전체-연결-점검)
8. [Vercel 배포 (GitHub 푸시 → 자동 배포)](#8-vercel-배포-github-푸시--자동-배포)
9. [문제 해결](#9-문제-해결)
10. [보안 체크리스트](#10-보안-체크리스트)
11. [로그인 · 회원 관리](#11-로그인--회원-관리)

---

## 0. 전체 흐름과 준비물

```
[브라우저] ── 카카오맵 JS SDK (NEXT_PUBLIC_KAKAO_MAP_KEY)
    │
    ▼
[Next.js on Vercel]  /api/*  ──►  공공데이터포털 실거래가 API (DATA_GO_KR_API_KEY)
    │                        ──►  카카오 로컬 API 주소→좌표 (KAKAO_REST_API_KEY)
    │  firebase-admin (FIREBASE_ADMIN_*)
    ▼
[Firebase Firestore]
    ▲
[Vercel Cron] 매일 02~07시 KST 6회 → /api/cron/sync (CRON_SECRET)
```

### 필요한 계정

| 서비스 | 용도 | 가입 |
|---|---|---|
| GitHub | 소스 버전관리 | https://github.com |
| Firebase (Google 계정) | Firestore 데이터베이스 | https://console.firebase.google.com |
| 공공데이터포털 | 국토교통부 실거래가 API | https://www.data.go.kr |
| Kakao Developers (카카오 계정) | 지도, 주소→좌표 변환 | https://developers.kakao.com |
| Vercel (GitHub 계정으로 로그인) | 배포, Cron | https://vercel.com |

### 환경 변수 한눈에 보기

모든 값은 로컬은 `.env.local`, 운영은 Vercel 환경 변수에 넣습니다. 이름 목록은 [`.env.example`](.env.example)에 있습니다.

| 변수 | 어디서 얻나 | 공개 여부 | 단계 |
|---|---|---|---|
| `NEXT_PUBLIC_KAKAO_MAP_KEY` | 카카오 앱 → JavaScript 키 | 브라우저에 노출됨 (도메인 제한으로 보호) | [5](#5-카카오-지도--주소-검색-api) |
| `KAKAO_REST_API_KEY` | 카카오 앱 → REST API 키 | 서버 전용 | [5](#5-카카오-지도--주소-검색-api) |
| `DATA_GO_KR_API_KEY` | 공공데이터포털 → 일반 인증키 (Decoding) | 서버 전용 | [4](#4-공공데이터포털-실거래가-api) |
| `DATA_GO_KR_RH_TRADE_URL` | (선택) API 요청 주소 덮어쓰기 | 서버 전용 | [4](#4-공공데이터포털-실거래가-api) |
| `VWORLD_API_KEY` | (선택) 브이월드 → 인증키 | 서버 전용 | [8-8](#8-8-개발가설계-자료-연결) |
| `VWORLD_DOMAIN` | (선택) 브이월드 키에 등록한 서비스 URL. 기본값 `https://villazip.net` | 서버 전용 | [8-8](#8-8-개발가설계-자료-연결) |
| `FIREBASE_ADMIN_PROJECT_ID` | 서비스 계정 키 JSON의 `project_id` | 서버 전용 | [3](#3-firebase-firestore-데이터베이스) |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | 서비스 계정 키 JSON의 `client_email` | 서버 전용 | [3](#3-firebase-firestore-데이터베이스) |
| `FIREBASE_ADMIN_PRIVATE_KEY` | 서비스 계정 키 JSON의 `private_key` | 서버 전용 (가장 민감) | [3](#3-firebase-firestore-데이터베이스) |
| `NEXT_PUBLIC_FIREBASE_*` (6개) | Firebase 웹 앱 등록 설정값 | 브라우저 노출 가능 | [3-5](#3-5-선택-웹-앱-등록-로그인-기능용-p2) (선택, P2) |
| `AUTH_SECRET`, `ADMIN_EMAILS`, `*_LOGIN_CLIENT_*` | 로그인·회원 관리 | 서버 전용 | [11](#11-로그인--회원-관리) |
| `CRON_SECRET` | 직접 생성한 임의 문자열 | 서버 전용 | [6](#6-cron_secret-만들기) |
| `SYNC_BACKFILL_MONTHS_PER_DAY` | (선택) 자동 수집이 하루에 새로 적재할 시군구-개월 수, 기본 180 (= 하루 3개 구) | 서버 전용 | [8-5](#8-5-cron-확인) |
| `DEV_DATA_FILE` | (선택, 개발 전용) 지도 데이터를 Firestore 대신 읽을 로컬 스냅샷 경로 | 서버 전용, 운영에서는 무시 | [7](#7-로컬에서-동작-확인) |

> `NEXT_PUBLIC_` 으로 시작하는 변수만 브라우저 코드에서 쓸 수 있고, 빌드 시 코드에 박혀 들어갑니다. 서버 키에는 절대 이 접두사를 붙이지 마세요.

---

## 1. 로컬 개발 환경

### 1-1. 필수 도구 설치

| 도구 | 버전 | 설치 |
|---|---|---|
| Node.js | **22 이상** (firebase-admin 요구사항) | https://nodejs.org/ko/download |
| Git | 최신 | macOS: `xcode-select --install` 또는 https://git-scm.com/downloads |
| GitHub CLI (선택, 권장) | 최신 | https://cli.github.com |

설치 확인:

```bash
node -v
```

```bash
git --version
```

### 1-2. 저장소 받기 (새 컴퓨터에서 시작할 때)

```bash
git clone https://github.com/sirasonea/villapricemap.git
```

```bash
cd villapricemap && npm install
```

> 이 폴더(`study with Lim/03_myreal`)에서 이미 작업 중이면 `npm install` 만 하면 됩니다.

### 1-3. 환경 변수 파일 만들기

```bash
cp .env.example .env.local
```

`.env.local` 은 `.gitignore` 에 포함되어 있어 GitHub에 올라가지 않습니다. 이후 단계에서 값을 하나씩 채웁니다.

### 1-4. 개발 서버 실행

```bash
npm run dev
```

http://localhost:3001 접속 (포트 3000은 다른 프로젝트 `02_real` 이 쓰므로 **3001** 고정).

### 1-5. 자주 쓰는 명령

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 (http://localhost:3001) |
| `npm run build` | 운영 빌드 (Vercel과 같은 빌드를 로컬에서 확인) |
| `npm run lint` | ESLint 검사 |
| `npm run typecheck` | TypeScript 타입 검사 |
| `npm run firestore:deploy` | Firestore 보안 규칙·인덱스 배포 |

✅ **확인**: http://localhost:3001 에 "NEXT_PUBLIC_KAKAO_MAP_KEY 가 설정되지 않았습니다" 빨간 안내가 보이면 정상입니다. (키를 아직 안 넣었기 때문)

---

## 2. GitHub 저장소

- 저장소: https://github.com/sirasonea/villapricemap
- 로컬 `origin` 이 이미 이 저장소로 연결되어 있습니다. 확인:

```bash
git remote -v
```

### 2-1. ⚠️ 저장소 공개 범위

현재 이 저장소는 **Public(공개)** 입니다. 코드에 키가 들어가지 않도록 설계되어 있지만, 실수로 키를 커밋하면 즉시 전 세계에 노출됩니다.

- 비공개로 바꾸려면: 저장소 → **Settings → General → 맨 아래 Danger Zone → Change repository visibility → Make private**
  (문서: https://docs.github.com/ko/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)
- 공개로 유지한다면 [10. 보안 체크리스트](#10-보안-체크리스트)를 꼭 지키세요.

### 2-2. Git 인증 (푸시가 안 될 때)

GitHub CLI로 로그인하면 git 푸시 인증도 함께 설정됩니다.

```bash
gh auth login
```

```bash
gh auth setup-git
```

### 2-3. 브랜치 규칙

| 브랜치 | 결과 |
|---|---|
| `main` 에 푸시 | Vercel **운영(Production)** 자동 배포 |
| 그 외 브랜치 푸시 / PR | Vercel **프리뷰(Preview)** 자동 배포 (PR에 URL 표시) |

✅ **확인**: `git push origin main` 이 오류 없이 끝난다.

---

## 3. Firebase (Firestore 데이터베이스)

공식 문서
- Firestore 시작하기: https://firebase.google.com/docs/firestore/quickstart
- Admin SDK 설정: https://firebase.google.com/docs/admin/setup
- Firestore 위치: https://firebase.google.com/docs/firestore/locations
- 요금제: https://firebase.google.com/pricing

### 3-1. 프로젝트 만들기

1. https://console.firebase.google.com 접속 → **프로젝트 만들기 (Create a project)**
2. 프로젝트 이름: 예) `villapricemap` → 아래에 표시되는 **프로젝트 ID** 를 메모 (예: `villapricemap-1a2b3`)
3. Google 애널리틱스: 지금은 필요 없으니 **사용 안 함** 으로 해도 됩니다.
4. **프로젝트 만들기** 클릭 → 완료되면 **계속**

### 3-2. Firestore 데이터베이스 만들기

1. 왼쪽 메뉴 **빌드(Build) → Firestore Database** → **데이터베이스 만들기 (Create database)**
2. 에디션/ID: 기본값 (`(default)`) 유지
3. **위치(Location)**: `asia-northeast3 (Seoul)` 선택
   - ⚠️ 위치는 **나중에 바꿀 수 없습니다.** 사용자와 Vercel 함수가 한국 근처이므로 서울을 권장합니다.
4. 보안 규칙 시작 모드: **프로덕션 모드 (Start in production mode)** 선택
   - 이 앱은 브라우저가 Firestore에 직접 접근하지 않고, 서버(Admin SDK)만 접근합니다. 규칙은 저장소의 [`firestore.rules`](firestore.rules)(전부 거부)로 관리합니다.
5. **만들기**

> 💰 **요금 메모**: 무료(Spark) 요금제의 Firestore 무료 할당량은 하루 읽기 5만 / 쓰기 2만 건 수준입니다. 개발과 일부 지역 시범 적재는 무료로 충분하지만, **전국 5년치 초기 적재(수십만 건 쓰기)** 는 하루 할당량을 넘으므로 여러 날에 나눠 적재하거나 종량제(Blaze)로 전환이 필요합니다. 정확한 수치는 https://firebase.google.com/pricing 에서 확인하세요.
>
> 이 프로젝트(villapricemap)는 2026-12-21 에 **Blaze(종량제)** 로 전환했습니다 (Firebase 콘솔 → 사용량 및 결제 → 요금제 수정 → Cloud Billing 계정 연결). 하루 무료 사용량은 그대로이고 넘는 만큼만 청구되며, 한도 초과로 멈추지 않습니다. Google Cloud 콘솔 → 결제 → **예산 및 알림** 에서 월 예산 알림을 걸어 두세요 (알림만 보내고 사용을 멈추지는 않습니다).

### 3-3. 서비스 계정 키 발급 (서버용 Admin SDK)

1. 왼쪽 위 ⚙️ **프로젝트 설정 (Project settings)** → **서비스 계정 (Service accounts)** 탭
   (바로가기: https://console.firebase.google.com/project/_/settings/serviceaccounts/adminsdk)
2. **Firebase Admin SDK** 선택 상태에서 **새 비공개 키 생성 (Generate new private key)** → **키 생성**
3. JSON 파일이 다운로드됩니다. 이 파일은 **DB 전체 관리자 권한** 이므로:
   - 프로젝트 폴더 안에 두지 마세요. (실수로 커밋 방지. `.gitignore` 에 `*-firebase-adminsdk-*.json` 도 막아 두었습니다)
   - 값을 옮긴 뒤에는 안전한 곳에 보관하거나 삭제하세요.
4. JSON에서 세 값을 `.env.local` 에 옮깁니다.

| JSON 필드 | `.env.local` 변수 |
|---|---|
| `project_id` | `FIREBASE_ADMIN_PROJECT_ID` |
| `client_email` | `FIREBASE_ADMIN_CLIENT_EMAIL` |
| `private_key` | `FIREBASE_ADMIN_PRIVATE_KEY` |

`private_key` 는 **한 줄 그대로, 큰따옴표로 감싸서** 붙여 넣습니다. `\n` 문자는 지우지 마세요. 코드가 실제 줄바꿈으로 되돌립니다.

```dotenv
FIREBASE_ADMIN_PROJECT_ID=villapricemap-1a2b3
FIREBASE_ADMIN_CLIENT_EMAIL=firebase-adminsdk-xxxxx@villapricemap-1a2b3.iam.gserviceaccount.com
FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEv....\n-----END PRIVATE KEY-----\n"
```

> 키를 잃어버렸거나 노출됐다면: Google Cloud 콘솔 **IAM 및 관리자 → 서비스 계정** (https://console.cloud.google.com/iam-admin/serviceaccounts) 에서 해당 키를 삭제하고 새로 발급하세요.

### 3-4. Firebase CLI로 보안 규칙 · 인덱스 배포

Firebase CLI는 프로젝트에 개발 의존성으로 설치되어 있어 `npx firebase` 로 씁니다. (문서: https://firebase.google.com/docs/cli)

1. 로그인 (브라우저가 열림):

```bash
npx firebase login
```

2. 이 폴더는 이미 Firebase 프로젝트 `villapricemap` 에 연결되어 있습니다 (저장소의 `.firebaserc`). 다른 프로젝트로 바꿀 때만 실행:

```bash
npx firebase use --add
```

3. 규칙과 인덱스 배포:

```bash
npm run firestore:deploy
```

> `firebase login` 없이 서비스 계정 키 파일로 배포할 수도 있습니다: `GOOGLE_APPLICATION_CREDENTIALS=/키파일/경로.json npx firebase deploy --only firestore:rules,firestore:indexes --non-interactive`

✅ **확인**: Firebase 콘솔 → Firestore Database → **규칙(Rules)** 탭에 `allow read, write: if false;` 가 보이고, **색인(Indexes)** 탭에 `region_stats`, `transactions` 복합 색인이 생성 중/완료로 보인다.

### 3-5. (선택) 웹 앱 등록 — 로그인 기능용 (P2)

지금 단계에서는 **건너뛰어도 됩니다.** 나중에 로그인·즐겨찾기(PRD P2)를 만들 때 필요합니다. (문서: https://firebase.google.com/docs/web/setup)

1. ⚙️ 프로젝트 설정 → **일반(General)** 탭 → 아래 **내 앱** → 웹 아이콘 `</>`
2. 앱 닉네임: `villapricemap-web` → Firebase 호스팅은 체크 해제 (배포는 Vercel) → **앱 등록**
3. 표시되는 `firebaseConfig` 값을 `.env.local` 에 옮깁니다.

| firebaseConfig | `.env.local` |
|---|---|
| `apiKey` | `NEXT_PUBLIC_FIREBASE_API_KEY` |
| `authDomain` | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` |
| `storageBucket` | `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` |
| `messagingSenderId` | `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` |
| `appId` | `NEXT_PUBLIC_FIREBASE_APP_ID` |

> 웹 `apiKey` 는 비밀이 아닙니다 (브라우저에 노출되는 식별자). 실제 보호는 Firestore 보안 규칙이 합니다.

---

## 4. 공공데이터포털 (실거래가 API)

### 4-1. 회원가입 · 로그인

https://www.data.go.kr → 회원가입 (본인인증 필요) → 로그인

### 4-2. 연립다세대 매매 실거래가 API 활용신청

1. API 페이지 접속: **국토교통부_연립다세대 매매 실거래가 자료**
   https://www.data.go.kr/data/15126467/openapi.do
   - ⚠️ 이름이 비슷한 **"연립다세대 전월세 실거래가"**(15126473)와 헷갈리지 마세요. 우리는 **매매** 입니다.
2. **활용신청** 클릭
3. 활용목적: 예) "웹 사이트 개발 – 빌라 실거래가 지도 서비스" 입력
4. 라이선스 동의 → **활용신청**
5. 이 API는 보통 **자동 승인** 됩니다. 승인 상태는 **마이페이지 → 데이터활용 → Open API → 활용신청 현황** 에서 확인합니다.

### 4-3. 인증키 확인

1. 마이페이지 → **Open API → 활용신청 현황** → 신청한 API 클릭
2. **일반 인증키** 가 두 가지로 보입니다.
   - **Encoding**: URL 인코딩된 값
   - **Decoding**: 원본 값 ← **이걸 사용합니다**
3. `.env.local` 에 입력:

```dotenv
DATA_GO_KR_API_KEY=여기에_Decoding_키
```

> 왜 Decoding 키? 우리 코드(`src/lib/datagokr.ts`)가 요청할 때 키를 자동으로 URL 인코딩합니다. Encoding 키를 넣으면 두 번 인코딩되어 `SERVICE_KEY_IS_NOT_REGISTERED_ERROR` 가 납니다.

### 4-4. 요청 주소 · 파라미터

- 요청 주소 (코드 기본값): `https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2`
  - API 페이지의 **상세기능 → 요청주소** 와 다르다면 `.env.local` 에 `DATA_GO_KR_RH_TRADE_URL` 로 덮어쓰세요.

| 파라미터 | 필수 | 설명 | 예 |
|---|---|---|---|
| `serviceKey` | ✔ | 인증키 | |
| `LAWD_CD` | ✔ | 법정동코드 **앞 5자리** (시군구) | `11440` (서울 마포구) |
| `DEAL_YMD` | ✔ | 계약년월 6자리 | `202511` |
| `pageNo` | | 페이지 번호 | `1` |
| `numOfRows` | | 한 페이지 결과 수 | `1000` |

- 응답 형식: XML (`response > header`, `response > body > items > item`)
- 키 오류·호출 한도 초과는 `OpenAPI_ServiceResponse > cmmMsgHeader` 형식으로 옵니다 (코드가 자동으로 오류 메시지로 바꿔 줍니다).

### 4-5. 터미널에서 바로 시험해 보기

`YOUR_DECODING_KEY` 를 바꿔 넣고 실행 (curl의 `--data-urlencode` 가 인코딩해 줍니다):

```bash
curl -G "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2" --data-urlencode "serviceKey=YOUR_DECODING_KEY" -d LAWD_CD=11440 -d DEAL_YMD=202511 -d numOfRows=5
```

> ⏱ **승인 직후에는 키가 바로 안 될 수 있습니다.** `SERVICE_KEY_IS_NOT_REGISTERED_ERROR` 가 나오면 보통 1~2시간 뒤 다시 시도하면 됩니다.

### 4-6. 호출 한도

- 개발계정에는 **일일 호출 한도** 가 있습니다 (API 페이지의 "트래픽" 항목 확인. 같은 기관의 아파트 매매 API는 개발계정 10,000건/일).
- 전국 시군구(약 250개) × 월 수만큼 호출하므로 **5년치 초기 적재는 하루 한도를 넘을 수 있습니다.** 여러 날에 나눠 적재하거나, 활용신청 현황에서 **운영계정 신청(트래픽 증가)** 을 하세요 (활용사례 등록 필요).
- 한도 초과 시 오류 코드 `22` (LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR).

### 4-7. 법정동코드 자료 (지역 이름 · 계층)

동/구/시 이름과 상하위 관계(PRD 4.1)는 법정동코드 자료로 만듭니다.

- **국토교통부_법정동코드** (CSV / JSON): https://www.data.go.kr/data/15123287/fileData.do
  - 파일 다운로드 후 `data/raw/` 에 두세요 (`.gitignore` 로 제외됨). 적재 스크립트는 M1 단계에서 만듭니다.
- 참고(API 형태): 행정안전부_행정표준코드_법정동코드 https://www.data.go.kr/data/15077871/openapi.do

✅ **확인**: 4-5의 curl 결과에 `<resultCode>000</resultCode>` (또는 `00`) 와 `<item>` 목록이 보인다.

---

## 5. 카카오 (지도 · 주소 검색 API)

공식 문서
- 앱 설정(키, 도메인): https://developers.kakao.com/docs/ko/app-setting/app
- 카카오맵 시작하기(사용 설정): https://developers.kakao.com/docs/ko/kakaomap/common
- 지도 Web API 가이드: https://apis.map.kakao.com/web/guide/
- 로컬 API(주소 검색): https://developers.kakao.com/docs/ko/local/dev-guide

### 5-1. 개발자 등록 · 앱 만들기

1. https://developers.kakao.com 로그인 (카카오 계정) → 처음이면 개발자 등록 진행
2. **내 애플리케이션**: https://developers.kakao.com/console/app → **애플리케이션 추가하기**
3. 앱 이름: `빌라실거래가지도`, 회사명: 개인 이름 등 → 저장

### 5-2. 키 확인

앱 선택 → **[앱] → [플랫폼 키]** 에서 확인합니다.

| 키 | 용도 | `.env.local` |
|---|---|---|
| **JavaScript 키** | 브라우저에서 지도 표시 | `NEXT_PUBLIC_KAKAO_MAP_KEY` |
| **REST API 키** | 서버에서 주소→좌표 변환, 검색 | `KAKAO_REST_API_KEY` |

> ⚠️ Admin 키는 이 프로젝트에서 쓰지 않습니다. 절대 어디에도 넣지 마세요.

### 5-3. JavaScript SDK 도메인 등록 (필수)

등록하지 않은 도메인에서는 지도가 뜨지 않습니다.

1. **[앱] → [플랫폼 키] → [JavaScript 키] → JavaScript SDK 도메인**
2. 아래 주소를 등록 (최대 10개, http/https 구분 없이 하나로 적용):
   - `http://localhost:3001` (로컬 개발)
   - Vercel 운영 도메인 (8단계 후 추가): `https://villazip.net` (대표 주소), `https://villapricemap.vercel.app`
   - `www.villazip.net` 은 Vercel 이 `villazip.net` 으로 308 리다이렉트하므로 등록하지 않아도 됩니다.
   - 필요하면 프리뷰 도메인
3. 저장

> "제품 링크" 도메인 목록은 다른 설정입니다. 반드시 **JavaScript SDK 도메인** 에 넣으세요.

### 5-4. 카카오맵 사용 설정 켜기 (필수)

1. 앱 관리 페이지 → **[카카오맵] → [사용 설정]** → **상태: ON**
2. 이걸 켜지 않으면 키와 도메인이 맞아도 지도 SDK가 거부됩니다.

> 💰 **2026-07-21 부터 카카오맵 API 이용 방식과 무료 쿼터가 바뀌었습니다.** 무료 쿼터는 계정에서 **카카오맵을 처음 활성화한 앱 1개** 에만 적용되고, 다른 앱은 비즈월렛 / 유료 API 설정이 필요할 수 있습니다. 이미 다른 프로젝트(예: `02_real`)에서 카카오맵을 쓰는 앱이 있다면, **그 앱의 키를 같이 쓰고 도메인만 추가** 하는 것도 방법입니다. 자세한 내용은 https://developers.kakao.com/docs/ko/kakaomap/common 의 공지를 확인하세요.

### 5-5. REST API 키 시험

```bash
curl -G "https://dapi.kakao.com/v2/local/search/address.json" -H "Authorization: KakaoAK YOUR_REST_API_KEY" --data-urlencode "query=서울 중구 세종대로 110"
```

✅ **확인**:
- curl 결과의 `documents[0]` 에 `x`(경도), `y`(위도) 가 있다.
- `.env.local` 에 두 키를 넣고 `npm run dev` 재시작 후 http://localhost:3001 에 **서울시청 주변 지도** 가 보인다.

---

## 6. CRON_SECRET 만들기

Vercel Cron이 매일 `/api/cron/sync` 를 호출할 때 `Authorization: Bearer <CRON_SECRET>` 헤더를 붙입니다. 이 값이 없거나 다르면 엔드포인트가 401을 돌려 외부의 임의 호출을 막습니다.
(문서: https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)

```bash
openssl rand -hex 32
```

출력된 64자 문자열을 `.env.local` 의 `CRON_SECRET` 에 넣습니다. (16자 이상, 공백·줄바꿈 없이)

---

## 7. 로컬에서 전체 연결 점검

`.env.local` 을 다 채웠다면 개발 서버를 **재시작** 합니다 (환경 변수는 시작할 때만 읽음).

```bash
npm run dev
```

브라우저에서 http://localhost:3001/api/health 를 엽니다. 개발 모드 전용 점검 API이며 운영에서는 404입니다.

```json
{
  "allOk": true,
  "checks": {
    "firestore":   { "ok": true, "detail": "Firestore 읽기 성공" },
    "dataGoKr":    { "ok": true, "detail": "resultCode=000 (OK), 마포구 202511 거래 123건 / 첫 항목 필드: ..." },
    "kakaoLocal":  { "ok": true, "detail": "서울 중구 세종대로 110 → 37.56..., 126.97..." },
    "kakaoMapKey": { "ok": true, "detail": "설정됨 (지도가 화면에 뜨는지 / 에서 확인)" },
    "cronSecret":  { "ok": true, "detail": "설정됨" }
  }
}
```

- `ok: false` 인 항목의 `detail` 에 원인이 적혀 있습니다. [9. 문제 해결](#9-문제-해결) 참고.
- `dataGoKr` 의 "첫 항목 필드" 는 실제 응답 필드 이름입니다. 데이터 적재 코드(M1)를 만들 때 이 이름을 기준으로 합니다.

Cron 엔드포인트 보호 확인 (`YOUR_CRON_SECRET` 교체):

```bash
curl -i http://localhost:3001/api/cron/sync
```

```bash
curl -i -H "Authorization: Bearer wrong" http://localhost:3001/api/cron/sync
```

✅ **확인**: `/api/health` 가 `"allOk": true`, 두 curl 모두 `401`.

> 올바른 `CRON_SECRET` 으로 호출하면 **실제 수집이 실행**되어 Firestore 쓰기 한도를 씁니다. 로컬에서는 대신 `npm run sync -- --status` (진행 상태 보기) 또는 `npm run sync -- --only 11440` 을 쓰세요.

### 개발용 로컬 스냅샷 (선택)

Firestore 무료 플랜은 하루 읽기 5만 회입니다. 지도 화면을 고치며 새로고침을 반복하면 금방 닿으므로, 개발 중에는 로컬 파일로 지도를 띄울 수 있습니다.

```bash
npm run dev-snapshot -- --sgg 11440
```

data.go.kr 과 카카오 로컬 API로 마포구 60개월치를 받아 건물·거래·지역·월별 통계를 `data/dev/11440.json` 에 저장합니다 (Firestore 사용 안 함, git 제외 폴더). 그다음 `.env.local` 에 한 줄을 넣고 개발 서버를 다시 시작합니다.

```
DEV_DATA_FILE=data/dev/11440.json
```

이 값이 있으면 `/api/tiles/*`, `/api/buildings/*`, `/api/regions/*` 가 Firestore 대신 이 파일을 읽습니다. 운영(production)에서는 무시되고, 줄을 지우면 다시 Firestore를 읽습니다.

---

## 8. Vercel 배포 (GitHub 푸시 → 자동 배포)

공식 문서
- Git 연동: https://vercel.com/docs/git , GitHub: https://vercel.com/docs/git/vercel-for-github
- 환경 변수: https://vercel.com/docs/environment-variables
- Cron Jobs: https://vercel.com/docs/schedules/cron-jobs (요금제별 제한: https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)

### 8-1. 프로젝트 가져오기 (Import)

1. https://vercel.com 에 **GitHub 계정으로 로그인**
2. https://vercel.com/new (대시보드 오른쪽 위 **Add New… → Project**)
3. **Import Git Repository** 목록에 `villapricemap` 이 없으면 **Adjust GitHub App Permissions** 를 눌러 Vercel GitHub App 에 이 저장소 접근 권한을 줍니다.
4. `sirasonea/villapricemap` → **Import**
5. 설정 확인
   - Framework Preset: **Next.js** (자동 감지)
   - Root Directory: `./` (그대로)
   - Build / Output / Install 명령: 기본값 그대로
6. **Environment Variables** 를 펼쳐 다음 단계 값을 넣은 뒤 **Deploy**
   (지금 안 넣고 배포해도 되지만, 지도·API가 동작하지 않습니다. 나중에 넣으면 **재배포** 필요)

### 8-2. 환경 변수 등록

Project → **Settings → Environment Variables**

| 변수 | Production | Preview | Development |
|---|---|---|---|
| `NEXT_PUBLIC_KAKAO_MAP_KEY` | ✔ | ✔ | ✔ |
| `KAKAO_REST_API_KEY` | ✔ | ✔ | ✔ |
| `DATA_GO_KR_API_KEY` | ✔ | ✔ | ✔ |
| `VWORLD_API_KEY` (선택) | ✔ | ✔ | ✔ |
| `FIREBASE_ADMIN_PROJECT_ID` | ✔ | ✔ | ✔ |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | ✔ | ✔ | ✔ |
| `FIREBASE_ADMIN_PRIVATE_KEY` | ✔ | ✔ | ✔ |
| `CRON_SECRET` | ✔ | | |
| `AUTH_SECRET`, `ADMIN_EMAILS`, `*_LOGIN_CLIENT_*` | ✔ | | |
| `NEXT_PUBLIC_FIREBASE_*` (P2) | ✔ | ✔ | ✔ |

- 팁: `.env.local` 내용을 통째로 복사해 입력란에 **붙여넣기** 하면 여러 개가 한 번에 등록됩니다.
- `FIREBASE_ADMIN_PRIVATE_KEY` 는 큰따옴표 없이 `-----BEGIN ... -----END PRIVATE KEY-----\n` 값만 넣습니다. (`\n` 그대로 두거나 실제 줄바꿈으로 넣어도 둘 다 동작)
- 민감한 서버 키는 **Sensitive** 옵션을 켜 두면 등록 후 대시보드에서도 값이 보이지 않습니다.
- ⚠️ 환경 변수를 추가·변경하면 **재배포해야 적용** 됩니다: **Deployments → 최신 배포 ⋯ → Redeploy**
- (선택) Vercel CLI가 있다면 `vercel env pull .env.local` 로 Development 값을 로컬로 받을 수 있습니다. 배포 자체는 CLI로 하지 않고 **항상 GitHub 푸시** 로 합니다.

### 8-3. 배포 확인과 도메인 등록

1. 배포가 끝나면 **Visit** → 운영 주소 확인. 이 프로젝트는 `https://villazip.net` (대표 주소, Vercel Domains 에서 구입, DNS 는 Vercel 이 관리) 과 `https://villapricemap.vercel.app`. `www.villazip.net` 은 `villazip.net` 으로 308 리다이렉트 (Project → Settings → Domains 에서 확인/변경)
2. 이 주소들을 **카카오 JavaScript SDK 도메인** 에 추가 ([5-3](#5-3-javascript-sdk-도메인-등록-필수))
3. 운영 주소에서 지도가 보이는지 확인
   - 미리보기(Preview) 배포 주소(`villapricemap-xxxx.vercel.app`)는 카카오에 등록되지 않아 지도가 뜨지 않습니다. 필요하면 그 주소도 추가하세요.
   - 첫 배포 때 Vercel이 **2단계 인증 설정 안내**와 **이메일 본인 확인(6자리 코드)** 을 요구할 수 있습니다. 둘 다 계정 주인이 직접 처리합니다.

### 8-4. 자동 배포 흐름

```bash
git add -A && git commit -m "feat: ..." && git push origin main
```

- `main` 푸시 → 1~2분 뒤 운영 반영. 진행 상황은 Vercel **Deployments** 탭 또는 GitHub 커밋 옆 상태 아이콘에서 확인.
- 빌드 실패 시 운영은 이전 버전 그대로 유지되고, Deployments 의 빌드 로그에 원인이 표시됩니다. 푸시 전에 `npm run build` 로 미리 확인하면 좋습니다.

### 8-5. Cron 확인

- [`vercel.json`](vercel.json) 에 `/api/cron/sync?slot=1` ~ `slot=6` 이 UTC 17~22시(= **한국 02~07시**) 매일 1회씩 등록되어 있습니다.
  - Hobby(무료) 요금제: 프로젝트당 Cron 100개, **각각 하루 1회**, 지정 시각의 **1시간 안 아무 때나** 실행, 함수 실행은 **최대 300초**. 그래서 하루 6번에 나눠 돌립니다. (문서: https://vercel.com/docs/cron-jobs/usage-and-pricing , https://vercel.com/docs/functions/configuring-functions/duration)
  - 함수 지역은 `icn1`(서울)로 고정했습니다 (`"regions"`). Firestore(서울)와 가깝고, 공공데이터포털이 해외 IP를 막는 경우를 피합니다.
- 한 번 실행될 때마다 (약 200초 안에서):
  1. **갱신**: 적재된 구 중 오늘 아직 갱신하지 않은 구의 최근 3개월 + 이번 달을 다시 받아 신규·정정·해제 거래를 반영
  2. **처음 적재**: 서울 25개 구 → 인천 11개 군·구 → 경기 수원·성남·하남·부천·과천 순으로 다음 구를 12개월씩, 최근 달부터 60개월까지 적재 (하루 `SYNC_BACKFILL_MONTHS_PER_DAY` 개월, 기본 180 = 하루 3개 구. 무료 플랜이던 2026-12-27 까지는 60 = 하루 1개 구)
  - 진행 상태는 Firestore `sync_state` 컬렉션에 저장되고, 로컬에서 `npm run sync -- --status` 로 볼 수 있습니다.
  - 손으로 적재한 구(`npm run ingest`)는 `npm run sync -- --mark-loaded <시군구> --from YYYYMM --to YYYYMM` 로 기록해야 다시 받지 않습니다. 마포구(11440, 202112~202611)는 기록해 두었습니다.
  - 채우는 속도: 하루 3개 구 (모두 48개). 구 하나(60개월)가 쓰기 약 1만 회 / 읽기 약 2만 회라, 하루 무료 사용량(쓰기 2만 / 읽기 5만)을 넘는 만큼은 Blaze 요금이 붙습니다. 비용을 줄이려면 Vercel 환경 변수 `SYNC_BACKFILL_MONTHS_PER_DAY=60` 으로 하루 1개 구로 되돌리세요 (환경 변수 변경 후에는 재배포 필요).
- Project → **Settings → Cron Jobs** 에서 등록 상태 확인 및 **Run** 으로 수동 실행 가능.
- Cron은 **운영(Production) 배포에서만** 실행되고, 실패해도 재시도하지 않습니다. 수집은 몇 번 실행돼도 안전하고, 실패한 구는 다음 실행에서 다시 시도합니다.

✅ **확인**: 운영 주소에서 지도가 보이고, Settings → Cron Jobs 에 `/api/cron/sync?slot=1~6` 이 보인다. `https://<운영주소>/api/health` 는 404 (정상: 개발 전용).

---

## 8-6. 경매 물건 수집 (옥션원, 요청할 때만)

경매검색 탭과 지도의 경매 마커는 [옥션원](https://www.auction1.co.kr) 진행 물건을 모아 Firestore `auction_index` 에 저장한 것입니다. 옥션원은 유료 회원 사이트라 **이 Mac 의 Aside 브라우저에서 소유자가 옥션원에 로그인**한 상태로, AI(Claude Code)가 수집합니다. 자동 실행은 없고, "경매 갱신해줘"라고 요청할 때마다 다시 모읍니다.

> ⚠️ 옥션원 정보를 공개 사이트에 올리는 것은 옥션원 약관(무단 재배포 금지)에 걸릴 수 있습니다. 소유자가 이 위험을 알고 공개하기로 결정했습니다 (2026-12-27).

1. Aside 브라우저에서 옥션원에 로그인 (비밀번호는 소유자가 직접 입력).
2. AI 가 법원별로 검색합니다. 목록 주소 `https://www.auction1.co.kr/auction/ca_list.php` 에 GET 파라미터: `lawsup`(법원), `state=1,2,17,18`(진행물건), `s_class`(물건종류), `scale=100`, `ck_photo=1`, `start`(0, 100, …).
   - 빌라: `s_class=8,32` (다세대(빌라), 다가구(원룸등))
   - 신축용 부지: `s_class=2,32,3,5` (주택, 다가구, 근린주택, 근린시설) + `e_area1=165.3` (대지 50평 이상)
   - 법원: 서울 1010·1110·1210·1310·1410, 인천 1610, 부천지원 1611, 수원 1710, 성남지원 1711 (성남·하남), 안양지원 1715 (과천)
   - 목록 행에는 법원 이름이 없어 법원별로 검색합니다. 숨겨진 가짜 행이 섞일 수 있어 화면에 보이는 행만 읽습니다.
3. 읽은 행을 정리하고 서비스 지역(서울, 인천, 경기 수원·성남·하남·부천·과천)만 남깁니다.
   ```bash
   python3 scripts/auctions-parse.py villa <raw 폴더> data/auctions/villa.json
   python3 scripts/auctions-parse.py rebuild <raw 폴더> data/auctions/rebuild.json
   ```
4. 좌표를 붙여 저장합니다 (이미 좌표가 있는 물건은 다시 찾지 않음).
   ```bash
   npm run auctions:import -- --kind villa --file data/auctions/villa.json
   npm run auctions:import -- --kind rebuild --file data/auctions/rebuild.json
   ```
5. 운영 사이트에는 5분 안에 반영됩니다 (배포 필요 없음).
6. **등기부·임차인현황·권리분석** (물건 상세): 물건마다 상세 페이지 `https://www.auction1.co.kr/auction/ca_view.php?product_id=<id>` 를 열어 표(말소기준권리·배당요구종기일, 임차인현황, 건물/토지/집합건물 등기부, 매각물건명세서 주의사항, 참고사항)를 읽어 JSON 배치 파일로 모은 뒤 저장합니다. 계정 차단을 피하려고 한 건에 약 1.5초씩 천천히 읽습니다 (3,800건 ≈ 1.5시간).
   ```bash
   npm run auctions:details -- --dir <상세 JSON 폴더>
   ```
   - 권리분석은 `src/lib/auctions/analyze.ts` 의 규칙으로 만듭니다: 말소기준권리, 인수되는 등기상 권리, 대항력 있는 임차인(배당요구 없으면 보증금 전액 인수, 했으면 부족분 인수), 특이사항(유치권, 법정지상권, 위반건축물, 대지권미등기, 지분 등) → 권리상 큰 문제 없음 / 주의 필요 / 인수 위험 있음.
   - 개인 이름은 저장할 때 가립니다(김**). 은행·공단·법인·관공서 이름은 그대로 둡니다.
   - 참고용 자동 분석이며 법률 자문이 아닙니다. 화면에도 그렇게 표시합니다.
7. **신축부지 토지 정보** (지목·용도지역·도로폭): 신축부지 물건의 상세 페이지에서 토지이용계획 칸과 감정평가 위치 설명을 읽어 저장합니다. 패널의 "신축 설계 검토"가 이 값으로 몇 세대가 들어가는지 계산합니다.
   ```bash
   npm run auctions:land -- --dir <토지 JSON 폴더>
   ```
   - 옥션원이 "비정상적인 반복 접근" 경고를 띄우면 바로 멈추고 다음 날 더 천천히 이어 받습니다. 수집기는 한 번에 하나만 돌립니다.

## 8-7. 재개발·재건축 구역 갱신 (요청할 때만)

지도의 "정비구역" 레이어는 아래 네 자료를 합쳐 Firestore `redev_index` 에 저장한 것입니다. 자동 갱신은 없습니다. 받은 파일은 모두 `data/redev/` (git 제외)에 둡니다.

| 자료 | 내용 | 파일 | 이용 조건 |
|---|---|---|---|
| [서울 열린데이터광장 OA-20957](https://data.seoul.go.kr/dataList/OA-20957/S/1/datasetView.do) 의제처리구역 | 서울 구역 경계 (SHP, EPSG:5174) | `seoul/zone.shp`, `zone.dbf` | 제한 없음. 법적 효력 없음 |
| [정비사업 정보몽땅](https://cleanup.seoul.go.kr) | 서울 사업별 단계, 날짜, 사업 개요 | `list.json`, `pages/` | 공개 화면을 천천히 읽음 |
| [공공데이터포털 15055212](https://www.data.go.kr/data/15055212/fileData.do) 인천 정비사업 추진현황 | 단계, 면적 (날짜 없음) | `incheon.csv` (CP949 그대로) | 제한 없음 |
| [경기데이터드림 일반 정비사업 추진현황](https://data.gg.go.kr/portal/data/service/selectServicePage.do?infId=S62GFEEN7JMLMA0PH6CF19108891&infSeq=1) | 수원·성남·하남·부천·과천 단계, 일부 날짜 | `gyeonggi.txt` | 사이트에 "상업적 이용 허용, 콘텐츠 변경 불가"로 표시됨 (공공데이터포털 15119846 은 "제한 없음") |

1. 서울 경계 zip 을 받아 안의 `UPIS_C_UQ181.*` 를 `data/redev/seoul/zone.*` 로 저장합니다.
2. 정보몽땅을 받습니다. 한 번에 한 페이지씩 약 2초 간격이라 1~2시간 걸립니다. 다시 실행하면 이어 받고, 새로 받으려면 `pages/` 를 비웁니다. 경고가 나오면 멈추므로 바로 다시 실행하지 않습니다.
   ```bash
   python3 -I scripts/redev-collect.py data/redev
   ```
3. 경기 자료는 명령줄 접속을 막으므로 브라우저 표에서 읽어 `시|단계|유형|구역명|위치|면적|기존세대|신축세대|조합원|구역지정|관리처분|착공|` 형식으로 저장합니다 (날짜는 `YYMMDD`).
4. 정리하고 저장합니다. `--dry` 를 붙이면 저장하지 않고 결과만 보여 줍니다.
   ```bash
   python3 -I scripts/redev-parse.py data/redev
   ```
   ```bash
   npm run redev:import -- --dir data/redev --at 2026-12-31
   ```
5. 운영 사이트에는 1시간쯤 안에 반영됩니다 (배포 필요 없음).

알아 둘 점
- 경계가 없는 사업(구역 지정 전, 인천·경기 전체)은 대표 주소에 점으로 표시합니다. 주소를 못 찾은 곳은 표시하지 않고 실행 결과에 목록으로 나옵니다.
- 경기 자료의 수원 주소는 모두 "원천동 35, 36, 37…"로 잘못 들어 있어 수원시 고시의 지번과 단지 이름으로 대신 찾습니다 (`scripts/redev-import.mts` 의 `SUWON`). "조합설립인가일자" 칸에는 사업시행인가일이 들어 있어 조합·사업시행 날짜는 쓰지 않습니다.
- 남은 기간은 서울에서 각 단계를 마친 사업의 실제 기간으로 계산한 추정입니다 (`src/lib/redev/types.ts` 의 `estimateRedev`).

## 8-8. 개발가설계 자료 연결

개발가설계 메뉴는 아래 두 신청이 없어도 열립니다. 그때는 용도지역, 면적, 기존 건물 값을 손으로 넣습니다 (경매 물건은 옥션원에서 모은 토지 정보가 채워집니다).

1. **건축물대장:** 공공데이터포털에서 [건축HUB 건축물대장정보 서비스](https://www.data.go.kr/data/15134735/openapi.do)를 활용신청합니다. 자동 승인이고, 이미 쓰는 `DATA_GO_KR_API_KEY` 로 호출합니다. 신청 전에는 오류 30이 납니다. (2026-12-31 신청 완료, 활용기간 24개월)
2. **토지이용계획·토지특성·지구단위계획구역:** [브이월드](https://www.vworld.kr) 회원가입 → 인증키 발급 → 서비스 유형 "웹사이트", 서비스 URL `https://villazip.net` → 받은 키를 `VWORLD_API_KEY` 로 넣습니다 (`.env.local` 과 Vercel).
   - 등록한 URL 이 다르면 `VWORLD_DOMAIN` 에 똑같이 적습니다. 다르면 키가 거부됩니다.
   - 개발키는 6개월마다 연장이 필요하고(최대 3회, 만료 전에만), 운영키는 심사(최대 10일)를 거치며 2년입니다. **지금 키는 2026-12-31에 받은 개발키이고 2027-06-30에 만료됩니다.**
   - 브이월드는 해외에서 쓸 수 없습니다. Vercel 함수는 서울(`icn1`)에서 돌아 운영에서도 됩니다 (2026-12-31 확인).
   - 무료 키의 상업적 이용 범위는 안내가 엇갈립니다. 유료 서비스로 바꾸기 전에 브이월드(1661-0115)에 문의하세요.

지구단위계획의 허용 용도와 용적률은 공개 API 로 제공되지 않습니다. 화면은 구역 안인지만 알려주고 고시문 확인을 안내합니다.

---

## 9. 문제 해결

| 증상 | 원인 | 해결 |
|---|---|---|
| 지도 자리에 "SDK를 불러오지 못했습니다" | JS 키 오류 / 도메인 미등록 / 카카오맵 사용 설정 OFF | [5-2](#5-2-키-확인)~[5-4](#5-4-카카오맵-사용-설정-켜기-필수) 재확인. 브라우저 개발자도구 콘솔·네트워크에서 `dapi.kakao.com` 응답 확인 |
| 로컬은 되는데 운영에서 지도만 안 뜸 | 운영 도메인이 JavaScript SDK 도메인에 없음 / Vercel에 `NEXT_PUBLIC_KAKAO_MAP_KEY` 미등록 | 도메인 추가, 변수 등록 후 **재배포** (`NEXT_PUBLIC_` 은 빌드 때 박히므로 재배포 필수) |
| Kakao Local `401` | REST API 키가 아닌 다른 키 사용, 헤더 형식 오류 | `Authorization: KakaoAK <REST API 키>` (KakaoAK 뒤 공백 1칸) |
| data.go.kr `SERVICE_KEY_IS_NOT_REGISTERED_ERROR` (30) | 승인 직후 동기화 전 / Encoding 키를 넣음 | 1~2시간 대기, **Decoding** 키로 교체 |
| data.go.kr `SERVICE_KEY_IS_NULL` / 코드 `20` | 키 누락 / 접근 거부 | `.env.local` 값, 서버 재시작 확인 |
| data.go.kr `NO_OPENAPI_SERVICE_ERROR` (12) | 요청 주소 오타 | API 페이지 상세기능의 요청주소로 `DATA_GO_KR_RH_TRADE_URL` 설정 |
| data.go.kr 코드 `22` | 일일 호출 한도 초과 | 다음 날 재시도, 운영계정 신청 ([4-6](#4-6-호출-한도)) |
| data.go.kr 결과 0건 | 해당 시군구·월에 거래 없음, 최근 달은 신고 전 | 1~2달 전 `DEAL_YMD` 로 시험 |
| Firestore `Failed to parse private key` | `FIREBASE_ADMIN_PRIVATE_KEY` 형식 오류 | 로컬: 큰따옴표로 감싸고 `\n` 유지. 앞뒤 `-----BEGIN/END-----` 포함 확인 |
| Firestore `NOT_FOUND` / `5 NOT_FOUND` | Firestore 데이터베이스를 아직 안 만듦 | [3-2](#3-2-firestore-데이터베이스-만들기) |
| Firestore `PERMISSION_DENIED` (Admin SDK) | 다른 프로젝트의 서비스 계정 키 | `FIREBASE_ADMIN_PROJECT_ID` 와 키의 프로젝트 일치 확인 |
| 환경 변수를 바꿨는데 그대로 | 서버 재시작 / 재배포 안 함 | 로컬: `npm run dev` 재시작. Vercel: Redeploy |
| `npm run dev` 포트 충돌 | 3001 사용 중 | 사용 중인 프로세스 종료: `lsof -i :3001` 확인 |
| Vercel 빌드 실패 `Node.js version` | Node 22 미만 | Project → Settings → General → Node.js Version 을 22.x 이상으로 |

---

## 10. 보안 체크리스트

- [ ] `.env.local`, 서비스 계정 JSON 파일은 **절대 커밋하지 않는다** (`git status` 에 보이면 안 됨)
- [ ] 서버 키(`KAKAO_REST_API_KEY`, `DATA_GO_KR_API_KEY`, `FIREBASE_ADMIN_*`, `CRON_SECRET`)에 `NEXT_PUBLIC_` 를 붙이지 않는다
- [ ] 카카오 JavaScript SDK 도메인에는 내 도메인만 등록한다
- [ ] Firestore 규칙은 기본 전부 거부 (`firestore.rules`) 를 유지한다
- [ ] 저장소가 Public 이라면 커밋 전 `git diff --staged` 로 키가 섞이지 않았는지 확인한다
- [ ] 키가 노출됐다면 즉시 **재발급** 한다
  - 카카오: 플랫폼 키 화면에서 키 재발급
  - 공공데이터포털: 마이페이지에서 인증키 재발급
  - Firebase: 서비스 계정 키 삭제 후 새로 발급 ([3-3](#3-3-서비스-계정-키-발급-서버용-admin-sdk))
  - 재발급 후 `.env.local` 과 Vercel 환경 변수 모두 교체 → 재배포

---

## 11. 로그인 · 회원 관리

회원만 쓸 수 있습니다. 가입하면 3일(72시간) 동안 바로 쓰고, 그 뒤에는 관리자가 승인한 회원만 씁니다. 관리 화면은 `/admin` 입니다.

⚠️ **아래 값을 Vercel 에 넣기 전에 배포하지 마세요.** 관리자도 들어갈 수 없게 됩니다. 최소한 `AUTH_SECRET`, `ADMIN_EMAILS`, 구글 키 2개가 있어야 합니다.

| 변수 | 값 |
|---|---|
| `AUTH_SECRET` | `openssl rand -hex 32` 결과. 로컬과 운영에 서로 다른 값을 쓴다 |
| `ADMIN_EMAILS` | 관리자 이메일 (쉼표로 여러 개). 구글이나 카카오가 인증한 이메일만 인정 |
| `GOOGLE_LOGIN_CLIENT_ID` / `_SECRET` | 11-1 |
| `KAKAO_LOGIN_CLIENT_ID` / `_SECRET` | 11-2 (빌라잡이 앱의 REST API 키와 시크릿. ID 를 비우면 지도용 `KAKAO_REST_API_KEY` 가 쓰여 시크릿과 맞지 않음) |
| `NAVER_LOGIN_CLIENT_ID` / `_SECRET` | 11-3 |

세 곳 모두 콜백(리디렉션) 주소를 등록합니다. `{제공자}` 는 `google`, `kakao`, `naver` 입니다. 도메인을 바꾸면 새 주소도 추가합니다.
- `http://localhost:3001/api/auth/{제공자}/callback`
- `https://villazip.net/api/auth/{제공자}/callback`

### 11-1. 구글
1. https://console.cloud.google.com/auth/overview?project=villapricemap 에서 앱 이름과 지원 이메일을 넣고 대상은 **외부** 로 만듭니다.
2. **클라이언트 → 클라이언트 만들기 → 웹 애플리케이션**, "승인된 리디렉션 URI" 에 위 주소 2개를 넣고 ID 와 보안 비밀번호를 복사합니다.
3. **대상 → 앱 게시** 를 누릅니다. 게시하지 않으면 등록한 테스트 사용자만 로그인됩니다.
4. 카카오톡 안에서 연 화면에서는 구글이 로그인을 막습니다. 일반 브라우저로 열거나 카카오·네이버로 로그인합니다.

### 11-2. 카카오
1. https://developers.kakao.com/console/app 에서 **빌라잡이** 앱(ID 1703267, 지도에 쓰는 "실거래가 지도" 앱과 다름) → **카카오 로그인 → 사용 설정 ON**. 앱을 바꾸면 회원 번호가 달라져 카카오 회원이 모두 새로 가입하게 되므로 바꾸지 않습니다.
2. **앱 → 플랫폼 키 → REST API 키** 에서 카카오 로그인 리다이렉트 URI 2개를 등록하고, REST API 키와 카카오 로그인용 클라이언트 시크릿을 복사합니다.
3. **카카오 로그인 → 동의항목**: 닉네임을 켭니다. 이메일은 비즈 앱에서만 받을 수 있으며 없어도 로그인됩니다.

### 11-3. 네이버
1. https://developers.naver.com/apps/#/register → 사용 API **네이버 로그인**, 이름과 이메일 선택
2. 환경 **PC 웹**, 서비스 URL `https://villazip.net`, Callback URL 2개를 넣고 Client ID 와 Secret 을 복사합니다.
3. 검수 전에는 등록한 멤버만 로그인됩니다. 다른 사람도 쓰려면 **네이버 로그인 검수** 를 신청합니다.

✅ **확인**: 키를 넣고 `npm run dev` 재시작 → 관리자 이메일의 구글 계정으로 로그인 → 상단에 **회원 관리** 가 보인다.

---

## 다음 단계

설정이 끝나면 PRD 마일스톤 **M1 (데이터)** 로 넘어갑니다: 법정동코드 적재 → 실거래가 수집 스크립트 → 지오코딩 → 서울 1개 구 시범 적재. ([PRD.md 8장](PRD.md#8-마일스톤))
