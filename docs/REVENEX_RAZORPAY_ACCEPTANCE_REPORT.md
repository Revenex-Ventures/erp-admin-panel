# Razorpay Test Mode acceptance

31 December 2026 IST. **Provider acceptance: BLOCKED.** No genuine Razorpay request or native checkout was run in this session.

The ignored `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env` still had its 29 December modification time when checked. The owner explicitly stated replacement credential configuration is in progress and rotation must not be assumed. Earlier diagnostics exposed values identified by variable names `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`; do not reuse them until the owner confirms rotation. Do not display values in logs or reports.

Verified local evidence retained from earlier work: payment handler tests 25/25, related Node checks, synthetic ledger/counter collection, local payment/refund simulation contracts, duplicate protection checks, and physical Parent view of historical synthetic payment/refund records. Those do **not** prove provider checkout or webhook delivery.

Pending Test Mode run: create a real Test Mode order for an isolated synthetic invoice; open native Android Standard Checkout; cover success, cancellation, failure/retry, server verification, duplicate callback/webhook, invoice and outstanding balance readback in Android and ERP, partial/full refund and history readback. Use a controlled HTTPS webhook destination and rotated secret. Never enable Live Mode or move real funds.
