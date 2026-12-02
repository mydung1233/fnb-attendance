# Phase 2 test report

## Current local evidence

| Check | Result | Notes |
| --- | --- | --- |
| Node syntax | PASS | All `.mjs` and `.cjs` scripts checked |
| TypeScript | PASS | `npm run typecheck` |
| ESLint | PASS | `npm run lint` |
| Unit/regression | PASS | Latest local result: 11 suites passed, 61 tests passed, 8 skipped |
| Jest Phase 2 smoke | SKIPPED | Cloud integration requires explicit staging credentials |
| Git diff check | PASS | Existing line-ending warnings only |
| Expo Doctor | PASS — owner evidence | 20/20 checks passed |

## Owner-confirmed historical evidence

- Existing fixture tag `EBC7B69D8C1B` baseline live suite: 5/5 PASS.
- Migration `202612010003`: owner confirmed applied to the previously designated project.
- Edge Function: owner-confirmed ACTIVE and JWT verification enabled.

These results do not constitute staging acceptance because the current linked project is now treated as production.

## Staging evidence to collect

| Scenario | Status | Required evidence |
| --- | --- | --- |
| ADMIN creates Branch A/B | PENDING | staging API/UI output and DB read-back |
| ADMIN creates Manager/Employee accounts | PENDING | Edge Function response and DB read-back |
| Duplicate branch/employee/email | PENDING | safe error status and no extra rows |
| Invalid coordinates/radius/phone/email | PENDING | validation response and no rows |
| Manager branch isolation | PENDING | two authenticated staging sessions |
| Employee management denial | PENDING | authenticated non-ADMIN errors |
| Inactive branch/employee behavior | PENDING | state toggle, protected read, restoration |
| Reassignment consistency/history | PENDING | exactly one current assignment and history rows |
| Auth persistence/logout | PENDING | Expo Go evidence |
| Cleanup | PENDING | exact marker cleanup and post-cleanup verification |

Phase 2 is not complete until the staging rows above have recorded evidence.
## Final owner-reported acceptance

Owner completed acceptance without changing DNS or device/network configuration. Web and iPhone map checks were 12/12 PASS. Public IPv4 Web/iPhone, Web current-IP retrieval, save/reopen configuration, native Wi-Fi retrieval, native 4G/5G rejection, and the IP-verification checkbox all passed.

Android was not physically accepted. Public IPv4 is not absolute proof of company Wi-Fi identity. The in-memory tile limiter is not a global quota guarantee. Phase 4 attendance and biometric/liveness flows remain separate scope.
