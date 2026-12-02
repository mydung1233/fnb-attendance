# Phase 2 branch location and Wi-Fi configuration

## Current status

The local implementation prepares Geoapify address autocomplete with OpenStreetMap attribution, automatic coordinates, Public IPv4 validation, and the branch configuration UI. The migration and Edge Function are local only. No remote migration or function deployment was performed.

## Geoapify configuration

The mobile app calls the authenticated `admin-places-proxy` Edge Function. It never receives or stores the Google server key. Configure the server-only secret after owner approval:

```powershell
npx supabase secrets set GEOAPIFY_API_KEY=<geoapify-key> --project-ref <approved-project-ref>
```

The proxy calls `https://api.geoapify.com/v1/geocode/autocomplete` with `filter=countrycode:vn`, `lang=vi`, and a small result limit. It applies a best-effort 5 requests/second per-admin and 3,000 requests/day function-instance guard and forwards HTTP 429 to the mobile app. Maps URLs are opened externally by the device; no native Maps SDK was added. Do not place the key in `.env.local`, `EXPO_PUBLIC_*`, Git, or the mobile bundle.

## Public IPv4 behavior

The “Lấy IP” button queries `https://api.ipify.org?format=json` to display the public address observed by that service. The input rejects malformed, private, loopback, link-local, documentation, multicast, reserved, and carrier-grade NAT ranges. It does not prove that the device is on the branch Wi-Fi.

Attendance must later compare the source IP observed by trusted backend infrastructure. It must not trust an IP value or arbitrary forwarded header supplied by the mobile client.

## Interactive map

Branch add, edit, and detail screens render Leaflet through platform-specific components: direct Leaflet DOM on Web and `react-native-webview` on iOS/Android. OpenStreetMap tiles are used with a free HOT tile fallback when the primary tile host fails. The marker is draggable for ADMIN edit flows, and the circle follows `attendance_radius_m`. Dragging the marker requests reverse geocoding through the same authenticated Edge Function proxy, so the Geoapify key remains server-only. The mobile app does not accept manually entered latitude or longitude.

The map uses OpenStreetMap attribution and is intended for free-plan use. Address autocomplete and reverse geocoding are both subject to the proxy's 5 requests/second and 3,000 requests/day best-effort guards, plus Geoapify's own limits.

The Wi-Fi card uses `expo-network` to show Wi-Fi, 4G/5G, or offline status. The “Lấy IP Wi-Fi” action is disabled unless the device is currently on Wi-Fi. The fetched value is validated as a public IPv4 before it can be saved; no private IP, SSID, BSSID, or MAC address is used. This is configuration only and is not proof of network identity during attendance.

Known legacy coordinates `21,105` and the previous Da Nang fallback are not auto-confirmed. ADMIN must select a Geoapify address or drag/confirm a real location before saving.

## Database migration

Local migration [202612020001_phase2_branch_location_network_config.sql](../supabase/migrations/202612020001_phase2_branch_location_network_config.sql) adds nullable `wifi_public_ipv4 inet` and `wifi_verification_enabled boolean`. It preserves existing rows, rejects non-public IPv4 values, and requires an IP when verification is enabled. Existing RLS remains the enforcement boundary: only the existing ADMIN branch policy can update these columns.

Read-only dry-run after verifying the target project:

```powershell
npx supabase db push --dry-run --linked
```

Stop before `db push` or function deployment and obtain explicit owner approval. The current safety guard treats the known Production ref as protected.

## Known blocked items

- Geoapify live behavior is BLOCKED until `GEOAPIFY_API_KEY` is configured as a Supabase Function secret and the proxy is deployed by the owner.
- Expo Go visual acceptance is NOT TESTED by automated Jest tests.
- No trusted backend source-IP check exists yet; this task only stores configuration for the future Attendance phase.
