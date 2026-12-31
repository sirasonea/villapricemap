"use client";

import { apiFetch } from "@/lib/apiFetch";
import { useQuery } from "@tanstack/react-query";
import type { RedevData } from "@/lib/redev/types";

export function useRedev(enabled = true) {
  return useQuery({
    queryKey: ["redev"],
    enabled,
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<RedevData> => {
      const res = await apiFetch("/api/redev");
      if (!res.ok) throw new Error(`재개발 구역을 불러오지 못했습니다 (${res.status})`);
      return res.json();
    },
  });
}
