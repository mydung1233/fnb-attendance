# Phase 4.4.2E local AI service

For the current graduation demo, follow the [root README](../README.md) and use
`scripts/start.ps1 -ConsentedTestData`. The sections below retain the Phase 4
development setup, historical acceptance boundaries, and standalone model
diagnostics. Statements about pending migrations and disabled attendance in
those sections describe the earlier Phase 4 configurations.

This Windows Python 3.11 service provides `GET /health` and a local development `POST /verify` on the documented loopback binding. DeepFace uses ONNX Runtime's CPU execution provider for FaceNet512 and Fasnet. No TensorFlow, PyTorch, GPU, database, or Expo integration is required. Real attendance remains disabled and `PUBLIC_IPV4_TRUST_NOT_ESTABLISHED` remains in force.

## PowerShell setup and API

From the repository root, create the environment only if it is missing.

```powershell
Set-Location ai-service
if (-not (Test-Path .\.venv\Scripts\python.exe)) {
  if (Get-Command py -ErrorAction SilentlyContinue) {
    py -3.11 -m venv .venv
  } else {
    & "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe" -m venv .venv
  }
}
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

From another PowerShell terminal, run `Invoke-RestMethod http://127.0.0.1:8000/health | ConvertTo-Json -Depth 3`. HTTP 200 and `api: available` mean the HTTP service responds. `models_ready` becomes true only after both models initialize with the CPU provider. It does not signal that image inference, identity matching, or liveness has been tested. A missing venv dependency, CPU provider, model cache, or model weight is reflected in the individual model status. Restart the API after preparing weights.

## Local 1:1 comparison

```powershell
curl.exe --silent --show-error http://127.0.0.1:8000/verify `
  -F "reference=@C:\path\to\authorized-reference.png" `
  -F "capture=@C:\path\to\authorized-capture.png"
```

Send exactly two authorized images. The service detects JPEG (including JFIF) or PNG from the bytes, accepts at most 10 MiB per file, and limits decoding to 4096 pixels per side and 16 million total pixels. The bounded multipart parser keeps both files in memory. Each image must have exactly one detectable face. Both inputs use the same detector, alignment and DeepFace `base` normalization.

FasNet screens the capture only, using its detected face region in the original decoded image. The response carries the model's `is_real` classification and `score` separately from `face_match`. The score is the average softmax score of the two FasNet models for the winning class. A high score can accompany a spoof classification and does not establish liveness. A spoof result returns HTTP 422 with `code: spoof_detected` and null comparison fields because matching was skipped. Missing models return HTTP 503. Inference failures return HTTP 500. [DeepFace ONNX FasNet implementation](https://github.com/serengil/deepface/blob/v0.0.103/deepface/models/spoofing/onnx/FasNet.py)

