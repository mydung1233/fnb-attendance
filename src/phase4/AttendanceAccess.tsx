import type { ReactNode } from 'react';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { attendanceRoles } from './checkIn';

export function AttendanceAccess({ children }: { children: (uid: string, key: string) => ReactNode }) {
  const { session, profile } = useSession();
  return <ProtectedScreen roles={attendanceRoles}>
    {session && profile?.id === session.user.id && attendanceRoles.includes(profile.role)
      ? children(session.user.id, session.user.id + profile.role) : null}
  </ProtectedScreen>;
}
