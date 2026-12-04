# Phase 4B.3 probe · review-only archive

These six files preserve the original bytes of the local `supabase/functions/admin-attendance-ingress-probe/` snapshot. Each archive filename appends `.txt` to its original name. `SHA256SUMS` records hashes computed from the original files before removal from the active function tree. Git text conversion is disabled for these copies to preserve the checksums. This archive contains no runtime captures or secret values.

To reproduce the historical source checks, verify each file with `Get-FileHash -Algorithm SHA256` against `SHA256SUMS`. Copy the six verified files to an isolated scratch directory, strip only the final `.txt` suffix from each scratch copy, and run the following there with the compatible Deno 2.9.8 toolchain.

```powershell
deno check --frozen index.ts handler_test.ts
deno lint
deno test --frozen --allow-read=./index.ts
```

The tests use mocked authorization and a static source guard. Leave the snapshot outside the active Supabase function tree and do not serve or deploy it as part of archive verification. [Runtime evidence and cleanup status](../../../PHASE4_ACCEPTANCE.md)
