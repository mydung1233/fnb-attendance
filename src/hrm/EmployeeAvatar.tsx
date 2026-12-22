import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from '@/src/auth/SessionProvider';
import { extractAvatarUrl, readEmployeeAvatar } from '@/src/auth/accountService';
import { Avatar } from './UI';

type Listener = (uri?: string) => void;
type Entry = { listeners: Set<Listener>; uri?: string; pending: boolean };

// Keep one lookup per visible account, even when several requests share an author.
// Drop the result on blur and bound Storage traffic on long lists.
const visible = new Map<string, Entry>();
const queue: (() => void)[] = [];
let running = 0;
let subscription: ReturnType<typeof AppState.addEventListener> | undefined;

function drain() {
  while (running < 4 && queue.length) {
    const next = queue.shift();
    if (next) void next();
  }
}

function enqueue(uid: string, entry: Entry) {
  if (entry.pending) return;
  entry.pending = true;
  const start = async () => {
    if (!entry.listeners.size) return;
    running++;
    try {
      entry.uri = await readEmployeeAvatar(uid).catch(() => undefined);
      entry.listeners.forEach(notify => notify(entry.uri));
    } finally {
      entry.pending = false;
      running--;
      drain();
    }
  };
  queue.push(start);
  drain();
}

export function refreshEmployeeAvatars() {
  visible.forEach((value, id) => enqueue(id, value));
}

function observe(uid: string, notify: Listener) {
  let entry = visible.get(uid);
  if (!entry) {
    entry = { listeners: new Set(), pending: false };
    visible.set(uid, entry);
  }
  const current = entry;
  current.listeners.add(notify);
  notify(current.uri);
  if (current.listeners.size === 1) enqueue(uid, current);
  subscription ??= AppState.addEventListener('change', state => {
    if (state === 'active') refreshEmployeeAvatars();
  });
  return () => {
    current.listeners.delete(notify);
    if (!current.listeners.size) visible.delete(uid);
    if (!visible.size) {
      subscription?.remove();
      subscription = undefined;
    }
  };
}

type Props = { userId: string; name: string; size?: number };

function DirectoryAvatar({ userId, name, size }: Props) {
  const [uri, setUri] = useState<string>();
  useFocusEffect(useCallback(() => observe(userId, setUri), [userId]));
  return <Avatar key={uri} name={name} size={size} uri={uri} />;
}

export function EmployeeAvatar(props: Props) {
  const { session, profile } = useSession();
  if (!session || profile?.id !== session.user.id) return <Avatar name={props.name} size={props.size} />;
  if (props.userId === profile.id) {
    return <Avatar name={props.name} size={props.size} uri={extractAvatarUrl(session.user)} />;
  }
  return <DirectoryAvatar key={profile.id + props.userId} {...props} />;
}
