# Physical Device Test Checklist — Revenex Android

Status: **IN PROGRESS / BLOCKED ON USB INSTALL PERMISSION** (phone `f34bbd1222` / `22111317I` connected and authorized; `adb reverse tcp:54321` active; existing `com.revenex.erp` v1.1.4 `versionCode=6` launched with 0 crashes/ANRs in logcat).
- `app-debug.apk` (`versionCode=1`) safely refused to downgrade `com.revenex.erp` (`versionCode=6`).
- Side-by-side `app-review.apk` (`com.revenex.erp.review`) returned **`INSTALL_FAILED_USER_RESTRICTED: Install canceled by user`** — enable **Install via USB** in Developer Options on the phone and approve the popup to proceed.
Prepared APKs in `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\`:
- Debug APK: `debug\app-debug.apk` (30,346,764 bytes, built 29 Dec 2026)
- Offline Review APK: `review\app-review.apk` (29,543,168 bytes)
- Review AndroidTest APK: `androidTest\review\app-review-androidTest.apk` (960,446 bytes)

## Pre-flight Setup (USB connected)

Run the automated non-destructive preparation script (checks ADB, APK boundary, local backend health, sets `adb reverse tcp:54321 tcp:54321`, installs as update preserving user data, launches app):

```powershell
powershell -ExecutionPolicy Bypass -File "D:\VS Code\REVENEX-Android-App\scripts\prepare-physical-device.ps1"
```

*(Dry-run verified without phone: ADB found, APK boundary passed, local Auth health HTTP 200, cleanly exits code 5 when no USB device is attached.)*

Or step-by-step manually:

1. Enable **Developer Options → USB Debugging** and **Install via USB** (earlier install returned `INSTALL_FAILED_USER_RESTRICTED`).
2. Verify device connection:
   ```powershell
   adb devices
   ```
3. Install APK as an update (do NOT uninstall existing school/demo data if present):
   ```powershell
   adb install -r "D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\debug\app-debug.apk"
   ```
4. For isolated local Supabase (`127.0.0.1:54321`) testing, forward port over USB:
   ```powershell
   adb reverse tcp:54321 tcp:54321
   ```

## Acceptance Checklist

| # | Test Case | Expected Result | Status | Notes |
| --- | --- | --- | --- | --- |
| 1 | Cold launch | App opens cleanly without crash or ANR | NOT TESTED | |
| 2 | Offline demo — Principal dashboard | Opens `principal_dashboard_list`, cards render | NOT TESTED | Covered on emulator separately |
| 3 | Offline demo — Teacher dashboard | Opens `teacher_dashboard_list`, classes render | NOT TESTED | Covered on emulator separately |
| 4 | Offline demo — Student dashboard | Opens `student_dashboard_list`, schedule/fees render | NOT TESTED | Covered on emulator separately |
| 5 | Offline demo — Parent dashboard | Opens `student_dashboard_list` with child context | NOT TESTED | Covered on emulator separately |
| 6 | Published Report Card PDF export | Saves PDF to Downloads; renders 1 page; rejects unpublished/cross-school | NOT TESTED | |
| 7 | Cloud Sign-in (Email + Password) | Authenticates Student, Parent, Teacher against Supabase | NOT TESTED | |
| 8 | Cloud Sign-in (School Code + Login ID) | Resolves via `login-id` Edge Function and opens session | NOT TESTED | |
| 9 | Principal MFA (TOTP) | Prompts 6-digit code, reaches AAL2 before school data opens | NOT TESTED | |
| 10 | Attendance mark (Teacher) → ERP Parent | Saving roll call appears in ERP Parent portal after reload | NOT TESTED | JVM adapter verified |
| 11 | Attendance correction (ERP) → Android | Refreshing Android shows updated status and version | NOT TESTED | |
| 12 | Razorpay Test Mode Checkout | Standard Checkout opens, completes demo bank success, 1 receipt | NOT TESTED | Web checkout verified |
| 13 | Fee ledger after refund | Shows ₹4,999 paid, ₹1 due, refund transaction | NOT TESTED | JVM adapter verified |
| 14 | Camera & QR scan | Camera permission prompt & QR read (once canonical QR merged) | BLOCKED | Needs canonical QR source |
| 15 | Document upload & inspection | PDF/image upload passes `inspect-document`, private URL works | NOT TESTED | |
| 16 | Push notification permission | Android 13+ permission prompt + `push_devices` registration | NOT TESTED | Needs real FCM config |
| 17 | Offline interruption & recovery | Graceful banner on network drop; recovers when reconnected | NOT TESTED | |
| 18 | Cold start session behavior | Documented: Auth sessions are memory-only; cold start requires sign-in | NOT TESTED | Confirm expected UX |
