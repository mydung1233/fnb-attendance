# F&B Attendance

**Cross-Platform Development course project** · Web · Android · iOS · Vietnamese interface

[Overview](#project-overview) · [Features](#features) · [Technology](#technology-stack) · [Architecture](#system-architecture) · [Structure](#project-structure)
[Testing](#testing-instructions) · [Backend](#backend-setup) · [Environment](#environment-variables) · [Frontend](#frontend-setup) · [Run](#running-the-application)
[API](#api-documentation) · [User manual](#user-manual) · [Screenshots](#screenshots) · [Troubleshooting](#troubleshooting) · [Authors](#authors)

## Project Overview

F&B Attendance helps restaurants, cafés and multi-branch food businesses plan shifts, record attendance and prepare hourly payroll. Employees register availability and check their credited hours. Managers resolve exceptions at their branches. Administrators can trace each pay period back to approved adjustments and a versioned timesheet.

One Expo application serves browsers and physical Android and iOS devices. The supervised demonstration uses hosted Supabase and a Windows computer for face verification.

> **First run on Windows** — Follow [Running the Application](#running-the-application). The supplied launcher targets the shared development project. A clone alone does not grant access to that project.

## Features

All roles sign in with email and password. The app restores sessions, checks the matching profile before opening the dashboard and provides account settings, password changes, notifications and an internal newsfeed. Database policies and server checks enforce role and branch access.

### Administrator

- Create and update employee and manager accounts, reset passwords, manage active status, assign branches and departments, and set effective hourly rates.
- Maintain branch locations, attendance radii, optional public IPv4 checks, shift templates, break windows, department eligibility, attendance rules and availability deadlines.
- Review pending face registrations, approve or reject them, and handle failed photo cleanup. Oversee schedules, attendance, manager requests and corrections.
- Send monthly timesheets for reconciliation, adjust deadlines, resolve feedback, close or reopen periods and export reports.
- Configure overtime rates, bonuses and allowances, close payroll, export Excel and record payment status.
- Publish announcements across the organization or target branches and departments. Manage drafts, images, pinned posts and readership.

### Manager

- View assigned branch staff and availability, plan weekly schedules, create assignments in bulk, update or cancel shifts and assign tasks.
- Monitor attendance, review employee requests and attachments, apply authorized corrections and investigate timesheet discrepancies.
- Filter weekly and monthly reports, export attendance workbooks, view permitted branch payroll and manage branch announcements.
- Use personal schedules, attendance, requests, reconciliation and payslips when applicable.

### Employee

- Register availability during the open period, view assigned shifts and complete shift tasks.
- Submit a face registration for approval. Check in and out with GPS, a guided liveness challenge and one-to-one face verification. Review attendance history and missing punches.
- Request leave, a shift swap, a substitute, shift rotation, late arrival, early departure, temporary absence or attendance correction. Submit supplemental hours, overtime or an unscheduled shift with supporting evidence where available.
- Respond to colleagues' requests, follow decisions, confirm monthly hours or report discrepancies, and view personal pay details.
- Customize reminders, search announcements and track unread items.

### Scope and limitations

The attendance flow is a limited-assurance demonstration. YuNet locates the face, FaceNet512 compares it with the signed-in person's template, and FasNet screens for spoofing. Sampled poses cannot exclude sophisticated replay, deepfakes or injected video. Lighting and occlusion affect results. Client-reported public IPv4 can be spoofed or shared through NAT and can change with VPNs or dynamic addressing. It cannot prove physical Wi-Fi membership.

Payroll records a payment decision. Money transfers take place outside the app. Remote push requires separate native configuration. Feature availability on a hosted project depends on its applied migrations, secrets and deployed functions.

## Technology Stack

| Area | Technology | Purpose |
| --- | --- | --- |
| Frontend libraries | Expo SDK 58, React 19.3, React Native 0.88.1, React Native Web, Expo Router, TypeScript 6 | Shared screens, navigation and typed logic |
| Device and UI | Expo Camera, Location, Network, Image Picker, Notifications, AsyncStorage, Leaflet, WebView | Capture, positioning, reminders, persistence and maps |
| Reports | ExcelJS, Expo FileSystem and Sharing | Generate and save or share `.xlsx` files |
| Backend technologies | Supabase JS 2, Auth, Storage, Deno Edge Functions, FastAPI, Uvicorn, pg8000 | Sessions, files, privileged operations and Python API |
| Database | Supabase PostgreSQL (CLI config targets 15), PL/pgSQL, RLS, Cron, pg_net, Vault | Constraints, policies, transactional RPCs and scheduled jobs |
| AI and face recognition | DeepFace 0.0.103, ONNX Runtime 1.23.2 CPU, OpenCV 4.12, NumPy, YuNet, FaceNet512, FasNet | Detection, embeddings, matching and anti-spoofing |
| Third-party services | Geoapify, ipify, ngrok, Cloudflare Quick Tunnel, Expo Push Service | Places and tiles, public IPv4, HTTPS forwarding and optional push |
| Testing tools | Jest 30, jest-expo, pytest 9, HTTPX, ESLint 9, TypeScript | Unit and integration tests, API checks, linting and type checking |

See [package.json](package.json) and [Python dependencies](ai-service/requirements.txt) for exact constraints.

## System Architecture

```mermaid
flowchart LR
  C["Expo client<br/>Web · Android · iOS"]
  subgraph S["Supabase"]
    A[Auth]
    E[Edge Functions]
    D[Data API / RPC]
    B[Storage]
    P[(PostgreSQL + RLS)]
    J[Cron + Vault]
    D --> P
    E --> D
    J --> E
  end
  C --> A
  C --> D
  C --> B
  C --> E
  C -->|HTTPS| T["ngrok or Cloudflare"]
  T -->|127.0.0.1:8001| F["FastAPI · CPU inference"]
  C -.->|Local Web with Cloudflare| F
  F -->|Validate session| A
  F -->|Restricted SQL over TLS| P
  F --> B
  E --> X["Geoapify / Expo Push"]
```

`SessionProvider` owns authentication state. Clients use the public Supabase key and the current user's session. The attendance Edge Function evaluates location and network evidence. The client sends challenge captures to the AI service through the tunnel. The service validates the caller and uses restricted database functions for biometric operations. Metro serves the app separately on the LAN at port 8081.

## Project Structure

```text
fnb-attendance/
├── app/                  Expo Router routes and layouts
├── src/
│   ├── auth/             Session lifecycle and access guards
│   ├── components/       Shared controls
│   ├── hrm/              Workforce screens and navigation
│   ├── lib/              Shared infrastructure
│   ├── services/         Device and network services
│   ├── phase2/           Branches and personnel
│   ├── phase3/           Shifts, availability and scheduling
│   ├── phase4/           Face enrollment and attendance
│   ├── phase5/           Requests, timesheets and reconciliation
│   ├── payroll/          Rates, additions, payslips and workbooks
│   ├── newsfeed/         Internal announcements
│   ├── notifications/    Reminders and notification preferences
│   └── styles/           Shared presentation rules
├── supabase/
│   ├── migrations/       Ordered PostgreSQL changes and policies
│   └── functions/        Edge handlers and shared utilities
├── ai-service/           Python app, model setup, CA and tests
├── scripts/              Windows launchers and administrative tools
├── tests/                Jest suites and integration checks
└── docs/                 Runbooks, design notes and acceptance records
```

## Testing Instructions

Start the [full demo](#running-the-application) first. Connect the computer and phone to the same reachable LAN. Use the **current Metro QR**, separate from the public AI URL.

| Platform | Steps |
| --- | --- |
| Android | Install an Expo Go version compatible with SDK 58. Open Expo Go, choose **Scan QR code**, scan Metro and allow camera and precise location when prompted. |
| iOS | Install compatible Expo Go. Scan Metro with Camera, open the link in Expo Go and grant local network, camera and precise location access. |
| Web | Open [localhost:8081](http://localhost:8081) on the Windows host. Allow camera and location for this origin. Enable browser notifications if testing reminders. |

<!-- Insert the current demo QR here only while the LAN session is valid. Suggested file: docs/screenshots/metro-qr.png -->

**Smoke test** — Sign in with each role, reload to check session restoration, verify branch restrictions and follow the [user manual](#user-manual) using consented test data. Compare a corrected shift with its exported row. Sign out and verify that protected screens require authentication again.

Expo Go schedules local reminders. Offline devices may retain an old schedule until the next sync. Web reminders require an open tab. Native remote delivery requires an EAS project, device builds, FCM v1 on Android and APNs on iOS. See [shift notifications](docs/SHIFT_NOTIFICATIONS.md).

### Automated checks

From the repository root after setup, run the following in PowerShell.

```powershell
npm run typecheck
npm run lint
npm test
Push-Location ai-service
.\.venv\Scripts\python.exe -m pytest -q
Pop-Location
```

Optional live checks use `npm run test:integration` for authentication and `npm run test:rls:integration` for role isolation. Configure dedicated test accounts and flags using the [Supabase test guide](docs/SUPABASE.md) first. Keep test-user cleanup separate and obtain explicit confirmation before deleting any account.

## Backend Setup

### Choose the environment

**Shared class demo.** Obtain an issued application account, the restricted `face_enrollment_login` password and the calibrated duplicate threshold from the project owner through a private channel. The repository includes public project settings and a CA certificate. Skip database provisioning and go to [Windows setup](#windows-and-ai-service).

**Independent Supabase project.** The following steps are for the project owner. The Windows helper validates a specific project URL, pooler and login identity in [setup_enrollment.py](ai-service/app/setup_enrollment.py). Changing Expo variables alone cannot retarget it. Use the manual AI configuration below for another project.

### PostgreSQL, authentication and permissions

1. Create a hosted project in the Supabase dashboard, select a region, save the database password privately and wait for PostgreSQL to initialize. Record the project reference, API URL, publishable key, Session Pooler details and CA. Enable the email/password provider under Authentication. Use provisioned accounts for the demo.
2. Install the repository dependencies as described in [Frontend Setup](#frontend-setup). Link only the new project and inspect its history.

```powershell
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase migration list
npx supabase db push --dry-run
```

3. Apply [migrations](supabase/migrations) in ascending numeric filename order, starting with `202611300001_phase1_auth.sql`. **Pause after `202612230009_timesheet_deadline.sql` if the restricted login does not exist.** For a fresh project, use SQL Editor to run each complete file in order up to that point. The foundation migration creates `face_enrollment_executor` with `NOLOGIN`. The permission fix references a separately provisioned login.
4. Have the database owner provision `face_enrollment_login` with `LOGIN`, `INHERIT`, only membership in `face_enrollment_executor`, no elevated privileges, ownership or direct biometric table access. Set its password privately. Apply `202612240001_fix_face_enrollment_permissions.sql` next if present, then any later migrations in order. Verify the checks in `supabase/verify_face_enrollment_permissions.sql` when available. Keep RLS enabled. Application roles `ADMIN`, `MANAGER` and `EMPLOYEE` live in `profiles` and are distinct from PostgreSQL logins.
5. SQL Editor execution does not update CLI migration history. Keep using the same method or reconcile the ledger before switching. For a CLI-managed project with prerequisites in place, inspect the dry run and use `npx supabase db push` only for reviewed pending files. Never replay the chain on the shared project.
6. Verify Storage policies and buckets created by SQL. `avatars` is public. `request-attachments`, `announcement-images` and `face-enrollment-pending` are private. Keep biometric templates inaccessible to ordinary clients.
7. In a separate trusted admin shell, supply the bootstrap variables below and run `node scripts/bootstrap-admin.mjs`. Verify that the Auth UUID matches the `ADMIN` profile. Close the shell before launching Expo. See [first administrator setup](docs/SUPABASE.md#first-admin-exact-powershell-flow).

### Edge Functions and scheduled jobs

Set custom secrets in the Supabase Edge Functions dashboard. Keep the JWT settings in [config.toml](supabase/config.toml). From the linked repository root deploy the handlers to the independent project.

```powershell
npx supabase functions deploy admin-create-employee
npx supabase functions deploy admin-reset-password
npx supabase functions deploy admin-places-proxy
npx supabase functions deploy admin-map-tiles
npx supabase functions deploy attendance-verify
npx supabase functions deploy shift-reminder-dispatch
```

- Enable Cron and `pg_net` for reminders. In Vault, set `shift_dispatch_project_url` to the project origin and `shift_dispatch_secret` to the function's dedicated dispatch secret. Run [shift-reminder-cron.sql](supabase/shift-reminder-cron.sql) and check Cron history and function logs.
- Migration `202612230008` attempts to schedule `fnb-timesheet-auto-confirm` every minute when `pg_cron` is available. Verify the job exists and runs successfully before relying on automatic confirmation.

### Windows and AI service

Use Windows x64, PowerShell, Git, Node.js 22 LTS or later with npm, Python 3.11 x64 with the Python Launcher, and internet access for packages, model weights and tunneling.

For the shared project, `.\scripts\setup.ps1` checks Node dependencies, runs `npm ci` when needed, creates or reuses `ai-service\.venv`, installs and checks Python packages, downloads models, tests the restricted login and prepares Cloudflare when needed. Enter the enrollment password at the hidden prompt. Choose **y** only to remember it in Windows Credential Manager for this Windows account. The helper prefers `ai-service/secrets/supabase-ca.crt` over the bundled `ai-service/config/supabase-ca.crt`.

For a separate project, prepare the service manually. Set all required AI variables in a dedicated server shell, including its own CA, restricted pooler URI, ingress hostname and allowed Web origin.

```powershell
cd ai-service
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m app.smoke --download-models
.\.venv\Scripts\python.exe -m uvicorn app.enrollment:app --host 127.0.0.1 --port 8001 --no-proxy-headers --no-access-log --limit-concurrency 8
```

Forward only port 8001 through a matching HTTPS tunnel. Set the public origin in the Expo shell and run `npx expo start --go --web --port 8081 --clear`. Verify that anonymous `GET /enrollment` returns 401. Keep the [standalone model API](ai-service/README.md) private.

### ngrok and Cloudflare

Install the Windows agent from [ngrok](https://ngrok.com/download/windows), put `ngrok.exe` on PATH and reopen PowerShell. Authenticate once under the same Windows account and use the free domain assigned to that account. Replace placeholders locally and keep the token out of project files and shared terminal transcripts.

```powershell
ngrok config add-authtoken <PRIVATE_AUTHTOKEN>
ngrok config check
$env:FNB_NGROK_URL = 'https://<assigned-name>.ngrok-free.dev'
```

The launcher expects a bare HTTPS `.ngrok-free.dev` origin and starts ngrok with inspection disabled. For manual independent hosting only, run `ngrok http http://127.0.0.1:8001 --url $env:FNB_NGROK_URL --inspect=false` in a separate terminal. The shared launcher also supports a temporary Cloudflare Quick Tunnel via `cloudflared` without an ngrok account.

## Environment Variables

Values below are placeholders or public local defaults. Only `EXPO_PUBLIC_*` values belong in the client. Keep private settings in the appropriate server process, dashboard or credential store. Never commit `.env.local`. The launcher reads public settings and `FNB_NGROK_URL` from the process, then `.env.local`, then `.env`.

### Client and AI service

| Variable | Purpose | Required | Example |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Project API origin | Yes | `https://<ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_KEY` | Publishable or anon client key | Yes | `<publishable-key>` |
| `EXPO_PUBLIC_ENROLLMENT_ORIGIN` | Public AI origin without a path | Face flows, injected by launcher | `https://<ai-host>` |
| `FNB_NGROK_URL` | Reserved agent origin | ngrok only | `https://<name>.ngrok-free.dev` |
| `FACE_ENROLLMENT_DUPLICATE_THRESHOLD` | Calibrated cosine-distance cutoff from 0 to 2 | New enrollment and duplicate checks | `<calibrated-number>` |
| `ENROLLMENT_SUPABASE_URL` | Validate users and access Storage | AI, injected | `https://<ref>.supabase.co` |
| `ENROLLMENT_SUPABASE_PUBLIC_KEY` | Supabase public API key | AI, injected | `<public-key>` |
| `ENROLLMENT_DATABASE_URL` | Restricted TLS database connection | AI, injected | `postgresql://<login>:<encoded-password>@<pooler>:5432/postgres` |
| `ENROLLMENT_DATABASE_CA_FILE` | Trusted CA file | AI, injected | `C:\<folder>\supabase-ca.crt` |
| `ENROLLMENT_INGRESS_HOST` | Allowed external hostname | Tunnel, injected | `<ai-host>` |
| `ENROLLMENT_WEB_ORIGINS` | Space-separated browser origins | Web, injected | `http://localhost:8081` |
| `FACE_VERIFY_DETECTOR` | Detector selection | Optional | `yunet` or `opencv` |
| `FACE_VERIFY_DIAGNOSTICS` | Local diagnostics | Optional | `1` |
| `ATTENDANCE_SIGNING_KEY` | Signed finalization route | Separate signed flow only | `<server-signing-key>` |

Set the duplicate threshold **in the PowerShell process before launch**. There is no fallback value. The model code sets `DEEPFACE_HOME`, `DEEPFACE_BACKEND_ENGINE` and `DEEPFACE_ONNX_PROVIDERS` internally for local caching and CPU inference.

### Hosted backend and administrator tools

| Variable | Purpose | Required | Example |
| --- | --- | --- | --- |
| `SUPABASE_URL` | API origin | Hosted functions and bootstrap | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged operations | Server and bootstrap only | `<server-secret>` |
| `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY` | Attendance verification client, second is fallback | One | `<public-key>` |
| `GEOAPIFY_API_KEY` | Places and tiles | Map features | `<map-key>` |
| `TILE_TOKEN_SECRET` | Sign tile tickets | Tile proxy | `<random-secret>` |
| `SHIFT_DISPATCH_SECRET` | Authenticate Cron calls | Dispatch | `<dedicated-secret>` |
| `EXPO_PUSH_ACCESS_TOKEN` | Enhanced Expo push security | Optional | `<push-token>` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First administrator, minimum 12 characters for new password | Bootstrap, password for new user | `<admin-email>`, `<temporary-password>` |
| `ADMIN_FULL_NAME` | Profile display name | Optional | `<display-name>` |
| `ADMIN_EXISTING_USER_ID`, `ADMIN_CONFIRM_EXISTING_USER` | Explicitly authorize an existing account | Existing account only | `<verified-uuid>`, `YES` |
| `SUPABASE_DB_PASSWORD` | CLI database authentication | Optional with prompt | `<database-password>` |

<details>
<summary>Optional integration and fixture variables</summary>

Brace groups denote separate names, one per alternative. Use isolated test environments. Leave cleanup switches unset unless separately authorized.

| Variable or family | Purpose | Required | Example |
| --- | --- | --- | --- |
| `RUN_SUPABASE_INTEGRATION_TESTS`, `AUTH_TEST_EMAIL`, `AUTH_TEST_PASSWORD` | Auth test | Live auth | `1`, `<test-email>`, `<test-password>` |
| `RUN_SUPABASE_RLS_TESTS`, `RLS_{ADMIN,MANAGER,EMPLOYEE}_{EMAIL,PASSWORD}` | Role checks | RLS runner | `1`, `<test-credential>` |
| `PHASE1_TEST_{EMPLOYEE,MANAGER}_UID` | Identify fixtures | Fixture tools | `<uuid>` |
| `PHASE2_TARGET_ENV`, `PHASE2_STAGING_PROJECT_REF`, `RUN_SUPABASE_PHASE2_TESTS` | Staging guard and tests | Phase 2 | `staging`, `<ref>`, `1` |
| `PHASE2_ADMIN_{EMAIL,PASSWORD}`, `PHASE2_EXPO_PASSWORD` | Test access | Phase 2 tools | `<private-value>` |
| `PHASE2_{MANAGER,EMPLOYEE}_{A,B}_{EMAIL,PASSWORD,UID}`, `PHASE2_BRANCH_{A,B}_ID` | Branch fixtures | Phase 2 runner | `<fixture-value>` |
| `PHASE2_FIXTURE_TAG`, `PHASE2_FIXTURE_MANIFEST`, `PHASE2_BUSINESS_ACCEPTANCE_MANIFEST` | Track test data | Fixture tools | `<tag>`, `<manifest-path>` |
| `PHASE3A_RUN_LIVE`, `PHASE3A_{ADMIN,MANAGER_A,EMPLOYEE_A,EMPLOYEE_B}_{EMAIL,PASSWORD,UID}`, `PHASE3A_BRANCH_{A,B}_ID`, `PHASE3A_FIXTURE_MARKER` | Scheduling acceptance | Phase 3 runner | `YES`, `<fixture-value>` |
| `PHASE3A_DELETE_TEST_USERS` | Separate cleanup approval | Optional | `<unset>` |
| `PHASE4A_RUN_LIVE`, `PHASE4A_LIVE_RUNNER`, `PHASE4A_DISPOSABLE`, `PHASE4A_CONFIRM_DATABASE`, `PGDATABASE` | Attendance test safeguards | Depending on runner | `<runner-value>` |
| `PHASE4A_{ADMIN,MANAGER,EMPLOYEE}_{EMAIL,PASSWORD,UID}`, `PHASE4A_MANAGER_BRANCH_ID` | Accounts and scope | Phase 4 live | `<fixture-value>` |
| `PHASE4A_{EMPLOYEE_OWN,FOREIGN_ATTENDANCE,MANAGER_HISTORICAL,MANAGER_OUTSIDE}_SCHEDULE_ID` | Schedule fixtures | Phase 4 live | `<uuid>` |
| `FNB_XLSX_FIXTURE_DIR` | Workbook test output | Optional | `<local-folder>` |

</details>

## Frontend Setup

```powershell
git clone https://github.com/mydung1233/fnb-attendance.git
cd fnb-attendance
```

For the full shared demo, continue directly to the next section. For a client-only session, run `npm ci`. Check [.env.example](.env.example) and set the public variables in a new local override file if needed. Preserve any existing `.env.local`. Restart Metro after changing public settings.

| Command | Use |
| --- | --- |
| `npm run web` | Start the browser client |
| `npm start` | Start Metro for Expo Go on a real Android or iOS device |
| `npm run android` | Open a connected Android target or emulator |
| `npm run ios` | Open the iOS simulator on macOS |

Client-only commands assume an existing backend. They do not start Python or a tunnel.

## Running the Application

1. Install the [Windows prerequisites](#windows-and-ai-service), clone the repository and enter its root. Obtain the shared demo credentials and confirm consent for the test images and shifts.
2. Configure [ngrok](#ngrok-and-cloudflare) or choose Cloudflare. In PowerShell, verify the tools and run first-time setup.

```powershell
node --version
py -3.11 --version
.\scripts\setup.ps1
```

3. Set `FACE_ENROLLMENT_DUPLICATE_THRESHOLD` in the ignored backend file `ai-service/.env` using the owner-approved value. Startup validates this file automatically. Supply the restricted enrollment password when prompted. Keep this terminal open.

```powershell
.\scripts\start.ps1 -CheckAIConfig
.\scripts\start.ps1 -ConsentedTestData
```

4. If ngrok is unavailable, stop the first session with **Ctrl+C** and use the fallback in the same shell.

```powershell
.\scripts\start.ps1 -ConsentedTestData -Tunnel Cloudflare
```

5. Wait for local verification, public TLS checks, the expected anonymous HTTP 401 and the Metro QR. Open [Web](http://localhost:8081) or [scan the QR](#testing-instructions). Sign in with the **application** account. Verify the correct dashboard and branch before testing attendance.
6. Press **Ctrl+C** in the launcher terminal to stop Metro, the tunnel and the AI service. To forget only the saved Windows enrollment credential, run `.\scripts\start.ps1 -ClearSavedPassword`.

## API Documentation

Paths in each table are relative to its stated origin. User authorization means a valid Supabase `Authorization: Bearer <access-token>` plus applicable role, ownership and branch checks. Supabase clients also send the public API key. See the linked handlers for payloads.

### [AI service](ai-service/app/enrollment.py)

Use `EXPO_PUBLIC_ENROLLMENT_ORIGIN`. With Cloudflare, Web on localhost or 127.0.0.1 at port 8081 calls `http://127.0.0.1:8001` directly. Phones still use the tunnel. Here `{action}` is `CHECK_IN` or `CHECK_OUT`. Capture requests require the consent header where enforced by the handler.

| Method | Endpoint | Description | Authorization |
| --- | --- | --- | --- |
| GET / POST | `/enrollment` | Read own status or submit a pending registration | Eligible user, consent for upload |
| POST | `/face-enrollment-review/{request_id}/verify-photo` | Validate review image integrity | Admin |
| POST | `/face-enrollment-review/{request_id}/approve` or `/face-enrollment-review/{request_id}/reject` | Decide a registration | Admin |
| POST | `/face-enrollment-review/{request_id}/cleanup`, `/face-enrollment-review/orphan-cleanup` | Retry image removal or clean orphaned uploads | Admin |
| POST | `/face-verification` | Compare against own active template | Enrolled user |
| POST | `/face-liveness/{schedule}/{action}`, `/attendance-mvp/{schedule}/{action}` | Start a pose challenge | Scheduled user |
| POST | Append `/{challenge_id}` to either start path | Verify sampled frames | Same user and challenge, consent |
| POST | `/attendance-mvp/{schedule}/{action}/{challenge_id}/submit` | Submit location evidence and verified attendance | Same user, completed attendance challenge |
| POST | `/attendance-finalize` | Separate signed attendance transaction | Bearer token and signed metadata |
| GET / POST | `/health` (GET), `/verify` (POST) | Model readiness and local comparison on [app.main](ai-service/app/main.py), port 8000 only | Local development, no user auth |

### [Supabase Edge Functions](supabase/functions)

Base path `https://<ref>.supabase.co/functions/v1/`.

| Method | Endpoint | Description | Authorization |
| --- | --- | --- | --- |
| POST | `admin-create-employee` | Provision Auth and staff records | Admin |
| POST | `admin-reset-password` | Reset manager or employee password | Admin |
| POST | `admin-places-proxy` | Look up places via Geoapify | Admin |
| POST / GET | `admin-map-tiles` | Issue a ticket / fetch tiles | Admin or scoped manager for ticket, valid ticket for GET |
| POST | `attendance-verify` | Evaluate GPS and optional IPv4 evidence | Active manager or employee assigned to shift |
| POST | `shift-reminder-dispatch` | Process reminders and receipts | `x-shift-dispatch-secret` |

### Selected PostgreSQL RPCs

Base path `https://<ref>.supabase.co/rest/v1/rpc/`. Each name is a separate endpoint.

| Method | Endpoint | Description | Authorization |
| --- | --- | --- | --- |
| POST | `admin_update_employee_record`, `admin_assign_user_to_branch` | Update staff and branch assignments | Admin |
| POST | `admin_face_enrollment_queue`, `my_face_enrollment_decision` | Review queue / own decision | Admin / self |
| POST | `phase3_shift_create`, `phase3_shift_update` | Maintain shift templates | Admin |
| POST | `phase3_availability_period`, `phase3_save_shift_availability` | Read registration period and save availability | Eligible employee for save |
| POST | `phase3_save_schedule_cell`, `phase3_work_schedule_bulk_create_checked`, `shift_task_save` | Plan shifts and tasks | Authorized branch staff with management rights |
| POST | `employee_shift_request_create`, `employee_supplemental_request_create` | Submit shift and attendance requests | Eligible requester |
| POST | `employee_request_respond`, `employee_request_decide` | Respond or decide | Selected colleague / authorized reviewer |
| POST | `attendance_correction_apply`, `attendance_correction_revoke` | Adjust or revoke credited time | Authorized reviewer within scope |
| POST | `timesheet_review`, `sheet_dispatch`, `sheet_reply`, `sheet_decide` | Review, distribute, respond and resolve | Branch reviewer / admin / recipient / scoped reviewer |
| POST | `timesheet_set_closed`, `timesheet_close_early` | Control period closure | Admin |
| POST | `pay_rate_add`, `pay_factor_add`, `payroll_addition_change`, `payroll_change` | Manage hourly rates, overtime, additions and payroll status | Admin |
| POST | `payroll_read`, `payroll_mine` | Branch report / personal payslips | Admin or scoped manager / self |
| POST | `news_feed`, `news_mark_read`, `news_save` | Read, acknowledge and publish posts | Audience members / authorized publishers for save |

## User Manual

Follow one branch and month through the steps below. Vietnamese labels match the interface. See the [Vietnamese user guide](docs/USER_GUIDE_VI.md) for screen-level instructions.

| Step | Role | Action and expected result |
| --- | --- | --- |
| 1. Prepare staff | Admin | Create the branch and department, configure location checks and shift templates, then create the manager and employee. Assign the branch, department and effective hourly rate. |
| 2. Register a face | Employee | Open face registration, review consent and capture a clear photo. Submit once and check for pending status. |
| 3. Review | Admin | Open the face queue and verify the photo. Approve it to activate the template or give a rejection reason so the employee can retry. |
| 4. Register availability | Employee | Select the open week, mark available shifts and save before the cutoff. Availability still requires a manager's assignment. |
| 5. Schedule work | Manager | Select the branch and week, review eligible employees, save shift assignments and add tasks. Check that the new shift appears in the personal schedule. |
| 6. Record attendance | Employee | Open the active shift from Home, grant camera and location access and follow the pose prompts. Check the result, complete tasks and check out by the displayed deadline. |
| 7. Resolve exceptions | Employee → Manager | Open a shift request or use **Yêu cầu bổ sung chấm công** for missing punches. Enter actual times and attach evidence if appropriate. Review the matched shift and decision in notifications. Admin handles manager supplements. |
| 8. Aggregate hours | Manager | Open **Bảng chấm công**, filter by week, department and person, then inspect **Tổng hợp công theo tháng**. Resolve missing records, pending requests and open sessions. Approved corrections preserve original punches. |
| 9. Reconcile | Admin → Employee → Manager | Send the branch month with a deadline. Staff confirm hours or submit feedback. Reviewers apply corrections, reject with a reason or escalate. Check unresolved feedback and confirmation status before closing. |
| 10. Close timesheets | Admin | Document zero-credit cases, clear blockers and close the period. The snapshot locks affected hours. If permitted, reopen with a reason and close again to create a new version. |
| 11. Calculate payroll | Admin | Select the closed month and branch. Resolve missing rates, check regular and overtime hours, set the overtime multiplier, add bonuses and allowances, verify totals and close payroll. |
| 12. Record payment | Admin → Employee | After external payment, select **Đã thanh toán**. Staff can review their payslips and payment status. |

**Request rules.** Swaps and substitutions require eligible colleagues in the same branch and department. Both parties must qualify for both shifts in a swap. The selected colleague responds before management approval. If several shifts match a supplement, the reviewer selects one. A missing checkout requires an existing check-in. Both timestamps can support an approved unscheduled shift.

**Reports.** Weekly and monthly attendance exports contain **Tổng hợp công**, **Chi tiết chấm công** and **Lịch sử điều chỉnh**. Closed periods use their saved version. Web downloads the workbook and mobile opens the share sheet. Payroll has a separate admin export.

## Screenshots

Capture these views with fictional records and conceal identifiers, real faces and secrets. Paths are reserved for future images. Insert each image below its caption when the file exists.

| View to capture | Planned file |
| --- | --- |
| Temporary Metro QR for Testing Instructions | `docs/screenshots/metro-qr.png` |
| Web · Admin dashboard and branch map | `docs/screenshots/web-admin.png` |
| Web · Face review with redacted photo | `docs/screenshots/web-face-review.png` |
| Web · Manager weekly schedule | `docs/screenshots/web-schedule.png` |
| Web · Monthly reconciliation and closing | `docs/screenshots/web-timesheet.png` |
| Web · Payroll totals and additions | `docs/screenshots/web-payroll.png` |
| Android · Employee availability | `docs/screenshots/android-availability.png` |
| Android · Attendance result | `docs/screenshots/android-attendance.png` |
| iOS · Shift request and decision | `docs/screenshots/ios-request.png` |
| iOS · Personal payslip | `docs/screenshots/ios-payslip.png` |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Supabase unreachable or invalid key | Check internet access, project status and the matching URL/key pair. Check for stale shell overrides and restart Metro. |
| Login succeeds but dashboard stays locked | Verify the profile UUID matches the Auth user and the role is valid. Check active employment and branch assignments for restricted screens. |
| Permission denied, `42501` or `PGRST202` | Verify the target project, migration history, RPC grants and RLS policies. Check executor membership and the enrollment permission fix. Keep RLS enabled. |
| Pooler TLS or login failure | Check the project CA, Windows clock, Session Pooler port 5432 and restricted password. Clear a stale saved credential using the command above. |
| Missing Python, invalid venv or unavailable models | Reinstall Python 3.11 x64 if needed, reopen PowerShell and rerun setup with internet access. For `duplicate_check_unavailable`, check the calibrated process variable. |
| ngrok fails to start | Check PATH, `ngrok config check`, domain ownership and the exact HTTPS suffix. Stop any previous agent in its own terminal. |
| Cloudflare DNS error 11001 | Leave the window open. The launcher retries every 5 seconds for up to 180 seconds. For a longer wait use `.\scripts\start.ps1 -ConsentedTestData -Tunnel Cloudflare -DnsTimeoutSeconds 600`. |
| DNS works but Metro has not started | Wait for TLS and route checks. HTTP 401 on anonymous `/enrollment` is expected. Check tunnel forwarding and proxy settings if another status appears. |
| Port 8001 or 8081 occupied | Run `Get-NetTCPConnection -LocalPort 8001,8081 -State Listen` and inspect `OwningProcess`. Stop the previous demo from its terminal before retrying. |
| Expo Go cannot open the QR | Verify SDK compatibility, private-network firewall access for Node.js, LAN reachability and the latest Metro QR. The AI tunnel does not carry Metro traffic. |
| Camera or GPS denied | Restore app or browser permissions, enable precise location and use localhost on Web. Check shift timing, approved face status, lighting, branch radius and optional IP policy. |

## Authors

| Member name | Student ID (MSSV) | Class |
| --- | --- | --- |
| [Member 1] | [Student ID] | [Class] |
| [Member 2] | [Student ID] | [Class] |

**Instructor** — [Instructor name]

**Course** — Cross-Platform Development (Phát triển đa nền tảng)
