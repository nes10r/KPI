/** Demo build (VITE_DEMO=1): the API is emulated in the browser, no server needed. */
export const DEMO = import.meta.env.VITE_DEMO === "1";

/** fetch() for /api URLs — routed to the in-browser demo backend in the demo build. */
export async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  if (DEMO) return (await import("@/demo/backend")).demoFetch(url, init);
  return fetch(url, init);
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
  }
  let res: Response;
  try {
    res = await apiFetch(url, init);
  } catch {
    throw new ApiError(0, "Serverlə əlaqə yoxdur. İnternet bağlantısını yoxlayın.");
  }
  if (res.status === 401 && !url.startsWith("/api/auth/login")) {
    window.dispatchEvent(new CustomEvent("kpi:unauthorized"));
  }
  if (!res.ok) {
    let msg: string | null = null;
    try { msg = (await res.json()).error ?? null; } catch { /* not our API */ }
    // A non-JSON error means the request never reached the KPI API (static host / missing proxy)
    if (!msg) msg = ["localhost", "127.0.0.1"].includes(location.hostname)
      ? "API serverinə qoşulmaq mümkün olmadı. Tətbiqi “npm run dev” ilə işə salıb http://localhost:5173 ünvanından açın."
      : "Server cavab vermir. Bir az sonra yenidən cəhd edin və ya sistem administratoru ilə əlaqə saxlayın.";
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>("PUT", url, body ?? {}),
  del: <T>(url: string) => request<T>("DELETE", url),
};

/** Triggers a file download from an API URL, surfacing server errors. */
export async function download(url: string) {
  if (DEMO && /\/export\.pdf/.test(url)) return printReport(url);
  const res = await apiFetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    let msg = "Fayl hazırlanmadı.";
    try { msg = (await res.json()).error ?? msg; } catch { /* ignore */ }
    throw new ApiError(res.status, msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
  const name = m ? decodeURIComponent(m[1]) : "fayl";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Demo build has no PDF renderer: open the printable report, where the browser saves it as PDF. */
function printReport(url: string) {
  const u = new URL(url, location.origin);
  const year = /\/calculations\/(\d+)\//.exec(u.pathname)?.[1];
  const user = u.searchParams.get("user");
  if (location.pathname === `/report/${year}`) { window.print(); return; }
  window.open(`/report/${year}?print=1${user ? `&user=${user}` : ""}`, "_blank");
}
