# Revenex Supabase deployment plan

This is a plan only; no hosted project was modified or deployment authorized.

1. Inventory the private target project, backup policy, existing migrations, Edge functions, storage buckets, RLS, Auth MFA settings and provider hooks using approved operator read-only access. Preserve production MFA/AAL2 protections; demo password-only behavior belongs solely to the isolated synthetic stack.
2. Obtain exact hosted definitions for the 137 raw function fingerprint differences. The previously asserted 53 normalized differences lack a preserved key list and definitions; classify each actual difference before preparing a targeted forward migration.
3. Rehearse Android migrations followed by ERP migrations in filename/dependency order on staging. Specifically verify local migrations 45 (school onboarding) and 46 (parent/student payment-order reads), currently tested locally but not applied to hosted production. Record a database backup, restore point and rollback procedure.
4. Provision Edge settings through server-side secret management, never `VITE_*`, APK source, reports or Git. Verify `admin-accounts`, `login-id`, `auth-email`, `razorpay-payments`, `payment-refunds`, `inspect-document`, and `revenex-ai` with authorized synthetic sessions. Keep demo enablement and demo SQL overlay out of production.
5. Validate tenant RLS, role restrictions, deactivated-token cut-off, financial ledger integrity, storage authorization, full Android/ERP interface synchronization, provider webhooks, email delivery and a fresh school onboarding rehearsal in staging.
6. Obtain explicit owner approval for a maintenance window and separately authorize any hosted migration, push or production deployment. Monitor errors and payment reconciliation; keep the backup available for an operator-led restore.

The isolated stack is not a substitute for staging or production acceptance.
