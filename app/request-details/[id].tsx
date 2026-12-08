import { useLocalSearchParams } from 'expo-router';
import { BusinessScreen } from '@/src/phase5/BusinessScreen';

export default function RequestDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BusinessScreen screen="requests" detailId={typeof id === 'string' ? id : undefined} />;
}
