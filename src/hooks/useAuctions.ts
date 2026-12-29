"use client";

import { apiFetch } from "@/lib/apiFetch";
import { useQuery } from "@tanstack/react-query";
import type { AuctionKind, AuctionList } from "@/lib/auctions/types";

export function useAuctions(kind: AuctionKind, enabled = true) {
  return useQuery({
    queryKey: ["auctions", kind],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<AuctionList> => {
      const res = await apiFetch(`/api/auctions?kind=${kind}`);
      if (!res.ok) throw new Error(`경매 물건을 불러오지 못했습니다 (${res.status})`);
      return res.json();
    },
  });
}
