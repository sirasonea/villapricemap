import "server-only";

/** Read a required server-side environment variable, with a hint pointing at SETUP.md. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`환경 변수 ${name} 가 비어 있습니다. .env.local(로컬) 또는 Vercel 환경 변수를 확인하세요. (SETUP.md 참고)`);
  }
  return value;
}
