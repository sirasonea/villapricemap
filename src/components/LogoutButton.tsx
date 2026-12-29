"use client";

export default function LogoutButton({ className = "" }: { className?: string }) {
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.reload();
  };
  return (
    <button type="button" onClick={logout} className={`text-zinc-500 hover:text-zinc-900 ${className}`}>
      로그아웃
    </button>
  );
}
