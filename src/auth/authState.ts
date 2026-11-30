import type { Session } from '@supabase/supabase-js';
import type { Profile } from '@/src/auth/SessionProvider';

export type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileError: string | null;
};

export type AuthAction =
  | { type: 'SESSION_CHANGED'; session: Session | null }
  | { type: 'PROFILE_LOADING' }
  | { type: 'PROFILE_LOADED'; profile: Profile }
  | { type: 'PROFILE_FAILED'; error: string }
  | { type: 'SIGNED_OUT' };

export const initialAuthState: AuthState = {
  session: null,
  profile: null,
  loading: true,
  profileError: null,
};

export function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case 'SESSION_CHANGED': {
      const sameUser = state.session?.user.id === action.session?.user.id;
      return {
        session: action.session,
        profile: sameUser ? state.profile : null,
        loading: action.session ? !sameUser || state.loading : false,
        profileError: sameUser ? state.profileError : null,
      };
    }
    case 'PROFILE_LOADING':
      return { ...state, loading: true, profileError: null };
    case 'PROFILE_LOADED':
      return { ...state, profile: action.profile, loading: false, profileError: null };
    case 'PROFILE_FAILED':
      return { ...state, profile: null, loading: false, profileError: action.error };
    case 'SIGNED_OUT':
      return { session: null, profile: null, loading: false, profileError: null };
  }
}

export function isAuthenticated(state: AuthState): boolean {
  return Boolean(state.session && state.profile && !state.profileError);
}

export function getAuthRoute(state: AuthState): 'loading' | 'dashboard' | 'login' {
  if (state.loading) return 'loading';
  return isAuthenticated(state) ? 'dashboard' : 'login';
}
