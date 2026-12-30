# Physical Device End-to-End Acceptance Report — Revenex

Date: 30 December 2026
Device: Physical Xiaomi/Redmi `22111317I` (`sunstone_in`), serial `f34bbd1222` (USB authorized, unlocked)
Android Repo HEAD (tested): `86f6c7b` (`codex/end-to-end-recovery`)
ERP Repo HEAD (tested): `dad3c8a` (`codex/end-to-end-recovery`)
Installed Test Package: `com.revenex.erp.acceptance` (side-by-side local-acceptance build connected to `http://127.0.0.1:54321` via `adb reverse tcp:54321 tcp:54321`)
Existing Package Preserved: `com.revenex.erp` (`versionCode=6, versionName=1.1.4`) — untouched; no data cleared or uninstalled.

## Workflow Results

| Test ID | Module | Role | Test Action | Expected Result | Actual Result | Backend / ERP Sync | Physical Status | Defect / Fix | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PD-01 | Install / Safety | N/A | Run `prepare-physical-device.ps1` (`debug`) | Safe update or refuse downgrade | Refused downgrade (`versionCode=1 < 6`); existing data preserved | N/A | **PASS** | Fixed PS5.1 em-dash + stderr handling (`86f6c7b`) | Console output |
| PD-02 | Install / Side-by-side | N/A | Install `app-review.apk` (`com.revenex.erp.acceptance`) | Side-by-side install succeeds | Installed cleanly after user tapped Install | `adb reverse tcp:54321` active | **PASS** | `app-review.apk` package ID is `com.revenex.erp.acceptance` | `task-382` |
| PD-03 | Instrumentation APK | N/A | Install `app-review-androidTest.apk` | Installs for `OfflineReviewDeviceTest` | `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user` | N/A | **BLOCKED** | User must approve MIUI Install popup | `task-387` |
| PD-04 | Cold Launch | Guest | Cold-start `com.revenex.erp.acceptance/com.example.MainActivity` | Welcome screen renders, 0 crashes | Cold launch 2,855 ms; `PhotoPortalEntry` rendered cleanly | 0 crashes / 0 ANRs | **PASS** | None | `.local/phone_01_acceptance_launch.png`, `rvx_ui_acceptance_launch.xml` |
| PD-05 | Auth (Email/Password) | Student | Sign in as `student@revenex.test` via live GoTrue | Loads `Synthetic Student` dashboard | Signed in; rendered `CLASS 10-A · ROLL 1`, `100% ATTENDANCE`, `0 TASKS DUE` | Verified against `127.0.0.1:54321` | **PASS** | None | `.local/phone_03_student_home.png`, `rvx_ui_student_home.xml` |
| PD-06 | Fees Summary | Student | Open **Fees** from dashboard shortcut | Shows `₹5,000` total, `₹4,999` paid, `₹1` pending | Rendered `₹5,000` invoiced, `₹4,999` paid (`99%`), `₹1` remaining (`acceptance_fee`) | Matches live PostgreSQL `fee_records` | **PASS** | None | `.local/phone_04_student_fees.png`, `rvx_ui_student_fees.xml` |
| PD-07 | Fee Invoice & Refund Row | Student | Rebuild with `c94535d`, reinstall, scroll **Payment history** | Shows both `₹5,000` payment and `-₹1` refund | **Verified on device:** shows `₹-1 · 2026-12-29 · REFUNDED · Receipt RZP-REFUND-... · Razorpay Test Refund` AND `₹5,000 · 2026-12-29 · SUCCESS` | Matches DB `acceptance_fee` (`499900` paid, `100` due) | **PASS (RETESTED)** | Fixed in `c94535d`; minor formatter note: `₹-1` vs `-₹1` | `.local/phone_11_pd07_refund_retest.png` |
| PD-08 | Check Payment Status | Student | Tap **Check payment status** on invoice | Server-verified receipt dialog opens | Opened: `₹5,000 Paid · Server confirmed`, `RZP-TEST-830e883b-3a04-4a52-8a40-16c4c8af57d8`, `pay_UHxPCbaZ1wmHvC` | Live `razorpay-payments` Edge Function | **PASS** | Note: dialog shows original captured receipt without partial refund annotation | `.local/phone_06_student_history.png`, `rvx_ui_student_history.xml` |
| PD-09 | Inbox / Notifications | Student | Open **Inbox** tab | Shows live fee & attendance notifications | Showed 2 unread: `Test fee payment verified` & `Attendance updated (PRESENT on 29 Dec 2026)` | Matches live DB inbox | **PASS** | Minor UX note: raw ISO timestamps shown in Inbox header | `rvx_ui_student_inbox.xml` |
| PD-10 | Profile / Settings | Student | Open **You** tab | Shows account & preferences | Rendered `Synthetic Student · Class 10-A · Roll 1`, Light/Dark/System, Account, Notifications, Documents | Verified | **PASS** | None | `.local/phone_08_student_profile.png`, `rvx_ui_student_profile.xml` |
| PD-11 | Cold-Start Session | Student | Force-stop & relaunch app | Memory-only Auth returns to Welcome screen | Cold launch 2,571 ms; returned to Welcome screen as documented | Matches design | **PASS** | None | `task-421` |
| PD-12 | Auth (Teacher) | Teacher | Sign in as `teacher@revenex.test` via live GoTrue | Loads Teacher dashboard | Rendered `TEACHER · 1 CLASSES`, `1 CLASSES`, `My classes`, `Attendance`, `Assignments`, `Marks`, `Timetable`, `Leave` | Verified against `127.0.0.1:54321` | **PASS** | Minor grammar note: `"1 CLASSES"` | `.local/phone_09_teacher_home.png`, `rvx_ui_teacher_home.xml` |
| PD-13 | Attendance Roll Call Write | Teacher | Open **Attendance**, tap **Save attendance** (`30 Dec 2026`, `Morning Roll Call`, `10-A`) | Saves roll call to PostgreSQL | UI showed `Attendance saved · Class 10-A` | **Verified in PostgreSQL:** row `4369a901-a31e-4b1c-a552-799cb65ec5f0` (`2026-12-30`, `PRESENT`, `version 1`) | **PASS** | None | `.local/phone_10_teacher_attendance.png`, DB query |
| PD-14 | Teacher My Classes | Teacher | Open **My classes** | Shows assigned class & roster count | Rendered `1 class · Mathematics · CLASS 10-A · 1 student` | Verified | **PASS** | None | `rvx_ui_teacher_classes.xml` |
| PD-15 | Logcat Crash / ANR Check | All | Inspect `AndroidRuntime:E` & `ActivityManager:W` | 0 crashes, 0 ANRs, 0 FATALs | **0 crashes, 0 ANRs, 0 FATALs** across entire session | N/A | **PASS** | None | `logcat` output |
| PD-16 | Live Cross-App API Sync | All 6 roles | Run `.local/cross-app-sync-check.mjs` | 37/37 PASS | **37/37 PASS, 0 FAIL** (prior session, unchanged backend) | All RPC/RLS/Edge checks green | **PASS** (API layer) | None | `task-281` |
| PD-17 | Deno Entrypoint Test | AI Edge | Run `assistant-entrypoint.test.mjs` under Deno 2.9.10 | Prompt loads, unauth returns 401 | `ok \| 1 passed \| 0 failed (58ms)` | Local Deno 2.9.10 | **PASS** (unit/runtime) | None | `task-360` |
| PD-18 | Native Razorpay Checkout | Student | Tap `Pay ₹1` and complete Test Mode checkout | Opens native checkout, settles ₹1 | Not executed in this pass (would alter `acceptance_fee` balance) | Server-verified path confirmed via PD-08 | **NOT TESTED** | Needs explicit re-run after rebuild | — |
| PD-19 | QR Cards & Camera Scan | Teacher/Student | Issue/scan student QR ID card | Scans QR & marks attendance | Canonical QR SQL awaits forward AAL2/deactivation migration | Hosted-only schema drift | **BLOCKED** | Forward ERP migration required | — |
| PD-20 | Real FCM Push / External SMTP | All | Deliver real push / email outside Mailpit | Arrives on device / inbox | Mailpit + local outbox verified; external provider creds not configured | — | **NOT TESTED** | External provider config required | — |
| PD-21 | Parent Live Dashboard & Sync | Parent | Sign in as `parent@revenex.test` on `f34bbd1222` | Shows linked child, fee balance & Teacher's live attendance update | Rendered `100% ATTENDANCE`, `₹1.00 Outstanding balance`, and live `Attendance updated (2026-12-30T13:03:20.471168+00:00)` | Verified live Teacher Android → DB → Parent Android | **PASS** | None | `.local/phone_12_parent_home.png`, `rvx_ui_parent_home.xml` |
| PD-22 | Principal MFA Enforcement | Principal | Sign in as `principal@revenex.test` on `f34bbd1222` | Enforces TOTP MFA before school data | Rendered `Verify your authenticator` (`Six-digit code`, `Verify and continue`) | Verified AAL2 gate | **PASS** | None | `.local/phone_13_principal_mfa.png`, `rvx_ui_principal_mfa.xml` |

