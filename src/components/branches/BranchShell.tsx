import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScheduleHeader } from '@/src/components/scheduling/ScheduleHeader';
import { branchShellStyles as s } from '@/src/styles/branches/branchShell.styles';

export function BranchShell({ children, title = 'Chi nhánh' }: { children: ReactNode; title?: string }) {
  return <SafeAreaView style={s.shell}>
    <View style={s.header}><ScheduleHeader title={title} /></View>
    {children}
  </SafeAreaView>;
}
