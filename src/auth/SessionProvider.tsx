import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useReducer, useRef } from 'react';
import type { AuthError, Session } from '@supabase/supabase-js';
import { supabase } from '@/src/lib/supabase';
import { isAppRole, type AppRole } from '@/src/auth/rbac';
import { authReducer, initialAuthState } from '@/src/auth/authState';

export type Profile = { id: string; full_name: string | null; role: AppRole };
type SignInResult = { error: AuthError | null; profileError: string | null };
type AuthContext = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileError: string | null;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<{ error: AuthError | null }>;
};

const Context = createContext<AuthContext | undefined>(undefined);

export function SessionProvider({ children }: PropsWithChildren) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState);
  const profileRequest = useRef(0);

  const loadProfile = useCallback(async (currentSession: Session | null): Promise<string | null> => {
    if (!currentSession) {
      dispatch({ type: 'SIGNED_OUT' });
      return null;
    }

    const requestId = ++profileRequest.current;
    dispatch({ type: 'PROFILE_LOADING' });
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('id', currentSession.user.id)
      .single();

    if (error) {
      if (requestId !== profileRequest.current) return null;
      dispatch({ type: 'PROFILE_FAILED', error: 'Không thể tải hồ sơ người dùng.' });
      return error.message;
    }

    if (!data || data.id !== currentSession.user.id || !isAppRole(data.role)) {
      if (requestId !== profileRequest.current) return null;
      dispatch({ type: 'PROFILE_FAILED', error: 'Hồ sơ người dùng không hợp lệ.' });
      return 'Invalid user profile';
    }

    if (requestId !== profileRequest.current) return null;
    dispatch({ type: 'PROFILE_LOADED', profile: data as Profile });
    return null;
  }, []);

  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      // Keep this callback synchronous. Profile/database calls are intentionally outside it.
      dispatch({ type: 'SESSION_CHANGED', session: nextSession });
      if (!nextSession) {
        profileRequest.current += 1;
        dispatch({ type: 'SIGNED_OUT' });
      }
    });

    void (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error) {
        dispatch({ type: 'PROFILE_FAILED', error: 'Không thể khôi phục phiên đăng nhập.' });
        return;
      }
      dispatch({ type: 'SESSION_CHANGED', session: data.session });
      await loadProfile(data.session);
    })();

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error, profileError: null };
    dispatch({ type: 'SESSION_CHANGED', session: data.session });
    const profileError = await loadProfile(data.session);
    return { error: null, profileError };
  }, [loadProfile]);

  const signOut = useCallback(async () => {
    const uid = state.session?.user.id;
    const reminders = uid ? await import('@/src/notifications/service').catch(() => null) : null;
    if (uid) await reminders?.stopReminderAccount(uid).catch(() => {});
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (!error) dispatch({ type: 'SIGNED_OUT' });
    else if (uid) reminders?.startReminderAccount(uid);
    return { error };
  }, [state.session?.user.id]);

  const value: AuthContext = {
    session: state.session,
    profile: state.profile,
    loading: state.loading,
    profileError: state.profileError,
    signIn,
    signOut,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
