import { supabase } from '@/src/lib/supabase';

export async function getGeoapifyTileProxyUrl(branchId?: string | null, canCreateBranchTicket = false): Promise<string | null> {
  if (!branchId && !canCreateBranchTicket) return null;
  const action = branchId ? 'tile-ticket' : 'create-branch-tile-ticket';
  const { data, error } = await supabase.functions.invoke('admin-map-tiles', { body: { action, ...(branchId ? { branchId } : {}) } });
  if (error || !data?.tileUrl || typeof data.tileUrl !== 'string') return null;
  return data.tileUrl;
}
