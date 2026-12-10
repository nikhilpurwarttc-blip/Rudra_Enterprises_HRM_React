import { lazy, memo, Suspense, useEffect, useMemo, useRef, useTransition } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { clearCredentials, selectIsAuthenticated, selectUser, setUser } from './store/authSlice';
import { useGetUserQuery, useLogoutMutation } from './store/api';
import Login from './pages/Auth/Login';
import MainLayout from './layout/MainLayout';
import usePermission from './hooks/usePermission';
import { ROUTES, getRouteConfig } from './constants/routes';
import AccessDenied from './components/AccessDenied';
import Button from './components/Button';
import { Feedback, LoadingState } from './components/Feedback';
import { useToast } from './contexts/ToastContext';

// ── Lazy page imports ─────────────────────────────────────────────────────────
const Dashboard         = lazy(() => import('./pages/Dashboard/Dashboard'));
const Plants            = lazy(() => import('./pages/MasterData/Plants'));
const Departments       = lazy(() => import('./pages/MasterData/Departments'));
const Shifts            = lazy(() => import('./pages/MasterData/Shifts'));
const Festivals         = lazy(() => import('./pages/MasterData/Festivals'));
const Charges           = lazy(() => import('./pages/MasterData/Charges'));
const Designations      = lazy(() => import('./pages/MasterData/Designations'));
const Employees         = lazy(() => import('./pages/Employee/Employees'));
const EmployeeBarcodes  = lazy(() => import('./pages/Employee/EmployeeBarcodes'));
const Attendance        = lazy(() => import('./pages/Attendance/Marking'));
const Advances          = lazy(() => import('./pages/Payroll/Advances'));
const AttendanceReport  = lazy(() => import('./pages/Reports/AttendanceReport'));
const SalaryReport      = lazy(() => import('./pages/Reports/SalaryReport'));
const MaintenanceReport = lazy(() => import('./pages/Reports/MaintenanceReport'));
const Users             = lazy(() => import('./pages/Users/Users'));
const Roles             = lazy(() => import('./pages/Users/Roles'));

// ── Shared loading fallback ───────────────────────────────────────────────────
const Loading = () => (
  <LoadingState message="Loading workspace..." className="min-h-[60vh]" />
);

// ── AuthGuard ─────────────────────────────────────────────────────────────────
// Skips the /user refetch when a cached user already exists so the layout
// never flashes a spinner on subsequent navigations.
const AuthGuard = ({ children }) => {
  const dispatch       = useDispatch();
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const cachedUser     = useSelector(selectUser);
  const location       = useLocation();
  const navigate       = useNavigate();

  const { data: user, isLoading, isError, error, isFetching, refetch } = useGetUserQuery(undefined, {
    skip: !isAuthenticated,
    refetchOnMountOrArgChange: true,
  });

  useEffect(() => {
    if (user) dispatch(setUser(user));
  }, [dispatch, user]);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === 'hrm_session' && event.newValue !== '1') {
        dispatch(clearCredentials());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [dispatch]);

  if (!isAuthenticated)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (isLoading && !cachedUser) return <Loading />;
  if (isError) {
    return (
      <Feedback
        title="Unable to verify your session"
        message={error?.data?.message ?? error?.error ?? 'Check your connection and try again.'}
        action={(
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? 'Checking...' : 'Retry'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => navigate('/logout')}>
              Sign out
            </Button>
          </div>
        )}
      />
    );
  }
  return children;
};

// ── PermissionRoute ───────────────────────────────────────────────────────────
// memo: re-renders only when path/action/children identity changes.
// getRouteConfig result is stable per path so we memoize it.
const PermissionRoute = memo(({ path, action = 'view', children }) => {
  const { canAccess, canView } = usePermission(path);
  const pageName = useMemo(() => getRouteConfig(path)?.name ?? 'Page', [path]);
  const isAllowed = action === 'view' ? canView : canAccess;
  return isAllowed ? children : <AccessDenied pageName={pageName} routePath={path} />;
});

// ── HomeRoute ─────────────────────────────────────────────────────────────────
const HomeRoute = () => {
  const { can } = usePermission();
  if (can('dashboard', 'view')) return <Dashboard />;

  const firstAccessible = ROUTES.find((r) => {
    if (r.path === '/' || r.path.includes(':')) return false;
    return can(r.permissionKey ?? r.path, r.permissionAction ?? 'view');
  });

  return firstAccessible
    ? <Navigate to={firstAccessible.path} replace />
    : <AccessDenied pageName="Dashboard" routePath="/" noAccessAtAll />;
};

