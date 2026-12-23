import { useLocalSearchParams } from 'expo-router';
import { useSession } from '@/src/auth/SessionProvider';
import { ProtectedScreen } from '@/src/phase2/access';
import { requestKinds } from './requestPolicy';
import { NotificationCenter } from '@/src/notifications/NotificationCenter';
import { Requests } from './RequestsScreen';
import { Timesheet } from './TimesheetScreen';
import { ManagedTimesheet } from '../hrm/AttendanceOverview';

export { Timesheet };

export function BusinessScreen({ screen, detailId }: { screen: 'requests' | 'timesheet' | 'notifications'; detailId?: string }) {
  const { profile, session } = useSession();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const initialType = !detailId && screen === 'requests' ? requestKinds.find(item => item === kind) : undefined;
  return <ProtectedScreen>{session && profile && session.user.id === profile.id && (screen === 'timesheet'
    ? profile.role === 'EMPLOYEE'
      ? <Timesheet key={profile.id + profile.role} uid={profile.id} role={profile.role} />
      : <ManagedTimesheet key={profile.id + profile.role} uid={profile.id} role={profile.role} />
    : screen === 'notifications' ? <NotificationCenter key={profile.id + profile.role} />
    : <Requests key={profile.id + profile.role + screen + (initialType ?? '') + (detailId ?? '')} uid={profile.id} role={profile.role} detailId={detailId} initialType={initialType} />)}
  </ProtectedScreen>;
}
