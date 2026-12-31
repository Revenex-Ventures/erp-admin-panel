# Revenex private GitHub push checklist

**Current decision: NO PUSH.** Both configured origins were previously observed as public. The owner will supply approved private ERP and Android destinations later. No push, merge or production deployment is authorized.

Before the owner authorizes a push:

1. Verify both branch names are `codex/end-to-end-recovery`, both worktrees are clean, and local commit hashes match the delivery report.
2. Review tracked files and reachable Git history for secrets, `.env*`, `.local/`, real student data, provider values and generated artifacts. Keep the isolated demo fixtures synthetic.
3. Confirm the approved private remote URL and account access independently for **each** repository. Do not repoint to or push the current public origin.
4. Review all local commits and the remaining acceptance gaps with the owner. Push only after separate explicit authorization.

Commands for an approved private destination, intentionally using placeholders:

```powershell
git -C 'D:\VS Code\erp-admin-panel' push <PRIVATE_ERP_REMOTE> codex/end-to-end-recovery
git -C 'D:\VS Code\REVENEX-Android-App' push <PRIVATE_ANDROID_REMOTE> codex/end-to-end-recovery
```
