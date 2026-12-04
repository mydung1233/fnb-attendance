import * as Network from 'expo-network';

/** Advisory only. Some platforms cannot identify transport or report reachability independently. */
export async function getNetworkStatusForUx() {
  try {
    const state = await Network.getNetworkStateAsync();
    return {
      connected: state.isConnected ?? null,
      internetReachable: state.isInternetReachable ?? null,
      networkType: state.type ?? null,
    };
  } catch {
    return { connected: null, internetReachable: null, networkType: null };
  }
}
