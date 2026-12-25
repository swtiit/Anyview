import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/lib/me";

// Each area downloads on its own: the front page stays light, and only the owner ever gets the admin area with its charts.
const pages = () => import("@/pages/MyPages");
if (/^\/(trang\/|$)/.test(location.pathname)) pages(); // without waiting to hear who is signed in
const MyPages = lazy(pages);
const Landing = lazy(() => import("@/pages/Landing"));
const Connect = lazy(() => import("@/pages/Connect"));
const AdminLayout = lazy(() => import("@/pages/admin/AdminLayout"));
const Overview = lazy(() => import("@/pages/admin/Overview"));
const AdminPages = lazy(() => import("@/pages/admin/AdminPages"));
const Users = lazy(() => import("@/pages/admin/Users"));
const UserDetail = lazy(() => import("@/pages/admin/UserDetail"));
const Reports = lazy(() => import("@/pages/admin/Reports"));
const Audit = lazy(() => import("@/pages/admin/Audit"));
const Loading = () => <div className="grid h-full place-items-center" aria-busy="true"><Skeleton className="h-5 w-20" /></div>;

export default function App() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isError) return <Suspense fallback={<Loading />}><Landing error={me.error instanceof Error ? me.error.message : undefined} /></Suspense>;
  if (!me.data) return <Suspense fallback={<Loading />}><Landing /></Suspense>;
  const owner = me.data.user.role === "owner";
  return (
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route element={<MyPages me={me.data} />}><Route index element={null} /><Route path="trang/:id" element={null} /></Route>
      <Route path="gioi-thieu" element={<Landing signedIn />} />
      <Route path="ket-noi" element={<Connect me={me.data} />} />
      {owner && (
        <Route path="/quan-tri" element={<AdminLayout me={me.data} />}>
          <Route index element={<Overview />} />
          <Route path="bao-cao" element={<Reports />} />
          <Route path="trang" element={<AdminPages viewOrigin={me.data.viewOrigin} />} />
          <Route path="tai-khoan" element={<Users />} />
          <Route path="tai-khoan/:id" element={<UserDetail viewOrigin={me.data.viewOrigin} />} />
          <Route path="nhat-ky" element={<Audit />} />
        </Route>
      )}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
