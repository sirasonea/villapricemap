"use client";

import Script from "next/script";
import { useRef, useState } from "react";

const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;
// 서울시청
const DEFAULT_CENTER = { lat: 37.5666, lng: 126.9784 };

export default function KakaoMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const [error, setError] = useState<string | null>(
    KAKAO_KEY ? null : "NEXT_PUBLIC_KAKAO_MAP_KEY 가 설정되지 않았습니다. SETUP.md 를 참고하세요.",
  );

  function initMap() {
    window.kakao.maps.load(() => {
      if (!containerRef.current || mapRef.current) return;
      mapRef.current = new window.kakao.maps.Map(containerRef.current, {
        center: new window.kakao.maps.LatLng(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng),
        level: 5,
      });
    });
  }

  return (
    <>
      {KAKAO_KEY && (
        <Script
          src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_KEY}&autoload=false&libraries=services,clusterer`}
          strategy="afterInteractive"
          onReady={initMap}
          onError={() =>
            setError(
              "카카오맵 SDK를 불러오지 못했습니다. JavaScript 키, JavaScript SDK 도메인 등록, 카카오맵 사용 설정(ON)을 확인하세요.",
            )
          }
        />
      )}
      <div ref={containerRef} className="h-full w-full" />
      {error && (
        <div className="absolute inset-x-4 top-4 rounded-md bg-red-50 p-3 text-sm text-red-700 shadow">
          {error}
        </div>
      )}
    </>
  );
}