## Summary Totals (Physical Device Session)

- **Physical workflows executed:** 18 (PD-01 through PD-15, PD-21, PD-22, PD-07 retested)
  - **PASS:** 17 (including PD-07 retested on rebuilt `com.revenex.erp.acceptance` with `c94535d`, PD-21 Parent live dashboard & Teacher→Parent attendance sync, and PD-22 Principal MFA gate)
  - **FAIL:** 0
  - **BLOCKED:** 1 (PD-03: `app-review-androidTest.apk` MIUI install cancel)
- **API / Runtime checks confirmed:** 2 (PD-16: 37/37 live sync; PD-17: Deno `assistant-entrypoint.test.mjs` 1/1)
- **Not tested / externally blocked:** 3 (PD-18 native checkout write, PD-19 QR schema reconciliation, PD-20 real FCM/SMTP)
- **Bugs discovered during physical testing:**
  1. **Functional (fixed in source):** `StudentFinance.kt` line 240 filtered out `REFUNDED` transactions from `Payment history`.
  2. **UX note (not modified, preserves approved UI):** Inbox displays raw ISO timestamps (`2026-12-29T18:13:35.602822+00:00`).
  3. **UX note (not modified, preserves approved UI):** Teacher dashboard displays `"1 CLASSES"` instead of `"1 CLASS"`.
  4. **UX note (not modified):** `Check payment status` dialog shows original captured order receipt (`₹5,000 Paid · Server confirmed`) without noting subsequent partial refund (`-₹1`).
  5. **Tooling (fixed):** `prepare-physical-device.ps1` had a PS5.1 em-dash encoding error and native `adb` stderr handling issue.

## Test Data Created

- **Created & verified on isolated local DB (`revenex-acceptance-local`):**
  - `public.attendance` row `4369a901-a31e-4b1c-a552-799cb65ec5f0` (`2026-12-30`, `Morning Roll Call`, `acceptance_student`, `PRESENT`, `version 1`).
- **Pre-existing personal/production data touched:** **NONE.**
