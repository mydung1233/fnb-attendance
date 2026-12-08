type Status = 'discarded' | 'failed' | 'busy';
type CaptureResult = { status: Status } | { status: 'captured'; uri: string };

export function cameraPermissionState(permission: { granted: boolean; canAskAgain: boolean } | null) {
  return permission === null ? 'loading' : permission.granted ? 'granted' : permission.canAskAgain ? 'ask' : 'blocked';
}

export function createTemporaryCapture(dispose: (uri: string) => void) {
  let revision = 0;
  let pending = false;
  let current: string | undefined;
  return {
    async take(capture: () => Promise<{ uri: string } | undefined>): Promise<CaptureResult> {
      if (pending || current) return { status: 'busy' };
      const attempt = ++revision;
      pending = true;
      try {
        const picture = await capture();
        if (attempt !== revision) {
          if (picture?.uri) dispose(picture.uri);
          return { status: 'discarded' };
        }
        if (!picture?.uri) return { status: 'failed' };
        current = picture.uri;
        return { status: 'captured', uri: current };
      } catch {
        return { status: attempt === revision ? 'failed' : 'discarded' };
      } finally {
        if (attempt === revision) pending = false;
      }
    },
    release() {
      const uri = current;
      current = undefined;
      return uri;
    },
    clear() {
      revision += 1;
      pending = false;
      const uri = current;
      current = undefined;
      if (uri) dispose(uri);
    },
  };
}
