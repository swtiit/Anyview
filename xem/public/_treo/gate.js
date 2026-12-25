// Password screen: hash in the browser (PBKDF2 is too slow for the worker's 10 ms CPU budget), send only the result.
(() => {
  const t = (vi, en) => (document.documentElement.lang === "en" ? en : vi);
  const form = document.getElementById("gf");
  const input = document.getElementById("gpw"), err = document.getElementById("gErr"), btn = document.getElementById("gBtn");
  const { id, salt, iter } = form.dataset;
  const alertIcon = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>';

  const fail = (msg) => {
    err.innerHTML = alertIcon;
    const s = document.createElement("span"); s.textContent = msg; err.append(s);
    err.hidden = false; input.setAttribute("aria-invalid", "true"); input.select();
  };
  async function proofOf(pw) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
    const saltBytes = Uint8Array.from(atob(salt), (c) => c.charCodeAt(0));
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: Number(iter) }, key, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }

  document.querySelector(".pw .toggle").addEventListener("click", (e) => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    e.currentTarget.textContent = show ? t("Ẩn", "Hide") : t("Hiện", "Show");
    e.currentTarget.setAttribute("aria-pressed", show);
    input.focus();
  });
  const caps = (e) => { document.getElementById("gCaps").hidden = !e.getModifierState?.("CapsLock"); };
  input.addEventListener("keydown", caps);
  input.addEventListener("keyup", caps);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!input.value) return fail(t("Nhập mật khẩu để xem trang.", "Enter the password to see the page."));
    btn.disabled = true; btn.textContent = t("Đang kiểm tra…", "Checking…");
    try {
      const res = await fetch(`/${id}/mat-khau`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ proof: await proofOf(input.value) }) });
      if (res.ok) return location.reload();
      const data = await res.json().catch(() => ({}));
      fail(data.error || t("Chưa kiểm tra được mật khẩu. Thử lại sau.", "Couldn't check the password. Try again in a moment."));
    } catch {
      fail(t("Không kết nối được. Kiểm tra mạng rồi thử lại.", "Can't connect. Check your network and try again."));
    }
    btn.disabled = false; btn.textContent = t("Xem trang", "View page");
  });
})();
