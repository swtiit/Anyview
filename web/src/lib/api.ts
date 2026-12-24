// Every call carries x-treo: the worker refuses writes without it, so a link or form on another site can't act as you.
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T = unknown>(path: string, opts: { method?: string; json?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers: { "x-treo": "1", ...(opts.json !== undefined ? { "content-type": "application/json" } : {}) },
      body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
    });
  } catch {
    throw new ApiError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || `Máy chủ trả lỗi ${res.status}. Thử lại sau.`, res.status);
  return data as T;
}

// One version of a page: the one in use, or (`old`) one kept from before. When the page has meanwhile been replaced
// somewhere else, STALE goes out so that the list is fetched again.
export const STALE = "treo:stale";
export async function pageSource(id: string, version: number, old = false): Promise<string> {
  const res = await fetch(`/api/pages/${id}/${old ? `versions/${version}/html` : `html?v=${version}`}`, { credentials: "same-origin" });
  if (res.status === 409) dispatchEvent(new Event(STALE));
  if (!res.ok) throw new ApiError(res.status === 401 ? "Phiên đăng nhập đã hết." : old && res.status === 404 ? "Bản này không còn được giữ." : "Chưa tải được nội dung trang.", res.status);
  return res.text();
}

// XHR rather than fetch: only XHR reports upload progress.
export function sendHtml(method: "POST" | "PUT", url: string, html: string, meta: unknown, onProgress: (p: number) => void) {
  const xhr = new XMLHttpRequest();
  const done = new Promise<{ status: number; data: any }>((resolve) => {
    xhr.open(method, url);
    xhr.setRequestHeader("x-treo", "1");
    xhr.setRequestHeader("content-type", "text/html; charset=utf-8");
    xhr.setRequestHeader("x-meta", encodeURIComponent(JSON.stringify(meta)));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => { let data = null; try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ } resolve({ status: xhr.status, data }); };
    xhr.onerror = () => resolve({ status: 0, data: null });
    xhr.onabort = () => resolve({ status: -1, data: null });
    xhr.send(new Blob([html], { type: "text/html; charset=utf-8" }));
  });
  return { abort: () => xhr.abort(), done };
}
