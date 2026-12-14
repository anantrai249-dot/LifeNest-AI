import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { ActiveMemberProvider } from '@/context/ActiveMemberContext';
import { QueryProvider } from '@/context/QueryProvider';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { AppRouter } from '@/routes/AppRouter';

export function App() {
  return (
    <ErrorBoundary>
      <QueryProvider>
        <AuthProvider>
          <ActiveMemberProvider>
            <AppRouter />
          </ActiveMemberProvider>
        </AuthProvider>
      </QueryProvider>
    </ErrorBoundary>
  );
}

export default App;
