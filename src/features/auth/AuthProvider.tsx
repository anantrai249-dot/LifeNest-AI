import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { AuthContext } from '@/features/auth/authContextValue';
import { signOutAccount } from '@/features/auth/authService';
import { getSupabaseClient, isSupabaseReady } from '@/services/supabase';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const configured = isSupabaseReady();

  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(configured);
  const activeUserIdRef = useRef<string | null>(null);

  const applySession = useCallback(
    (nextSession: Session | null) => {
      const nextUserId = nextSession?.user?.id ?? null;

      // Clear cached query state whenever the active account changes or signs out
      // to guarantee zero cross-account UI data leakage.
      if (activeUserIdRef.current !== null && activeUserIdRef.current !== nextUserId) {
        queryClient.clear();
      } else if (nextUserId === null) {
        queryClient.clear();
      }

      activeUserIdRef.current = nextUserId;
      setSession(nextSession);
    },
    [queryClient]
  );

  const refreshSession = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      applySession(null);
      setIsLoading(false);
      return;
    }

    const { data, error } = await client.auth.getSession();
    if (error) {
      applySession(null);
    } else {
      applySession(data.session ?? null);
    }
    setIsLoading(false);
  }, [applySession]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    let isMounted = true;

    void client.auth.getSession().then(({ data, error }) => {
      if (!isMounted) return;
      if (error) {
        applySession(null);
      } else {
        applySession(data.session ?? null);
      }
      setIsLoading(false);
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      if (event === 'SIGNED_OUT') {
        applySession(null);
      } else {
        applySession(nextSession ?? null);
      }
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [applySession]);

  const signOut = useCallback(async () => {
    await signOutAccount();
    applySession(null);
  }, [applySession]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        isLoading,
        isConfigured: configured,
        signOut,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
