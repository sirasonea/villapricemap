import type { Metadata } from "next";
import Link from "next/link";

/* Public page: anyone can read it without logging in (Google also checks it for the login app).
 * Keep it in step with what src/lib/auth stores (Member in types.ts, cookies in session.ts). */

const OPERATOR = { name: "Kenny Yoo", email: "sirasonea@gmail.com" };
const EFFECTIVE = "2026년 12월 29일";

export const metadata: Metadata = {
  title: "개인정보처리방침 | 빌라 실거래가 지도",
  description: "빌라 실거래가 지도의 개인정보처리방침",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-base font-bold text-ink-900">{title}</h2>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

const List = ({ items }: { items: React.ReactNode[] }) => (
  <ul className="list-disc space-y-1 pl-5">{items.map((it, i) => <li key={i}>{it}</li>)}</ul>
);

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-ink-50 px-3 py-6">
      <article className="card mx-auto max-w-2xl px-5 py-8 sm:px-8 text-sm leading-6 text-ink-700">
        <Link href="/" prefetch={false} className="text-ink-500 underline">빌라 실거래가 지도</Link>
        <h1 className="mt-3 text-2xl font-bold text-ink-900">개인정보처리방침</h1>
        <p className="mt-3">
          빌라 실거래가 지도(이하 &ldquo;서비스&rdquo;)는 회원 관리에 필요한 최소한의 개인정보만 처리하며,
          개인정보 보호법을 지킵니다.
        </p>

        <Section title="1. 처리하는 개인정보">
          <p>카카오, 네이버, 구글 계정으로 로그인하면 다음 정보를 저장합니다.</p>
          <List items={[
            "이름(별명)",
            "이메일 주소와 이메일 인증 여부 (로그인한 곳에서 제공한 경우)",
            "로그인한 곳(카카오·네이버·구글)과, 계정 고유번호를 알아볼 수 없게 바꾼 회원 번호",
            "가입 일시, 최근 로그인 일시, 이용 승인 상태와 변경 일시",
          ]} />
          <p>비밀번호, 프로필 사진, 연락처 목록은 저장하지 않습니다. 로그인할 때 받은 접근 토큰도 저장하지 않습니다.</p>
          <p>서버 운영 과정에서 접속 기록(IP 주소, 브라우저 정보 등)이 자동으로 생성될 수 있습니다.</p>
        </Section>

        <Section title="2. 이용 목적">
          <List items={[
            "회원 확인과 로그인 유지",
            "3일 체험 기간 계산, 이용 승인과 중지 등 회원 관리",
            "문의 응대와 부정 이용 방지",
          ]} />
          <p>
            구글 계정에서 받은 정보는 위 목적에만 쓰며, 광고에 쓰거나 판매하지 않습니다. 구글 API에서 받은 정보의 이용은{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" className="underline" rel="noreferrer">
              Google API 서비스 사용자 데이터 정책
            </a>
            을 따릅니다.
          </p>
        </Section>

        <Section title="3. 보유 기간과 파기">
          <p>회원 정보는 회원으로 이용하는 동안 보관하고, 회원이 삭제를 요청하면 지체 없이 되살릴 수 없게 삭제합니다.</p>
          <p>
            이용이 중지된 계정의 정보는 체험 기간을 되풀이해 쓰는 것을 막기 위해 서비스 운영 기간 동안 보관합니다.
            법령에 따라 보관해야 하는 정보는 그 기간 동안 보관합니다.
          </p>
        </Section>

        <Section title="4. 제3자 제공">
          <p>회원의 개인정보를 다른 사람이나 회사에 제공하지 않습니다. 법령에 따른 요구가 있는 경우는 예외입니다.</p>
        </Section>

        <Section title="5. 처리 위탁과 국외 처리">
          <p>서비스 운영을 위해 다음 업체의 시스템을 이용합니다.</p>
          <List items={[
            "Google LLC (미국): 회원 정보 데이터베이스(Firebase Firestore). 데이터는 서울 리전에 저장합니다.",
            "Vercel Inc. (미국): 웹사이트와 서버 운영. 접속할 때 네트워크를 통해 접속 기록이 처리되며, 이 업체의 보관 기간을 따릅니다.",
          ]} />
          <p>국외 처리를 원하지 않으면 가입하지 않거나 아래 연락처로 삭제를 요청할 수 있습니다. 이 경우 서비스를 이용할 수 없습니다.</p>
          <p>지도는 카카오맵으로 표시하므로, 지도를 볼 때 이용자의 브라우저가 카카오 서버에 직접 접속합니다.</p>
        </Section>

        <Section title="6. 쿠키와 브라우저 저장소">
          <List items={[
            "로그인 유지 쿠키: 최대 30일. 로그아웃하면 삭제됩니다.",
            "로그인 확인용 임시 쿠키: 최대 10분",
            "가격 표시 방식 등 화면 설정: 이용자의 브라우저에만 저장",
          ]} />
          <p>광고나 방문 분석용 쿠키는 쓰지 않습니다. 브라우저 설정에서 쿠키를 막을 수 있지만, 그러면 로그인할 수 없습니다.</p>
        </Section>

        <Section title="7. 이용자의 권리">
          <p>
            회원은 언제든지 자신의 개인정보를 열람, 정정, 삭제하거나 처리를 멈추도록 요청하고 동의를 철회할 수 있습니다.
            아래 이메일로 요청하면 본인 확인 뒤 처리합니다. 로그인한 카카오, 네이버, 구글의 계정 설정에서도 연결을 끊을 수 있습니다.
          </p>
          <p>만 14세 미만은 가입할 수 없습니다.</p>
        </Section>

        <Section title="8. 안전성 확보 조치">
          <List items={[
            "모든 통신의 암호화(HTTPS)",
            "회원 정보는 관리자만 볼 수 있도록 접근 제한",
            "데이터베이스에 대한 외부 직접 접근 차단",
          ]} />
        </Section>

        <Section title="9. 개인정보 보호책임자">
          <p>
            이름: {OPERATOR.name}
            <br />
            이메일: <a href={`mailto:${OPERATOR.email}`} className="underline">{OPERATOR.email}</a>
          </p>
          <p>침해 신고나 상담은 다음 기관에도 할 수 있습니다.</p>
          <List items={[
            "개인정보침해신고센터: 118 (privacy.kisa.or.kr)",
            "개인정보분쟁조정위원회: 1833-6972 (www.kopico.go.kr)",
            "대검찰청: 1301, 경찰청: 182",
          ]} />
        </Section>

        <Section title="10. 변경 안내">
          <p>내용이 바뀌면 이 페이지에 알립니다.</p>
          <p>시행일: {EFFECTIVE}</p>
        </Section>
      </article>
    </main>
  );
}
