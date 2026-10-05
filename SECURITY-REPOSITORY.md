# Repository security

Keep all live credentials in the deployment provider's encrypted environment variables, GitHub Actions secrets, or the backend vault. Never include private keys in browser variables (VITE_* or NEXT_PUBLIC_*), URLs, logs, issue attachments, examples or screenshots. Public Supabase publishable/anon keys are intentionally browser-visible; service-role and secret keys are backend-only.

Repository security CI scans the available git history with Gitleaks 8.30.1, validates tracked credential files and audits dependencies. Scanner downloads are checksum-verified and Actions are pinned to commit IDs. Dependabot checks dependencies and Actions weekly. CI does not print credential values.

If a real credential is found, revoke it at the issuing provider, replace it in every dependent deployment, verify operation, and then remove it from current files. Private visibility and deleting a file do not invalidate a leaked credential. Rewriting shared git history requires coordination with every clone and is not a replacement for revocation.

No private credential was detected by the 2026-10-05 scan of current source and fetched branch/tag history. This is a scanner result, not proof that a provider account or every external copy is safe. GitHub alert enablement and deployed security must be checked independently of source changes.
