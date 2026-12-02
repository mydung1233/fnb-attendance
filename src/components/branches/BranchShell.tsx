import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { branchShellStyles as styles } from '@/src/styles/branches/branchShell.styles';

export function BranchShell({ children }: { children: ReactNode }) {
  return <SafeAreaView style={styles.shell} edges={['top', 'bottom', 'left', 'right']}><View style={styles.sidebar}><Text style={styles.brand}>F&B ATTENDANCE</Text><Pressable style={styles.navItem} onPress={() => router.push('/dashboard')}><Text style={styles.navText}>Dashboard</Text></Pressable><Pressable style={styles.navItem} onPress={() => router.push('/branches')}><Text style={styles.navText}>Chi nhánh</Text></Pressable><Pressable style={styles.navItem} onPress={() => router.push('/employees')}><Text style={styles.navText}>Nhân viên</Text></Pressable></View><View style={styles.main}>{children}</View></SafeAreaView>;
}
