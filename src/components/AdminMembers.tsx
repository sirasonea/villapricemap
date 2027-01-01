"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { PROVIDER_LABEL, accessOf, remaining, type Access, type MemberRow } from "@/lib/auth/types";
import Icon from "./icons";
import LogoutButton from "./LogoutButton";

const LABEL: Record<Access, string> = { admin: "관리자", approved: "승인됨", trial: "체험 중", expired: "승인 대기", removed: "퇴출" };
const STYLE: Record<Access, string> = {
  admin: "bg-ink-700 text-white",
  approved: "bg-mint-50 text-mint-700",
  trial: "bg-teal-50 text-teal-700",
  expired: "bg-sun-50 text-sun-800",
  removed: "bg-coral-50 text-coral-700",
};
const FILTERS = ["all", "trial", "expired", "approved", "removed"] as const;
type Filter = (typeof FILTERS)[number];

const day = (ms: number) =>
  new Date(ms).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });

/** 관리자 화면: 회원 목록, 승인, 퇴출, 복구, 완전 삭제. */
export default function AdminMembers() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const { data, isPending, error, dataUpdatedAt } = useQuery({
    queryKey: ["adminMembers"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<MemberRow[]> => {
      const res = await apiFetch("/api/admin/users");
      if (!res.ok) throw new Error(`회원 목록을 불러오지 못했습니다 (${res.status})`);
      return (await res.json()).members;
    },
  });
  const change = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "removed" | "deleted" }) => {
      const res = await apiFetch(
        `/api/admin/users/${id}`,
        status === "deleted"
          ? { method: "DELETE" }
          : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) },
      );
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `변경하지 못했습니다 (${res.status})`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["adminMembers"] }),
  });

  const rows = (data ?? []).map((m) => ({ ...m, access: accessOf(m, m.isAdmin, dataUpdatedAt) }));
  const count = (f: Filter) => (f === "all" ? rows.length : rows.filter((r) => r.access === f).length);
  const q = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) => (filter === "all" || r.access === filter) && (!q || `${r.name} ${r.email ?? ""}`.toLowerCase().includes(q)),
  );
  const remove = (r: MemberRow) => {
    if (window.confirm(`${r.name} 님을 퇴출할까요? 바로 이용이 막히며, 나중에 복구할 수 있습니다.`)) {
      change.mutate({ id: r.id, status: "removed" });
    }
  };
  const erase = (r: MemberRow) => {
    const text = `${r.name} 님의 회원 정보를 완전히 삭제할까요?\n\n되돌릴 수 없습니다. 같은 계정으로 다시 가입하면 3일 체험이 새로 시작됩니다. 이용만 막으려면 "퇴출"을 쓰세요.`;
    if (window.confirm(text)) change.mutate({ id: r.id, status: "deleted" });
  };
  const btn = "rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-50";

  return (
    <main className="min-h-dvh">
      <header className="flex items-center justify-between gap-4 bg-ink-700 px-4 py-4 text-white sm:px-6">
        <h1 className="flex items-center gap-2 text-xl font-bold"><Icon name="members" className="h-7 w-7" />회원 관리</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/" className="hover:underline">지도로 돌아가기</Link>
          <LogoutButton className="hover:underline" />
        </div>
      </header>
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-full border-2 border-ink-700 px-3 py-1 text-sm font-bold ${filter === f ? "bg-ink-700 text-white" : "bg-white text-ink-700 hover:bg-ink-100"}`}
          >
            {f === "all" ? "전체" : LABEL[f]} {count(f)}
          </button>
        ))}
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="이름·이메일 검색"
          aria-label="이름·이메일 검색"
          className="min-w-40 flex-1 rounded-full border-2 border-ink-200 bg-white px-4 py-1 text-sm"
        />
      </div>
      {(error || change.error) && (
        <p role="alert" className="mt-4 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{(change.error ?? error)!.message}</p>
      )}
      {isPending && <p className="mt-6 text-sm text-ink-500">불러오는 중…</p>}
      {data && !shown.length && <p className="mt-6 text-sm text-ink-500">해당하는 회원이 없습니다.</p>}
      <ul className={`card mt-4 divide-y divide-ink-200 px-4 ${shown.length ? "" : "hidden"}`}>
        {shown.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex items-center gap-2 font-medium text-ink-900">
                <span className="truncate">{r.name}</span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${STYLE[r.access]}`}>{LABEL[r.access]}</span>
              </p>
              <p className="break-all text-sm text-ink-500">
                {PROVIDER_LABEL[r.provider]} · {r.email ?? "이메일 없음"}
              </p>
            </div>
            <p className="basis-48 text-xs text-ink-500">
              가입 {day(r.createdAt)}
              <br />
              최근 로그인 {day(r.lastLoginAt)}
              {r.access === "trial" && (
                <span className="block text-teal-700">체험 {remaining(r.trialEndsAt - dataUpdatedAt)} 남음</span>
              )}
            </p>
            <div className="flex w-44 gap-1 sm:justify-end">
              {(r.access === "trial" || r.access === "expired" || r.access === "removed") && (
                <button
                  type="button"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ id: r.id, status: "approved" })}
                  className={`${btn} bg-mint-400 text-ink-900`}
                >
                  {r.access === "removed" ? "복구" : "승인"}
                </button>
              )}
              {r.access !== "admin" && r.access !== "removed" && (
                <button type="button" disabled={change.isPending} onClick={() => remove(r)} className={`${btn} border-2 border-coral-400 text-coral-700`}>
                  퇴출
                </button>
              )}
              {r.access !== "admin" && (
                <button
                  type="button"
                  disabled={change.isPending}
                  onClick={() => erase(r)}
                  aria-label={`${r.name} 회원 정보 완전 삭제`}
                  className={`${btn} text-ink-500 hover:bg-ink-100 hover:text-coral-700`}
                >
                  삭제
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      </div>
    </main>
  );
}
