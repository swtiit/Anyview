import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/lib/me";
import SignIn from "@/pages/SignIn";
import MyPages from "@/pages/MyPages";

// The admin area (and its chart library) only downloads for the owner, when opened.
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
  if (me.isError) return <SignIn error={me.error instanceof Error ? me.error.message : undefined} />;
  if (!me.data) return <SignIn />;
  const owner = me.data.user.role === "owner";
  return (
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="/" element={<MyPages me={me.data} />} />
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
