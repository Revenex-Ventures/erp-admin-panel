# Revenex final push decision

Updated: 31 December 2026. Branch: `codex/end-to-end-recovery` in both local repositories. **Do not push or deploy yet.** This decision supersedes the earlier device and service blockers in the [overnight release report](REVENEX_FINAL_OVERNIGHT_RELEASE_REPORT.md).

## Current verified result

- The latest acceptance APK (`app-review.apk`, SHA-256 `99E38F0BC4FAF7C07B094AD70295EE1D3512D53DF532F5CA2D2D800227D07E22`) installed on the authorized phone with `adb install -r`; app data was retained. It launched with no fatal exception or ANR in the captured log window. The phone disconnected before latest-build role dashboard checks.
- Isolated `admin-accounts` changed from HTTP 503 to authenticated HTTP 200 using a dedicated demo Edge worker with `ADMIN_ACCOUNTS_ENABLED=true` and `REVENEX_DEMO_STACK=true`. Its original worker and all database volumes were preserved. HTTP 200 persisted after a worker restart.
- Actual ERP browser: disposable Teacher account created with a section assignment, reloaded, deactivated, reloaded, reactivated, and deactivated again. A synthetic student was enrolled through the server workflow, edited, and observed after reload. The old Principal was untouched.
- Mailpit UI and API returned HTTP 200. Student password recovery email was captured locally; its link opened the ERP form, saved a new password in ignored local configuration, and independent sign-in passed.
- Actual ERP browser also published, reloaded and edited a synthetic school notice; added, reloaded and edited a synthetic library book, inventory asset and transport route. Android recipient/read-back and full lifecycle are still pending.
- Actual ERP browser enrolled a separate synthetic fee student with a ₹5,000 opening fee, adjusted the fee structure to ₹5,100, reloaded it, issued a ₹100 local cash counter receipt, and observed the ₹5,000 outstanding balance after reload. This was an isolated ledger simulation; no provider transaction occurred.
- Latest follow-up: ERP UI provisioned a linked synthetic Student login; independent password authentication and active Student profile reads returned HTTP 200. ERP Faculty UI created, assigned a section, edited and reloaded a synthetic Teacher. The separate Admissions Applications UI passed draft → submit → approve → allocate → enroll → reload.
- After the Edge worker change, ERP role journeys passed again 12/12 across email and School ID. Earlier completed gates remain: ERP mock browser 38/38, Vitest 98/98, PostgreSQL regression 36/36, Edge Node tests 106/106, Android Review JVM 230 tests with 3 skipped, Android local adapter 2/2, and ERP read-back of Android-written attendance. Those are contract and selected interface evidence, not full module acceptance. The final history scan checked both reachable Git histories against 14 known credential entries with no matches.

## Actual application defects

No new unresolved application-code defect was confirmed in this follow-up. The local `admin-accounts` 503 was a missing runtime enablement flag; a subsequent 403 showed the demo marker flag was also absent. Both are set only on the isolated demo worker. The Android screenshot's earlier Principal failure was addressed in the committed local Android build, but the newly installed build has not been physically taken through that dashboard since the USB disconnect.

## Untested functionality

These are **NOT TESTED** end to end through the latest Android and ERP interfaces; automated contract tests do not change that verdict:

- New-build physical role login/dashboard/restart checks and Android ↔ ERP UI read-back for the new student and Teacher assignment.
- New Student login on physical Android and its deactivation; newly assigned Teacher dashboard read-back on physical Android. The separate finalized Applications and faculty edit flows passed in ERP.
- Manual attendance correction, monthly totals and every role view; homework creation/submission/review; examination marks, publication, report card PDF open/download; leave; notice delivery to Android; document upload/download.
- Android invoice display and status synchronization for the new fee, native payment checkout/refund, transport allocation and inventory removal, library issue/return/removal, Android visibility of these records, and other school management module workflows.
- Account invitation, fee reminder, receipt, announcement, academic and leave email templates in Mailpit; genuine external inbox delivery.
- Genuine Razorpay Test Mode checkout, cancellation, failure/retry, provider webhook and provider refund. Local payment and refund contract suites passed earlier.

## External configuration requirements

- Reconnect and authorize the physical phone for the remaining interface checks. The APK is already installed.
- Razorpay Test Mode: rotate `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the provider account, then update only `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env`. Confirm rotation before any provider call. A reachable HTTPS test webhook endpoint is needed for genuine webhook acceptance. The existing local file predates the reported exposure and was not used for provider transactions.
- External email: configure `%LOCALAPPDATA%\Revenex\secrets\provider-integrations.env` from its ignored template with `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `AUTH_EMAIL_HOOK_SECRET`, `AUTH_EMAIL_ENABLED`, `AUTH_EMAIL_ALLOWED_REDIRECTS`, and matching `ADMIN_INVITE_REDIRECT`; enable the Supabase Send Email hook and approved redirect allowlist. A controlled real inbox is needed for external delivery. Local Mailpit recovery already passed.
- The normal WSL user still lacks Docker socket membership; authorized root WSL Docker access was used for the isolated demo repair. The worker has `unless-stopped` restart policy and retained network aliases.

## Read-only hosted schema review

The saved comparison reports 137 raw function fingerprint differences. The alleged 53 normalized differences have no preserved key list or exact hosted/source definitions, so no behavioral replacement can be justified from that count. Migration 45 (school onboarding) and 46 (parent/student payment-order reads) passed local regression but remain unapplied to hosted production. Capture exact hosted definitions and policy text read-only, classify each applicable difference, then rehearse targeted forward migrations and rollback in staging before any hosted change. No hosted database was modified in this follow-up.

## Credential remediation

Earlier diagnostics exposed values associated with these **variable names only**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_INTERNAL_PUBLISHABLE_KEY`, `SUPABASE_INTERNAL_SECRET_KEY`, `SUPABASE_INTERNAL_JWT_SECRET`, and `SUPABASE_JWKS`. Treat the conversation/tool artifact as exposed. Determine which isolated or hosted project each value belongs to, rotate that project's signing/API/DB credentials through its supported operator procedure, revoke issued sessions where signing material changed, update ignored local configuration and Edge runtime, then rebuild the acceptance APK. Rotate Razorpay Test Mode keys and webhook secret separately. Do not copy values into chat, Git, reports or command output. The prior reachable-history scan found no known credential matches in either repository; rerun it before publication.

## Private GitHub push blockers

Both configured GitHub origins were previously identified as public. Private destination URLs have not been provided, so **READY FOR PRIVATE GITHUB PUSH: NO**. Both worktrees must be clean after the final report commit and sensitive-data scan. Once the owner supplies approved private remotes, push the branch only:

```powershell
git -C 'D:\VS Code\erp-admin-panel' push <PRIVATE_ERP_REMOTE> codex/end-to-end-recovery
git -C 'D:\VS Code\REVENEX-Android-App' push <PRIVATE_ANDROID_REMOTE> codex/end-to-end-recovery
```

No push is authorized yet.

## Production deployment blockers

**DEMO READY: NO. READY FOR PRODUCTION DEPLOYMENT: NO.** The latest physical dashboard, major live module workflows, external email, genuine Razorpay provider checks, hosted migration review, and production environment validation remain incomplete. The demo SQL overlay and account Edge enablement apply only to the isolated synthetic stack. Firebase push and QR attendance are excluded by product decision; they are not blockers for this scope.
