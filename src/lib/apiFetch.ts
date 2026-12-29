/**
 * fetch for members-only API routes. When the server says the login or the trial has ended,
 * reload once so the page shows the login or waiting screen instead of errors.
 */
export async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (res.status === 401 || res.status === 403) {
    const last = Number(sessionStorage.getItem("vm.reloadedAt") ?? 0);
    if (Date.now() - last > 60_000) {
      sessionStorage.setItem("vm.reloadedAt", String(Date.now()));
      window.location.reload();
    }
  }
  return res;
}
