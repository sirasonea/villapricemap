"use client";

import { useCallback, useEffect, useState } from "react";

/** 개별 거래 가격 표시 방식: 평당가 | 전체가격. 선택은 브라우저에 저장된다. */
export type PriceMode = "ppp" | "total";
const KEY = "villapricemap.priceMode";

export function usePriceMode(): [PriceMode, (m: PriceMode) => void] {
  const [mode, setModeState] = useState<PriceMode>("ppp");

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    // Restoring a saved preference after mount (localStorage is not available during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "ppp" || saved === "total") setModeState(saved);
  }, []);

  const setMode = useCallback((m: PriceMode) => {
    setModeState(m);
    localStorage.setItem(KEY, m);
  }, []);

  return [mode, setMode];
}