// ── Logout ────────────────────────────────────────────────────────────────────
const Logout = () => {
  const dispatch  = useDispatch();
  const navigate  = useNavigate();
  const toast = useToast();
  const [logout]  = useLogoutMutation();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return undefined;
    started.current = true;

    let timeoutId;
    let didTimeout = false;
    const request = logout();
    const timeout = new Promise((_, reject) => {
      timeoutId = window.setTimeout(() => {
        didTimeout = true;
        reject(new Error('The server did not confirm sign out in time.'));
      }, 10000);
    });

    Promise.race([request.unwrap(), timeout])
      .catch((logoutError) => {
        if (logoutError?.status === 401) return;
        toast(
          didTimeout
            ? 'You were signed out on this device, but the server did not confirm sign out.'
            : 'You were signed out on this device, but the server could not confirm sign out.',
          'warning',
        );
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (didTimeout) request.abort();
        dispatch(clearCredentials());
        navigate('/login', { replace: true });
      });

    return undefined;
  }, [dispatch, logout, navigate, toast]);

  return <LoadingState message="Signing out..." className="min-h-[60vh]" />;
};

// ── ProtectedRoutes ───────────────────────────────────────────────────────────
// pageKey: only the first two segments so /employees/* sub-routes share one
// Suspense boundary (no full remount when drilling into an employee profile).
// useTransition defers the Suspense fallback — the current page stays visible
// while the next chunk loads, then swaps in with a fade animation.
const ProtectedRoutes = () => {
  const location = useLocation();
  const [, startTransition] = useTransition(); // eslint-disable-line no-unused-vars
  const pageKey = location.pathname.split('/').slice(0, 2).join('/');

  return (
    <AuthGuard>
      <MainLayout isPending={false}>
        <Suspense key={pageKey} fallback={<Loading />}>
          <Routes location={location}>
            <Route path="/"                         element={<HomeRoute />} />
            <Route path="/plants"                   element={<PermissionRoute path="/plants"><Plants /></PermissionRoute>} />
            <Route path="/departments"              element={<PermissionRoute path="/departments"><Departments /></PermissionRoute>} />
            <Route path="/shifts"                   element={<PermissionRoute path="/shifts"><Shifts /></PermissionRoute>} />
            <Route path="/festivals"                element={<PermissionRoute path="/festivals"><Festivals /></PermissionRoute>} />
            <Route path="/charges"                  element={<PermissionRoute path="/charges"><Charges /></PermissionRoute>} />
            <Route path="/designations"             element={<PermissionRoute path="/designations"><Designations /></PermissionRoute>} />
            <Route path="/employees"                element={<PermissionRoute path="/employees"><Employees /></PermissionRoute>} />
            <Route path="/employees/add"            element={<PermissionRoute path="/employees/add" action="create"><Employees /></PermissionRoute>} />
            <Route path="/employees/:id/edit"       element={<PermissionRoute path="/employees/:id/edit" action="edit"><Employees /></PermissionRoute>} />
            <Route path="/employees/:id/attendance" element={<PermissionRoute path="/employees/:id/attendance"><Employees /></PermissionRoute>} />
            <Route path="/employees/:id/salary"     element={<PermissionRoute path="/employees/:id/salary"><Employees /></PermissionRoute>} />
            <Route path="/employees/barcodes"       element={<PermissionRoute path="/employees/barcodes"><EmployeeBarcodes /></PermissionRoute>} />
            <Route path="/employees/:id"            element={<PermissionRoute path="/employees/:id"><Employees /></PermissionRoute>} />
            <Route path="/attendance"               element={<PermissionRoute path="/attendance"><Attendance /></PermissionRoute>} />
            <Route path="/advances"                 element={<PermissionRoute path="/advances"><Advances /></PermissionRoute>} />
            <Route path="/reports/attendance"       element={<PermissionRoute path="/reports/attendance"><AttendanceReport /></PermissionRoute>} />
            <Route path="/reports/salary"           element={<PermissionRoute path="/reports/salary"><SalaryReport /></PermissionRoute>} />
            <Route path="/reports/maintenance"      element={<PermissionRoute path="/reports/maintenance"><MaintenanceReport /></PermissionRoute>} />
            <Route path="/users"                    element={<PermissionRoute path="/users"><Users /></PermissionRoute>} />
            <Route path="/roles"                    element={<PermissionRoute path="/roles"><Roles /></PermissionRoute>} />
            <Route path="/logout"                   element={<Logout />} />
            <Route path="*"                         element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </MainLayout>
    </AuthGuard>
  );
};

// ── App ───────────────────────────────────────────────────────────────────────
const App = () => (
  <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/*"     element={<ProtectedRoutes />} />
  </Routes>
);

export default App;
