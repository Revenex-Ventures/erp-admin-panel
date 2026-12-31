# Revenex Android and ERP synchronization

31 December 2026 IST. Both clients used the same isolated local Supabase stack; Android used ADB reverse for `tcp:54321`.

| Direction | Observed live interfaces | Verdict |
| --- | --- | --- |
| ERP → Android | Teacher section assignment appeared as `1 CLASSES` on assigned Teacher dashboard | PASS |
| ERP → Android | Published notice appeared in Principal Notices | PASS |
| ERP → Android | ERP ₹5,000 synthetic fee due appeared on Principal physical Fees screen | PASS |
| ERP → Android | ERP attendance absent→present correction appeared as 100% and activity updates in Parent physical dashboard | PASS |
| Android → ERP | Android Teacher publication `AcceptanceHomeworkDec31` appeared in ERP Assignments after reload | PASS |
| Android → ERP | Android Teacher 88/100 private mark draft appeared as pending in ERP Exams after reload | PASS |
| Android → ERP → Android | Teacher leave request appeared in ERP Principal Approvals; ERP approval appeared in Android Teacher Leave | PASS |
| Android → Android | Student submission appeared in Teacher inbox; Teacher feedback appeared in Student assignment detail after fresh login | PASS |
| Android → ERP | Prior Android attendance write appeared in ERP Parent attendance after reload | PASS (earlier baseline) |
| Payment, document, transport, published results, report PDF | Full two-client interface paths | NOT TESTED |

No API-only result was counted as full interface synchronization. The Student RLS readback was a separate backend authorization check.
