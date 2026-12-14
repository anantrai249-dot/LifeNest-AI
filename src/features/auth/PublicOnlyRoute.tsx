import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/features/auth/useAuth';

export function PublicOnlyRoute() {
  const { session, isLoading } = useAuth();

  if (!isLoading && session) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
