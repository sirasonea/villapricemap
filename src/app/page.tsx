import { Suspense } from "react";
import AppTabs from "@/components/AppTabs";
import { BlockedScreen, LoginScreen } from "@/components/AuthScreens";
import { isConfigured } from "@/lib/auth/oauth";
import { getViewer } from "@/lib/auth/session";
import { PROVIDERS, remaining } from "@/lib/auth/types";

/** Login screen, waiting screen or the app. The data API routes check the member again themselves. */
async function Gate({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { login } = await searchParams;
  const viewer = await getViewer(true);
  if (!viewer) {
    return <LoginScreen providers={PROVIDERS.filter(isConfigured)} error={typeof login === "string" ? login : undefined} />;
  }
  const { member, access, trialLeftMs } = viewer;
  if (access === "expired" || access === "removed") return <BlockedScreen member={member} access={access} />;
  return (
    <AppTabs
      name={member.name}
      isAdmin={access === "admin"}
      trialLeft={access === "trial" ? remaining(trialLeftMs) : null}
    />
  );
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="h-dvh w-full overflow-y-auto">
      <Suspense fallback={<p className="p-6 text-sm text-zinc-500">불러오는 중…</p>}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
