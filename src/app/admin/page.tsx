import { redirect } from "next/navigation";
import { Suspense } from "react";
import AdminMembers from "@/components/AdminMembers";
import { getViewer } from "@/lib/auth/session";

async function Gate() {
  const viewer = await getViewer(true);
  if (viewer?.access !== "admin") redirect("/");
  return <AdminMembers />;
}

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-zinc-500">불러오는 중…</p>}>
      <Gate />
    </Suspense>
  );
}
