import Link from "next/link";
import Icon from "./icons";
import LogoutButton from "./LogoutButton";
import { PROVIDER_LABEL, type Member, type Provider } from "@/lib/auth/types";

const STYLE: Record<Provider, string> = {
  kakao: "bg-[#FEE500] text-black/85 hover:brightness-95",
  naver: "bg-[#03A94D] text-white hover:brightness-95",
  google: "border-2 border-ink-200 bg-white text-ink-800 hover:bg-ink-50",
};
const LOGIN_ERROR: Record<string, string> = {
  cancelled: "로그인을 취소했습니다.",
  expired: "로그인 시간이 지났습니다. 다시 시도해 주세요.",
  failed: "로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.",
};

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-ink-700 p-4">
      <div className="w-full max-w-sm">
        <div className="overflow-hidden rounded-3xl bg-white">
          <div className="flex h-24 items-center justify-center bg-mint-400 text-ink-900"><Icon name="home" className="h-14 w-14" /></div>
          <div className="p-7">{children}</div>
        </div>
        <p className="mt-4 text-center text-xs text-white">
          <Link href="/privacy" prefetch={false} className="underline">개인정보처리방침</Link>
        </p>
      </div>
    </div>
  );
}

export function LoginScreen({ providers, error }: { providers: Provider[]; error?: string }) {
  return (
    <Card>
      <h1 className="text-xl font-bold text-ink-900">빌라 실거래가 지도</h1>
      <p className="mt-2 text-sm text-ink-600">
        회원 전용 서비스입니다. 가입하면 3일 동안 바로 쓸 수 있고, 그 뒤에는 관리자 승인이 필요합니다.
      </p>
      {error && LOGIN_ERROR[error] && (
        <p role="alert" className="mt-4 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{LOGIN_ERROR[error]}</p>
      )}
      <div className="mt-6 space-y-2.5">
        {providers.map((p) => (
          // A full page load on purpose: the route redirects to the provider's site.
          <a key={p} href={`/api/auth/${p}/login`} className={`block rounded-full px-4 py-3 text-center text-sm font-bold ${STYLE[p]}`}>
            {PROVIDER_LABEL[p]}로 시작하기
          </a>
        ))}
        {!providers.length && <p className="text-sm text-coral-700">로그인 설정이 아직 끝나지 않았습니다.</p>}
      </div>
      <p className="mt-5 text-xs text-ink-500">로그인하면 개인정보처리방침에 따라 이름(별명)과 이메일을 저장합니다. 만 14세 이상만 가입할 수 있습니다.</p>
    </Card>
  );
}

export function BlockedScreen({ member, access }: { member: Member; access: "expired" | "removed" }) {
  return (
    <Card>
      <h1 className="text-xl font-bold text-ink-900">
        {access === "expired" ? "관리자 승인을 기다리고 있습니다" : "이용할 수 없는 계정입니다"}
      </h1>
      <p className="mt-3 text-sm text-ink-600">
        {access === "expired"
          ? "3일 체험 기간이 끝났습니다. 관리자가 승인하면 다시 쓸 수 있습니다."
          : "관리자가 이 계정의 이용을 중지했습니다."}
      </p>
      <p className="mt-4 rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
        {member.name} · {PROVIDER_LABEL[member.provider]}
        {member.email && <span className="block break-all text-ink-500">{member.email}</span>}
      </p>
      <div className="mt-5 flex justify-between text-sm">
        <Link href="/" prefetch={false} className="font-medium text-ink-900 underline">다시 확인</Link>
        <LogoutButton />
      </div>
    </Card>
  );
}
