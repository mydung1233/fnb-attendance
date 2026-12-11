# Shift notifications

Employees and managers can open **Tài khoản → Cài đặt thông báo** to select reminder times, opt out of schedule changes, and grant OS or browser permission. The defaults are 30 and 5 minutes. The app uses the shift's actual start instant, displays time in Asia/Ho_Chi_Minh, and opens Shift Details when the user taps a reminder. The existing attendance screen checks whether the user can Check-in or Check-out.

## Expo Go and Web

Install dependencies with `npm install` and start Expo normally. In development, choose **Thử thông báo sau 10 giây** to test notification permission and presentation without editing a schedule. Test with an employee or manager account. Expo Go uses scheduled local notifications on Android and iOS. On Web, open and authorize the site for browser notifications. The notification center works without browser permission. Web reminders require a running tab, and browser timer throttling can delay them.

The app reconciles upcoming device reminders on launch, sign-in, foreground resume, schedule updates seen by the app, preference updates, and successful attendance. It reads the next 14 days and keeps up to 60 pending local notifications. Android can delay local delivery according to OS alarm and power settings. Local reminders can reflect an old assignment, leave decision, or check-in made on another device while the app is closed or offline. The next successful synchronization updates pending reminders. Already displayed notifications cannot be recalled from another device. There is no closed-browser Web Push subscription.

Signing out cancels pending reminders on the current device and revokes its registered push token. The Account sign-out action ends the current Supabase session so other signed-in devices can keep receiving reminders.

Checkout reminders use the same reminder toggle and device permission. They are scheduled at the shift end, 15 minutes before the recorded checkout deadline, and just after the deadline if checkout is still missing. On the next attendance sync, checkout or an approved applicable correction cancels pending device reminders. A device that is closed or offline may still display a reminder based on its last sync. Missing-checkout notifications open the existing checkout supplement form, which revalidates the session and any request status. Migration `202612090004` extends the existing Cron dispatcher with checkout reminders and overdue-session closure.

Until migration `202612090003` is applied, preferences and the reminder inbox use account-scoped device storage. The server-backed notification center is available once Cron is running. Read status is stored per account on each device, like the existing request notifications.

## Hosted setup after owner approval

1. Verify the linked project and confirm migration `202612090002` in its ledger. Review and apply `202612090003_shift_notifications.sql` to the approved environment.
2. Deploy the `shift-reminder-dispatch` Edge Function using the repo configuration. Set a randomly generated dedicated `SHIFT_DISPATCH_SECRET` on the function. If Expo enhanced push security is enabled, set `EXPO_PUSH_ACCESS_TOKEN` as an Edge Function secret. Supabase service credentials stay in the function environment.
3. Enable Supabase Cron and pg_net in the approved project. In Vault, set `shift_dispatch_project_url` to the Supabase project origin and `shift_dispatch_secret` to the same dedicated secret. Run [the Cron registration SQL](../supabase/shift-reminder-cron.sql). Verify successful invocations and check Expo receipts. Dispatch uses atomic SQL claims, retries explicit provider throttling within the reminder window, and drops ambiguous sends instead of replaying them.
4. Configure the actual EAS project and app identifiers. Android needs a matching Firebase app, `google-services.json`, and FCM v1 credentials configured for Expo. iOS needs a matching bundle identifier, push entitlement, and APNs credentials under the owner's Apple developer account. Build and install development or standalone builds on physical devices. Expo Go never requests a remote token. Native builds register when a real project ID and notification permission are available.
5. Verify each platform using a future employee shift, a second account/device, and a schedule change, approved leave, or successful Check-in before the next reminder. Confirm receipt processing on the backend. Expo provider acceptance and provider receipts do not establish that a particular device displayed the notification.

Use the Supabase-hosted schedule and Edge Function for remote dispatch. No local process is required after deployment. [Supabase scheduling guide](https://supabase.com/docs/guides/functions/schedule-functions) · [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/) · [Expo push receipts](https://docs.expo.dev/push-notifications/sending-notifications/)

## Hướng dẫn kích hoạt EAS + Firebase FCM v1 (Android) & APNs (iOS)

Dự án đã có sẵn cấu hình profile build tại [eas.json](../eas.json) và màn hình **Cài đặt thông báo** tự hiển thị trạng thái sẵn sàng của kênh gửi (`Expo Go`, `Native chưa có projectId`, hoặc `Native sẵn sàng Remote Push`). Khi team có tài khoản Expo/EAS và Firebase:

1. **Khởi tạo EAS Project (`app.json`):**
   ```powershell
   npx eas-cli login
   npx eas-cli init
   ```
   Lệnh này gắn `extra.eas.projectId` vào `app.json` (và khai báo `android.package` / `ios.bundleIdentifier` duy nhất của team).
2. **Android (Firebase FCM v1):**
   - Tạo project trên Firebase Console → thêm ứng dụng Android khớp `android.package` → tải `google-services.json` đặt ngoài git hoặc khai báo `android.googleServicesFile` trong `app.json` (không commit khóa bí mật của Firebase Admin SDK).
   - Tạo Service Account Key cho FCM v1 và upload lên EAS Credentials (`npx eas-cli credentials -p android`) hoặc cấu hình trực tiếp theo hướng dẫn Expo Push Notifications.
3. **iOS (APNs — nếu build cho iPhone/iPad):**
   - Dùng tài khoản Apple Developer, bật **Push Notifications** cho Bundle ID và tạo APNs Key (`.p8`), sau đó cấu hình qua `npx eas-cli credentials -p ios`.
4. **Build Development / Preview APK trên Android:**
   ```powershell
   npx eas-cli build --profile preview --platform android
   ```
   Cài tệp `.apk` vừa build lên điện thoại Android thật, mở **Cài đặt thông báo** để kiểm tra mục **Kênh gửi thông báo** chuyển sang `Bản dựng Native · Sẵn sàng Remote Push (FCM/APNs)` và thử nhận thông báo từ server khi đã đóng hẳn ứng dụng.