The FaceNet512 cosine threshold is **0.30**, read at runtime from DeepFace 0.0.103 and applied as `distance <= threshold`. A mismatch returns HTTP 200 with `face_match: false`. `liveness_verified` is always false. [DeepFace thresholds](https://github.com/serengil/deepface/blob/v0.0.103/deepface/config/threshold.py)

YuNet is the development default. For comparison, set `$env:FACE_VERIFY_DETECTOR = 'opencv'` before starting Uvicorn. Use `Remove-Item Env:FACE_VERIFY_DETECTOR` to restore the default. YuNet readiness appears in `/health` when selected. Prepare its weights explicitly if needed with the download command below while YuNet is selected. [OpenCV YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)

## Enrollment foundation

`FaceService.prepare_enrollment` requires consent, validates one capture, screens it with FasNet and returns an in-memory 512-component template with recognizer, detector and preprocessing metadata. A new enrollment is saved as `PENDING`; its image remains in a private Storage bucket only until review. The separate enrollment listener validates each Supabase access token against the project's Auth user endpoint and derives identity from the returned user ID.

Only Admins can view the signed, short-lived review image and decide the request. The AI service verifies the stored image's SHA-256 against the bytes used for enrollment before issuing the review image and again before approval. Storage policy prevents replacing a linked image. Approval compares the pending face again against all other pending and active templates while holding the global registry lock, then copies the template into the existing active table in the same transaction. Rejection requires a reason and clears the pending embedding. Both decisions trigger an in-app notification and delete the private image; the database clears its path only after Storage metadata confirms the object is absent. Failed deletions remain in an Admin cleanup queue. Unlinked uploads older than one hour also appear there for cleanup; model and duplicate-check rejections happen before upload. Existing active templates remain valid and do not require re-enrollment. Attendance continues to read only the active table. The executor has no direct table privileges and the legacy immediate-insert RPC is revoked.

### Windows setup without psql

Download the official project CA from Supabase **Database Settings → SSL Configuration**. Save it locally outside the repository. From the repository root, run the following in an interactive PowerShell terminal. The first block replaces the existing unconfigured loopback listener only if its command matches the enrollment listener. Stop an existing configured listener with Ctrl+C in its own terminal.

```powershell
$ca = (Resolve-Path -LiteralPath (Read-Host 'Full path to the downloaded Supabase CA')).Path
$listeners = @(Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue)
foreach ($listener in $listeners) {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
  if ($listener.LocalAddress -ne '127.0.0.1' -or
      $process.CommandLine -notmatch ' -m uvicorn app\.enrollment:app --host 127\.0\.0\.1 --port 8001(?:\s|$)') {
    throw 'Port 8001 is occupied by an unexpected process.'
  }
}
foreach ($listener in $listeners) { Stop-Process -Id $listener.OwningProcess -ErrorAction Stop }
Set-Location ai-service
.\.venv\Scripts\python.exe -m app.setup_enrollment --ca-file $ca --set-password
```

Enter a random enrollment password from your password manager twice, then enter the hosted `postgres` password at the hidden prompt. The script uses the project's direct hostname and verifies the CA, hostname, session identity, and server TLS status. It submits PostgreSQL's precomputed SCRAM verifier instead of plaintext SQL. The verifier is sensitive, so keep SQL diagnostics and traces off. It verifies the restricted login and starts the enrollment listener on port 8001. Credentials stay in the running Python process. On later starts, omit `--set-password` and supply only the existing enrollment password. [Supabase CA setup](https://supabase.com/docs/guides/platform/ssl-enforcement) · [PostgreSQL SCRAM verifier format](https://www.postgresql.org/docs/17/catalog-pg-authid.html)

### Owner activation checklist

1. Review pending migrations in order, including `202612220006_face_enrollment_duplicate_guard.sql` and `202612220007_face_enrollment_admin_review.sql` after the face-enrollment foundation and template-read migrations. Resolve OWN-04 and obtain separate migration deployment authorization before applying anything. Compare hosted migration history to the expected baseline using approved read-only checks. Once separately authorized, apply only the reviewed migrations in order with a verified principal and verify the attendance boundary remains disabled. Do not use an unrestricted migration push to activate enrollment.
2. Verify the face-enrollment migrations' grants and roles on the development project. Provision a dedicated PostgreSQL login that inherits only `face_enrollment_executor`, has no ownership or elevated attributes, and cannot directly read or write either biometric table. Run the updated setup verifier to confirm required RPC execution, no direct table access, and no execute permission on the legacy immediate-insert RPC. Confirm ordinary authenticated and service roles cannot query templates. Ensure PostgreSQL logging and monitoring do not record bind parameters, error details containing row data, or biometric payloads. Use the project's verified database hostname, CA, and a network-reachable connection route. [Supabase database connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres)
3. Set server-only environment values `ENROLLMENT_SUPABASE_URL`, `ENROLLMENT_SUPABASE_PUBLIC_KEY`, `ENROLLMENT_DATABASE_URL`, and `ENROLLMENT_DATABASE_CA_FILE`. Use a PostgreSQL URI with the dedicated login (`postgresql://USER:PASSWORD@HOST:PORT/DATABASE`, with special characters percent-encoded and no query parameters) and a local PEM file for the project's CA. The driver requires TLS and validates the database certificate and hostname. Set `ENROLLMENT_INGRESS_HOST` to the precise enrollment hostname and `ENROLLMENT_WEB_ORIGINS` to a space-separated allowlist of the actual Web app origins. After evaluating authorized validation samples, set the server-only `FACE_ENROLLMENT_DUPLICATE_THRESHOLD` to the separately calibrated cosine-distance cutoff (finite value from 0 through 2). There is deliberately no default; enrollment fails closed until the cutoff is configured. Do not copy the 1:1 verification threshold without calibration. Keep the database password, threshold and tunnel credentials outside Expo configuration and Git.
4. Run the separate listener from `ai-service`.

   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn app.enrollment:app --host 127.0.0.1 --port 8001 --no-proxy-headers --no-access-log --limit-concurrency 8
   ```

5. After separate authorization to expose development enrollment and Admin review, use a named Cloudflare Tunnel with a Cloudflare account and a domain on Cloudflare. Route only the exact enrollment path `/enrollment` and review paths `/face-enrollment-review/<UUID>/(approve|reject|cleanup|verify-photo)` plus `/face-enrollment-review/orphan-cleanup` on the enrollment hostname to `http://127.0.0.1:8001`, with a catch-all `http_status:404`. Keep port 8000 off the tunnel. Require HTTPS at the edge, disable caching for enrollment and review, and keep body logging off. Confirm the Windows connector and Python listener share the same loopback host. Cloudflare terminates the public HTTPS connection, so obtain authorization for that data path before sending biometric captures. [Named tunnel setup](https://developers.cloudflare.com/tunnel/get-started/) · [Tunnel cost and routing FAQ](https://developers.cloudflare.com/cloudflare-one/faq/cloudflare-tunnels-faq/)
6. Set only the HTTPS hostname origin in `EXPO_PUBLIC_ENROLLMENT_ORIGIN` and rebuild or restart Expo. On Web use an allowlisted origin and a secure camera context. Before sending test images, verify that unauthenticated enrollment is rejected, unsupported origins are denied by CORS, and `/verify` and `/health` return 404 on the public hostname. Then verify consent, genuine enrollment, duplicate rejection, spoof rejection, deletion, and authorized re-enrollment on Web, Android and iOS with authorized samples.

The original Quick Tunnel rule limited use to connectivity checks because the hostname is public and temporary and Cloudflare terminates HTTPS. The owner approved a supervised development exception for explicitly consented test captures. The demo opts in explicitly, restricts the hostname to the active tunnel URL, allows Web only at `http://localhost:8081`, keeps the listener on loopback and exposes the enrollment app only. It keeps JWT identity, enrollment consent, restricted DB access, TLS verification, disabled access logging and the existing image and template privacy controls. The tunnel and listener stop at the end of the launcher session. Use an existing development test account and its own consented capture. Do not use the temporary tunnel for regular enrollment. [Quick Tunnel conditions](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

From the repository root, start the supervised demo with the existing Supabase CA file and Cloudflare connector. The installed connector and downloaded CA locations have defaults with optional `-Cloudflared` and `-CaFile` overrides.

```powershell
.\scripts\start-enrollment-demo.ps1 -ConsentedTestData
```

On first startup, enter the existing enrollment password at the hidden local prompt. After authentication and permission checks pass, answer `y` to remember it in Windows Credential Manager. Subsequent runs use the saved password for the same Windows user, including after reboot. If the pooler rejects it, enter the current password. The saved entry is replaced only after the new password passes verification. To remove the saved entry without starting the demo, run `./scripts/start-enrollment-demo.ps1 -ClearSavedPassword`. This does not reset the database password or delete face enrollment.

The launcher checks public HTTPS rejects unauthenticated enrollment and returns 404 for the other AI routes. It then configures Expo with the live HTTPS origin and opens Web, while Metro shows the QR code for Android and iOS Expo Go. Sign in with the development test account, open face enrollment, give consent, capture and submit one photo. Verify the enrolled state in the UI. Press Ctrl+C to end the demo.

### Phase 4.4.3 · Self-verification for attendance

The enrollment listener also provides authenticated `POST /face-verification`. The bearer token identifies the employee. The service reads only that employee's private active template, rejects a missing template, screens one capture with FasNet, and compares FaceNet512 embeddings at the existing cosine threshold of 0.30. The response contains only the match flag and `liveness_verified: false`. The endpoint does not record attendance or persist capture bytes. Active liveness and replay protection remain pending.

On the authorized development project, review and apply only [the template-read migration](../supabase/migrations/202612060001_phase4_face_verification_template_read.sql) through the SQL editor after confirming enrollment is already present. Do not run a blanket migration push: the deferred attendance boundary is outside this feature. The new function is granted only to the existing restricted enrollment executor. Keep the existing enrollment startup command. For a named tunnel supporting both features, allow only `/enrollment`, `/face-verification`, `/face-enrollment-review/<UUID>/(approve|reject|cleanup|verify-photo)`, and `/face-enrollment-review/orphan-cleanup`; keep the catch-all 404.

Sign in as an enrolled test EMPLOYEE or MANAGER and open **Chấm công vào / ra → Xác minh khuôn mặt**. On Web use localhost or HTTPS, and on Android/iOS use Expo Go. With explicitly consented test data, try a genuine capture from the account owner, then a different consenting person's face, then a printed or displayed test photo. Compare the reported match, mismatch or spoof outcome with the expected outcome. The heuristic may misclassify a capture. A face match does not activate either attendance button.

### Phase 4.4.4 · Active challenge on the attendance screen

The owner confirmed the five Phase 4.4.3 physical checks before this change. The attendance screen now uses the combined face and head-movement challenge. The earlier single-image endpoint remains available for its existing callers; it always reports `liveness_verified: false` and does not authorize attendance.

1. Restart with `./scripts/start.ps1 -ConsentedTestData`. Use an enrolled EMPLOYEE or MANAGER with a personal, non-cancelled schedule. Choose the schedule and **Đồng ý và xác minh vào ca** or **Đồng ý và xác minh ra ca**.
2. On Web use localhost. On iPhone and Android use the Metro QR in Expo Go. Follow each displayed instruction, keep the phone upright, turn moderately to your own left or right as requested, and press **Chụp khung hình** once in each of the five poses. The final capture submits the sequence.
3. With consented samples, test the genuine sequence, reverse the requested turns, and repeat a static pose or test photo. For expiry, wait 90 seconds after the challenge starts and restart. The local API tests exercise reuse and simultaneous consumption without needing to resubmit biometric data manually. The real check-in and check-out buttons remain disabled.

Challenges last 90 seconds and are bound to the JWT-derived user, action, personal schedule and enrollment revision. The single API process consumes each challenge under a lock before reading the upload. A retry requires a fresh challenge. An in-memory cache rejects byte-identical frames within a sequence and recent uploads from the same user. Restarting the service invalidates outstanding challenges and clears the cache. This design is for one development worker and requires no migration or additional database privilege.

The backend checks ordered yaw using YuNet's eye and nose landmarks in unmirrored captures. It requires one face, applies FasNet and compares FaceNet512 embeddings with the enrolled template and first frame at the 0.30 cosine threshold. The server keeps frames in memory only. Native captures use temporary camera cache files that the app removes during normal completion or cancellation. These are sampled poses, so the service cannot prove continuous motion or prevent sophisticated video replay, deepfakes or camera injection. Physical verification of the new sequence and angle thresholds remains pending. [Expo Camera](https://docs.expo.dev/versions/v58.0.0/sdk/camera/) · [OpenCV YuNet landmarks](https://docs.opencv.org/4.x/df/d20/classcv_1_1FaceDetectorYN.html)

For normal enrollment startup, the helper reads the linked project's Session Pooler hostname from `supabase/.temp/pooler-url`, checks IPv4 and TLS on port 5432, and authenticates as `face_enrollment_login.bxsnyhzcewnzkpcvumlo`. The database driver requires certificate and hostname verification on the client-to-pooler connection. PostgreSQL must report `face_enrollment_login` for both `current_user` and `session_user`, and the existing permission checks still apply. The pooler-to-PostgreSQL connection's `pg_stat_ssl` row is separate from the client TLS check. If validation fails, the startup error identifies the failed check without printing database identities, credentials or database error text. Use the existing password at the hidden prompt. From `ai-service` with the approved named tunnel already running:

```powershell
$env:ENROLLMENT_WEB_ORIGINS = 'http://localhost:8081'
.\.venv\Scripts\python.exe -m app.setup_enrollment --ca-file '<CA file path>' --origin 'https://your-enrollment-host'
```

In a second PowerShell terminal at the repository root, start Web and the Android/iOS Expo Go session together.

```powershell
.\scripts\start-enrollment-expo.ps1 -Origin 'https://your-enrollment-host'
```

Open the Web URL or scan the same Metro QR code in Expo Go. The script passes the public origin only to the Expo session and preserves `.env.local`.

## Compare detectors with authorized samples

Run from `ai-service` with both detector caches prepared. The script compares each supplied capture against one reference. Omit an argument when the sample is unavailable. Omitted categories report `NOT RUN`. Use `--unconfirmed` when identity or capture type is unknown.

```powershell
.\.venv\Scripts\python.exe -m app.validate_samples --reference 'C:\face-test\reference.png' `
  --same-person 'C:\face-test\same.png' --different-person 'C:\face-test\different.png' `
  --genuine 'C:\face-test\camera.png' --printed-photo 'C:\face-test\print.png' `
  --screen-photo 'C:\face-test\screen.png'
```

Use consented, owner-confirmed samples. Genuine samples should come directly from the camera. For replay tests, photograph a printed photo or a photo displayed on a separate screen. The script reports model outputs and timing without saving images or embeddings.

For local diagnostics, set `$env:FACE_VERIFY_DIAGNOSTICS = '1'` before starting Uvicorn. Diagnostics log the processing stage and exception class. Responses use stable error codes and omit filenames, embeddings, image content, and stack traces. Keep the binding on `127.0.0.1` with proxy headers disabled. Keep the endpoint off LAN and public tunnels.

## Model preparation and optional inference

```powershell
# Explicitly allow downloading required model graphs into the ignored cache.
.\.venv\Scripts\python.exe -X utf8 -m app.smoke --download-models

# Check cached model initialization without allowing downloads.
.\.venv\Scripts\python.exe -m app.smoke

# Optional. Point to your own explicitly authorized local test image.
.\.venv\Scripts\python.exe -m app.smoke --image 'C:\path\to\authorized-test-image.jpg'
```

The last command accepts a JPEG or PNG of at most 10 MiB and expects one detectable face. It runs Fasnet and FaceNet512 in memory and prints completion or a sanitized failure. It does not save the input or embeddings, publish similarity/spoof scores, or print an attendance verdict. With no authorized image, it reports image inference as `NOT RUN`. Fasnet here is still-image anti-spoofing. Actual liveness acceptance needs separate evaluation.

The explicit download uses the ONNX graph sources configured in DeepFace v0.0.103. API startup uses the local cache under `.cache/.deepface/weights`.

- FaceNet512 uses `facenet512_weights.onnx` from the [DeepFace model release](https://github.com/serengil/deepface_models/releases/tag/v1.0), with the [DeepFace maintainer's mirror](https://huggingface.co/serengil/deepface) as configured upstream.
- Fasnet uses `2.7_80x80_MiniFASNetV2.onnx` and `4_0_0_80x80_MiniFASNetV1SE.onnx` from the same sources.
- The pinned OpenCV 4.x wheel includes the local Haar detector used to crop the authorized sample.

DeepFace code is [MIT](https://github.com/serengil/deepface/blob/v0.0.103/LICENSE). Upstream [FaceNet code](https://github.com/davidsandberg/facenet/blob/master/LICENSE.md) is MIT, and [Silent-Face-Anti-Spoofing code](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing/blob/master/LICENSE) is Apache 2.0. The upstream code licenses do not independently establish the rights and consent for every training image or converted weight. Review the exact weights and dataset terms before redistribution or real deployment. Keep the model cache, authorized images, embeddings and credentials out of Git.

## Direct HTTPS attendance listener

Run the separate FastAPI listener with a TLS certificate and private key you already control. Run the command from this directory.

```powershell
.\.venv\Scripts\python.exe -m app.direct_https --host 127.0.0.1 --port 8443 --certificate 'C:\path\certificate.pem' --key 'C:\path\private-key.pem'
```

The listener terminates TLS in Uvicorn with proxy headers disabled and uses the TCP peer address. A loopback or private LAN peer receives HTTP 403. A public unicast IPv4 peer receives HTTP 503 while attendance is disabled. The endpoint has no database writer. A usable public ingress requires clients to reach the listener directly so the socket peer represents their internet egress. The launcher leaves the enrollment service separate and requires no new domain or paid infrastructure.
