import { isRunningInExpoGo } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { IosAuthorizationStatus } from 'expo-notifications/build/NotificationPermissions.types';
import { Platform } from 'react-native';
import { isShiftNotification, localIdentifier, notificationPrefix, type Reminder } from './reminders';

const channelId = 'shift-reminders';

export async function permission(request = false) {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: 'Nhắc nhở ca làm việc', importance: AndroidImportance.HIGH,
    });
  }
  let result = await Notifications.getPermissionsAsync();
  if (request && !result.granted && result.canAskAgain) result = await Notifications.requestPermissionsAsync();
  if (result.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'provisional';
  return result.granted ? 'granted' : result.status;
}

export async function pending() {
  return (await Notifications.getAllScheduledNotificationsAsync())
    .filter(item => item.identifier.startsWith(notificationPrefix))
    .map(item => ({ identifier: item.identifier, data: item.content.data }));
}
export const cancel = Notifications.cancelScheduledNotificationAsync;

export async function delivered() {
  return (await Notifications.getPresentedNotificationsAsync()).map(item => item.request.content.data);
}

export async function clearDelivered() {
  const items = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(items.filter(item => {
    const { type } = item.request.content.data ?? {};
    return isShiftNotification(type) || type === 'TEST';
  }).map(item => Notifications.dismissNotificationAsync(item.request.identifier)));
}

export async function schedule(reminder: Reminder) {
  await Notifications.scheduleNotificationAsync({
    identifier: localIdentifier(reminder),
    content: { title: reminder.title, body: reminder.body, sound: 'default', data: reminder },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Math.max(Date.now() + 1000, reminder.at)), channelId },
  });
}

function isExpoGo() {
  return isRunningInExpoGo() || Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

export async function remoteToken(deviceToken?: unknown) {
  if (isExpoGo()) return null;
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  return typeof projectId === 'string' && projectId
    ? (await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken: deviceToken as Notifications.DevicePushToken | undefined })).data : null;
}

export function onTokenChange(handler: (deviceToken: unknown) => void) {
  if (isExpoGo()) return () => {};
  const subscription = Notifications.addPushTokenListener(handler);
  return () => subscription.remove();
}

export function listen(handler: (data: unknown) => void, visible: (data: unknown) => boolean) {
  Notifications.setNotificationHandler({ handleNotification: async notification => {
    const show = visible(notification.request.content.data);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  } });
  let active = true;
  function receive(response: Notifications.NotificationResponse | null) {
    if (!active || !response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    handler(response.notification.request.content.data);
    Notifications.clearLastNotificationResponse();
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(receive);
  void Notifications.getLastNotificationResponseAsync().then(receive).catch(() => {});
  return () => { active = false; subscription.remove(); Notifications.setNotificationHandler(null); };
}

export function present(_reminder: Reminder, _open: (data: unknown) => void) {}
