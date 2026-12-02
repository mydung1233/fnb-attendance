type TileTask = {
  key: string;
  url: string;
  subscribers: { resolve: (value: Blob) => void; reject: (reason?: unknown) => void }[];
  controller: AbortController;
  consumers: number;
  started: boolean;
  cancelled: boolean;
};

type TileRequest = {
  promise: Promise<Blob>;
  cancel: () => void;
};

const MAX_STARTS_PER_SECOND = 4;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;
const RETRY_MAX_MS = 5000;

class MapTileRequestQueue {
  private readonly pending: TileTask[] = [];
  private readonly active = new Map<string, TileTask>();
  private startTimes: number[] = [];
  private pumping = false;

  request(key: string, url: string): TileRequest {
    const existing = this.active.get(key);
    if (existing) {
      existing.consumers += 1;
      return this.consumer(existing);
    }

    const task: TileTask = {
      key,
      url,
      subscribers: [],
      controller: new AbortController(),
      consumers: 1,
      started: false,
      cancelled: false,
    };
    const promise = new Promise<Blob>((resolve, reject) => task.subscribers.push({ resolve, reject }));
    this.active.set(key, task);
    this.pending.push(task);
    this.pump();
    return { promise, cancel: () => this.cancel(task) };
  }

  private consumer(task: TileTask): TileRequest {
    let released = false;
    const promise = new Promise<Blob>((resolve, reject) => {
      task.subscribers.push({ resolve, reject });
    });
    return {
      promise,
      cancel: () => {
        if (released) return;
        released = true;
        this.cancel(task);
      },
    };
  }

  private cancel(task: TileTask) {
    task.consumers -= 1;
    if (task.consumers > 0) return;
    task.cancelled = true;
    this.active.delete(task.key);
    if (task.started) task.controller.abort();
    else task.subscribers.forEach(({ reject }) => reject(new DOMException('Tile request cancelled.', 'AbortError')));
  }

  private pump() {
    if (this.pumping) return;
    this.pumping = true;
    const run = () => {
      this.startTimes = this.startTimes.filter((time) => Date.now() - time < 1000);
      const next = this.pending.find((task) => !task.cancelled);
      if (!next) {
        this.pumping = false;
        return;
      }
      if (this.startTimes.length >= MAX_STARTS_PER_SECOND) {
        setTimeout(run, Math.max(25, 1000 - (Date.now() - this.startTimes[0])));
        return;
      }
      this.pending.splice(this.pending.indexOf(next), 1);
      next.started = true;
      this.startTimes.push(Date.now());
      void this.fetchWithRetry(next).finally(run);
    };
    run();
  }

  private async fetchWithRetry(task: TileTask) {
    try {
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
        if (task.cancelled) return;
        if (attempt > 0) await this.waitForSlot(task.controller.signal);
        const response = await fetch(task.url, { signal: task.controller.signal, cache: 'force-cache' });
        if (response.ok) {
          const blob = await response.blob();
          task.subscribers.forEach(({ resolve }) => resolve(blob));
          this.active.delete(task.key);
          return;
        }
        if (response.status !== 429 || attempt === MAX_RETRIES) {
          throw new Error(`Tile request failed with HTTP ${response.status}.`);
        }
        const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
        const backoff = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 150);
        await delay(Math.max(retryAfter ?? 0, backoff + jitter), task.controller.signal);
      }
    } catch (error) {
      this.active.delete(task.key);
      if (!task.cancelled) task.subscribers.forEach(({ reject }) => reject(error));
    }
  }

  private async waitForSlot(signal: AbortSignal) {
    while (true) {
      this.startTimes = this.startTimes.filter((time) => Date.now() - time < 1000);
      if (this.startTimes.length < MAX_STARTS_PER_SECOND) {
        this.startTimes.push(Date.now());
        return;
      }
      await delay(Math.max(25, 1000 - (Date.now() - this.startTimes[0])), signal);
    }
  }
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(RETRY_MAX_MS, Math.max(0, seconds * 1000));
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.min(RETRY_MAX_MS, Math.max(0, timestamp - Date.now())) : null;
}

function delay(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Tile request cancelled.', 'AbortError'));
    }, { once: true });
  });
}

export const mapTileRequestQueue = new MapTileRequestQueue();
