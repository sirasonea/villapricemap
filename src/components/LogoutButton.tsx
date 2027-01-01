"use client";

import type { ReactNode } from "react";

export default function LogoutButton({ className = "text-ink-500 hover:text-ink-900", children = "로그아웃" }: { className?: string; children?: ReactNode }) {
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.reload();
  };
  return (
    <button type="button" onClick={logout} className={className}>
      {children}
    </button>
  );
}
