import { useEffect, useState } from "react";

// Follows the system light/dark setting and mirrors it on <html class="dark"> for Tailwind's dark variant.
const query = () => window.matchMedia("(prefers-color-scheme: dark)");
export function syncColorScheme() {
  const apply = () => document.documentElement.classList.toggle("dark", query().matches);
  apply();
  query().addEventListener("change", apply);
}
export function useColorScheme(): "light" | "dark" {
  const [dark, setDark] = useState(() => query().matches);
  useEffect(() => {
    const q = query();
    const f = () => setDark(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  return dark ? "dark" : "light";
}
