import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react';
import type { AuthError, Session } from '@supabase/supabase-js';
import { supabase } from '@/src/lib/supabase';
import type { AppRole } from '@/src/auth/rbac';

export type Profile = { id: string; full_name: string | null; role: AppRole };
type AuthContext = { session: Session | null; profile: Profile | null; loading: boolean; signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>; signOut: () => Promise<void> };
const Context = createContext<AuthContext | undefined>(undefined);
export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null); const [profile, setProfile] = useState<Profile | null>(null); const [loading, setLoading] = useState(true);
  async function loadProfile(current: Session | null) { setSession(current); if (!current) { setProfile(null); return; } const { data } = await supabase.from('profiles').select('id, full_name, role').eq('id', current.user.id).single(); setProfile(data as Profile | null); }
  useEffect(() => { supabase.auth.getSession().then(({ data }) => loadProfile(data.session).finally(() => setLoading(false))); const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => { void loadProfile(next); }); return () => listener.subscription.unsubscribe(); }, []);
  const value: AuthContext = { session, profile, loading, signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }), signOut: async () => { await supabase.auth.signOut(); } };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSession() { const value = useContext(Context); if (!value) throw new Error('useSession must be used inside SessionProvider'); return value; }
