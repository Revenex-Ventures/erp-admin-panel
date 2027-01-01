# Revenex — Codex final verification

**Date:** 1 January 2027 IST  
**Scope:** Review of Helium's committed release candidate and focused local release verification. No new push, merge, production migration, Vercel deployment, or client installation was performed.

## Source and changes

- ERP baseline: `04fa3bf64f429d52139289b074617b1103ee577e` on `codex/end-to-end-recovery`. Android baseline: `d3f44923cc23fdfc0c982363f8a8fdb5c9f0b5fe` on the same branch. Both public remote branches matched their local baseline heads before this review.
- Reviewed the latest release candidate report and handoff against the committed Android and ERP work. Existing Helium acceptance evidence remains the baseline; it was not relabeled as fresh physical testing.
- Android correction: raised the production package to versionCode 7 / versionName 1.1.5, above the previously installed v1.1.4 code 6. The exact localhost acceptance endpoint is now in Debug/Review BuildConfig only. The release artifact scan rejects that endpoint and synthetic demo identifiers. No layout, colors, navigation, or other approved UI were changed. Commit: `010a44bacadde2747249cd86cb30299b16166b18`.

## Verification performed in this review

| Check | Result | Evidence |
| --- | --- | --- |
| Android release build | PASS | `:app:assembleRelease` and `:app:bundleRelease` completed with the existing owner controlled upload keystore; no key was regenerated. |
| Android configuration unit tests | PASS | `SupabaseConfigurationTest`: 4 tests, 0 failures/errors/skips. |
| Release configuration | PASS | Generated release BuildConfig has HTTPS backend, publishable key, `LOCAL_ACCEPTANCE=false`, and empty local endpoint. No server secret is embedded. |
| APK boundary and Git secret history | PASS | `check_apk_boundary.py` and `check_secrets.py --history`. |
| APK signature and package | PASS | `apksigner verify --verbose`: v2 true; package `com.revenex.erp`, versionCode 7, versionName 1.1.5. Signer certificate SHA-256: `78c45345005c692e9aa343d673b1793392c9b960a07b02ff267e0b7e80cf5f6b`. |
| AAB signature | PASS | `jarsigner -verify`: jar verified. |
| ERP production bundle | PASS | `tsc -b && vite build`, 141 modules; built with public hosted HTTPS Supabase configuration. |
| ERP lint | PASS with warnings | `npm run lint`: exit 0; existing warnings remain. |
| Vercel route contract | PASS locally | 2/2 tests for 38 declared paths and four fallbacks. |
| Admin accounts handler | PASS locally | 35/35 Node tests. |
| ERP Vitest | PASS | Full suite: 19/19 files, 98/98 tests, 0 failures. |
| Physical release installation and off USB use | NOT TESTED | `adb devices -l` returned no connected device during this review. |

## Installable candidate artifacts

| Artifact | Location | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Signed APK | `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\release\app-release.apk` | 20,821,926 | `8C5441C9DBE52D5956BDBA7FC220B57FC24ED510B571BFFD98F8157719EED7D9` |
| Signed AAB | `D:\VS Code\REVENEX-Android-App\app\build\outputs\bundle\release\app-release.aab` | 20,198,776 | `032A31517F080C0C30EE9F1B001B0059A93E698FA8ED9B8A538AFCBBBB94B7D5` |
| ERP bundle | `D:\VS Code\erp-admin-panel\dist\` | — | Local build verified; not deployed. |

The installed original `com.revenex.erp` v1.1.4 was signed with a different certificate (`c60667001521c1d9791297b3f02ddd155e05c3aac07c95ac7e6ff1e5ad77e1bf`). Android cannot upgrade that installation in place with this upload signed APK. Preserve its data. Determine the authorized Play App Signing or clean test device distribution path before installation. The separate acceptance package remains available for isolated testing.

## Remaining gates and owner actions

| Area | Status | Exact next action |
| --- | --- | --- |
| Release Android operation without USB, ADB reverse, localhost, or developer computer | NOT TESTED | Connect a clean test device or provide the authorized distribution channel, install the signed candidate, disconnect USB, and verify hosted login and complete dashboard workflows on a normal network. Do not uninstall the existing original app to force this test. |
| Hosted Supabase compatibility | BLOCKED | Provide authorized read-only hosted operator access; compare applied migrations, RPC signatures, RLS, storage and Edge configuration with local migrations 45–49. Rehearse targeted changes on staging before any production approval. |
| Live Vercel deep links | FAIL on current deployment | The current public deployment returns HTTP 404 for direct `/login`, `/auth/account`, and `/reports` although local rewrite tests pass. Deploy the reviewed rewrite to staging, verify deep links/refresh there, then request production deployment approval. |
| Genuine Razorpay Test Mode | NOT TESTED in this review | Confirm rotated, uncompromised Test Mode configuration via secure local files, then run hosted order, native checkout, callback, webhook, refund, idempotency, invoice and Android↔ERP acceptance. Prior local HMAC/order simulations are not provider checkout evidence. Do not use Live Mode. |
| External email delivery | NOT TESTED in this review | Confirm secure provider configuration and controlled inbox; verify message receipt and template rendering. Earlier provider HTTP 200 without inbox receipt is send acceptance only. |
| Complete client acceptance | NOT TESTED on signed release | Run role and module smoke on signed release against an approved hosted or staging backend. Earlier local Android/ERP acceptance remains documented in `REVENEX_FINAL_RELEASE_CANDIDATE.md`. |
| Production signing/distribution | BLOCKED | Confirm that this existing upload certificate is enrolled in the intended distribution channel and resolve the mismatch with the sideloaded debug signed original. |
| Production migrations, Vercel release, and publication | PENDING APPROVAL | Review hosted diff, take backups, rehearse and approve each deployment. No change was made here. |

**Release decision:** Ready for private GitHub push: **NO** until private remotes are provided and the owner approves publishing the new local commit; existing remotes are public. Ready for client delivery: **NO** until release installation and off USB hosted operation, payment/email acceptance where required, and live routing are verified. Ready for production deployment: **NO** until hosted parity, staging rehearsal, signing/distribution, provider gates, and owner approval.
