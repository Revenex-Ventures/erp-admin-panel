# Revenex email delivery acceptance

31 December 2026 IST.

**Local Mailpit PASS:** mailbox API and UI were reachable. One Student password recovery message was captured. Its link opened the ERP reset form, the password was changed in ignored local configuration, and independent sign-in succeeded. At the latest mailbox check there was one recovery message and zero invitations.

**External delivery BLOCKED:** `%LOCALAPPDATA%\Revenex\secrets\provider-integrations.env` is now present, but the owner says configuration is still in progress. No external provider request or real inbox delivery was attempted. A controlled real inbox has not been supplied. Do not treat file presence as provider readiness.

The current `auth-email` function implements Supabase Auth action email types, including invitation and recovery. Fee reminders, payment confirmation, notice, academic, and leave communication are separate application workflows; no live delivery test was completed for them. Their workflow trigger, template, recipient scope, idempotency and delivery logging must be implemented or verified before claiming support. Avoid sending to real school users during acceptance.

Owner configuration names, without values: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `AUTH_EMAIL_HOOK_SECRET`, `AUTH_EMAIL_ENABLED`, `AUTH_EMAIL_ALLOWED_REDIRECTS`, and matching `ADMIN_INVITE_REDIRECT`. Configure the isolated Supabase Send Email hook and redirect allowlist, then test invitation, recovery, expiry, duplicates and each supported notification against Mailpit and an approved controlled inbox.
