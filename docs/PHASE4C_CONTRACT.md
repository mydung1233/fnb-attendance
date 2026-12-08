# Phase 4C attendance contract

**Contract version v1.0-draft.** CL-01 through CL-04 and the atomic evidence design are accepted design semantics. Implementation approval covers A0 documentation and static/specification tests only. The contract describes future operational behavior where explicitly enabled and authorized. Runtime capabilities remain unverified.

**Phase 4B.4B: IMPLEMENTED LOCALLY / SOURCE REVIEWED / RUNTIME ACCEPTANCE PENDING. OWN-04: OPEN. Migration deployment: NOT AUTHORIZED.** Migration 10 remains unapplied. `PUBLIC_IPV4_TRUST_NOT_ESTABLISHED` remains in force. IPv4 verifier activation is **BLOCKED** and real attendance is **DISABLED**.

The original Phase 4A migration defines attendance history, the legacy submission path, and the two scoped historical read RPCs. Migration 10 removes legacy submission, restricts overdue maintenance, adds V2 format and context versions, protects one-way consumption, and hard-disables global activation and verifier registrations. Source acceptance and A0 tests supply no evidence of PostgreSQL execution or hosting behavior. [Phase 4A, lines 29–166 and 286–521](../supabase/migrations/202612040001_phase4a_attendance.sql#L29) · [Migration 10, lines 64–72 and 103–280](archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql#L64)

## CL-01 · Disable and independently authorized capabilities

| Capability | Behavior during an emergency attendance disable |
| --- | --- |
| Historical reads and terminal replay | Preserve historical authorization and sanitized output. Authorized replay remains read-only. |
| Issuance and normal finalization | Return non-mutating `ATTENDANCE_DISABLED` for new or pending work. No requests, challenge transitions, receipts, session changes or attendance audit writes. |
| Provider reservation, creation, binding and intake | Deny operational work. Do not start new provider calls. Resolve results from calls already in flight only for separately authorized cleanup. |
| Provider cancellation and cleanup | A separate identity may cancel or delete existing provider material, including an orphan tied to a known reservation, and record minimal cleanup status separately. It cannot create evidence, enable verifiers, reopen or rebind challenges, or change attendance sessions. |
| Privacy deletion | A separately authorized identity may delete or de-identify only within an approved retention and legal-hold policy, with FK and replay safety. Preserve attendance session state and the meaning of retained history. |
| Overdue reconciliation | Disabled by default during a stop, including inline reconciliation. Separate authorization allows only an independently due `OPEN → MISSING_CHECKOUT` transition and audit. |

A0 enables none of the cleanup, deletion or reconciliation capabilities. A future disabled release must retain both hard constraints without an ADMIN activation path, legacy submit shim or production mock. Synthetic successful verification belongs only to an independently approved disposable fixture.

## CL-02 · Internal invocation authority and IPv4

For pending finalization, authenticate the restricted internal principal and its invocation independently of the IP factor. Bind the server-generated invocation ID and operation audience and scope to the verified actor, actor-scoped key, V2 challenge, schedule, action and immutable request context. Check the authority generation where applicable and the time interval `issued_at ≤ DB time < lease_expires_at`. The lease ceiling remains unresolved and requires a measured clock and lock budget. A client bearer, challenge UUID or IP header alone supplies no internal invocation authority.

| Outcome | Authority, evidence and effect |
| --- | --- |
| ACCEPTED | Valid bound authority and lease at both decision samples, one transactional invocation claim, and four distinct valid factors at both samples. IPv4 PASS must be authentic and bound to this invocation. Decision, challenge consumption, session transition and audit commit together. |
| REJECTED | Same authority, binding, lease and claim checks at both samples. An independent higher-priority terminal reason can reject despite missing or failing IP. A recoverable IP failure alone leaves the attempt pending. |
| PENDING | A correctly bound invocation with a valid lease at evaluation may receive a retryable response. No attendance mutation or durable invocation claim. A later finalization call needs a fresh invocation. |
| Non-mutating denial | Mismatched or unauthorized calls and disabled paths cannot consume a challenge or write a receipt. |
| Authorized terminal replay | Read-only. No fresh factor, invocation lease or claim required. |

For IPv4, prove the source on the exact finalization route, reject injected or ambiguous values, canonicalize one genuine public IPv4, and authenticate the handoff bound to the invocation, actor, challenge, schedule, action, policy and branch configuration. Recheck source version, branch match and the conservative observation-age interval, including clock uncertainty, at the final fence. The interval must be nonfuture, at or after issue and at most ten seconds old. Cover duplicate wire headers, alternate routes, proxies and IPv6. `CF-Connecting-IP` remains a candidate. `X-Forwarded-For`, `X-Real-IP`, `Sb-Forwarded-For`, client values and prior IP PASS results confer no authority. NAT, CGNAT and VPNs limit the meaning of a match. IP matching gives no proof of physical Wi-Fi association. [Ingress findings](PHASE4_ACCEPTANCE.md#phase-4b3-b6-ingress-trust-decision)

## CL-03 · Replay registry and retention

- Use canonical typed, versioned, length-delimited encoding with domain discriminators. UUIDs use canonical bytes. Keep provider identifiers opaque unless the authenticated provider contract defines normalization. The actor idempotency namespace is Auth realm plus immutable actor identity generation, with the client key as the identifier. Canonical schedule, action and protocol bind intent separately. A changed intent under the same logical key conflicts.
- Provider transaction identity includes provider, environment, tenant/account, transaction reference, and an authenticated immutable issuance or ceremony generation where references can repeat. Provider event identity adds the event ID within that transaction generation. Without a verified generation, repeated provider references in the namespace are denied. Conflicting event contents are integrity failures.
- One logical registry record covers live and retired states. Digest aliases locate it. Uniqueness of a key-version and digest pair alone is insufficient. Hold the shared rotation gate before serializing claims, lookups and retirement by a stable namespace independent of key version. Check aliases under every key version capable of indexing extant records. Resolve all hits to a single registry record or fail closed. A no-match claim creates one registry record and its write-version alias atomically. Rotation takes the gate exclusively.
- Old keys remain available until verified alias coverage or safe namespace retirement. A digest-only tombstone cannot be rehashed without its original identifier. Missing required old keys or conflicting alias targets block affected claims and purges. An independent receipt reader may return a receipt only when it can resolve it uniquely under its authorization contract.
- Retire the registry entry atomically with approved payload deletion. A retired actor key returns `IDEMPOTENCY_KEY_RETIRED` and cannot issue again in that namespace. Actor deletion revokes authentication and retires the namespace. Deletion or reuse of a namespace requires proof that its old identities, identifiers and external results can no longer be accepted. Provider replay protection survives binding and payload deletion.

Keep only the necessary keyed aliases, namespaces, key versions, minimal dispositions and retention metadata when retiring payloads. These identifiers remain subject to access and privacy controls. Provisional targets are 30 days for verification metadata, 90 days for rejected audit, and at least seven days for full idempotency receipts. Preserve dependent audit and policy FKs and immutable history. Provider replay horizons, key custody and recovery, deletion approvals and privacy-safe namespace retirement remain unresolved. **Purge and digest-key rotation are disabled.** A0 introduces no registry, digest implementation or key management.

## CL-04 · Issuance, finalization and reads

1. Verify the Auth subject and require an eligible EMPLOYEE or MANAGER acting for themselves. Check schedule, action, branch and assignment or the original checkout session. Ineligible or disabled issuance produces a non-mutating denial. It reserves no key and creates no audit row.
2. Eligible issuance creates one actor/key binding, one PENDING request and one random V2 challenge UUID atomically. The UUID is correlation data. Bind the issuance policy, security epoch and versioned eligibility context. The challenge has an exclusive expiry and a maximum lifetime of 180 seconds.
3. A matching eligible duplicate returns the original challenge and expiry. Expired or context-drifted duplicates return a non-mutating denial. The request can remain PENDING with an unusable challenge. An expired or drifted key cannot issue again. A new eligible attempt needs a new key. Pending evidence failures never extend expiry.
4. Only correctly bound terminal finalization with a valid invocation and fence consumes the challenge and writes one immutable receipt. No issuer-side overdue transition. Disabled paths do not mutate attendance state. Preserve V1 history and exclude V1 from V2 issuance, intake and finalization. There is no legacy submission shim.
5. Receipt replay authenticates the original actor and matches the actor-scoped key and canonical schedule/action/protocol under the own-receipt read rules. A dedicated receipt lookup needs no challenge ID. If a finalization caller provides a challenge ID, it must match the immutable binding. Write eligibility can change without revoking an otherwise authorized read. Preserve separate historical reader scopes.

This changes Phase 4A's persisted ineligible issuance, issuance-side overdue reconciliation and terminal missing-evidence behavior. It also supersedes the earlier V2 proposal to terminalize expired or drifted duplicate issuance. Committed decisions and authorized overdue transitions have attendance audit records. Non-mutating responses may use bounded, sanitized abuse telemetry without revealing another actor's resources. [Phase 4A legacy decisions and readers, lines 321–521](../supabase/migrations/202612040001_phase4a_attendance.sql#L321)

## Provider lifecycle

Each challenge permits one provider creation intent and at most one bound capture ceremony. Bind the reservation to the V2 request, actor, challenge, schedule, branch, action, issuance policy/context, provider namespace and enrollment generation. Use an approved identity-proofing and enrollment process. The provider, enrollment, model and threshold policies need independent approval. Restrict reserve, bind and intake authority and recheck verifier and enrollment generations at intake and finalization.

| State transition | Boundary and retry contract |
| --- | --- |
| Absent → RESERVED | In one short transaction check the live challenge and enrollment and reserve a stable creation reference. Identical or concurrent requests resolve to the same reservation. |
| RESERVED → CREATE_IN_FLIGHT | The provider adapter claims creation in a short transaction. Contact the provider only after commit. Use provider idempotency only with verified support for that key and payload. A local claim timeout alone gives no permission to create again. |
| CREATE_IN_FLIGHT → BOUND | Verify the creation response or authenticated lookup outside the database. Recheck the immutable binding, generations and expiry in a second transaction, then bind the transaction and ceremony once. Identical binding is idempotent. Conflicts go to reconciliation without replacement. |
| BOUND → EVIDENCE_RECORDED | Authenticate the provider result, tenant/audience, event, capture and timestamps before opening the intake transaction. Recheck binding and generations, then record the deduplication event and both immutable results atomically. Verified-but-unrecorded is transient. Duplicate identical results are harmless. Conflicting results never overwrite earlier evidence. |
| Active → FAILED or EXPIRED | Definitive provider failure, confirmed abandonment, applicable revocation or expiry may close the attempt. Unknown creation stays unresolved until reconciled or expired. Nothing reopens a terminal provider state or binds another ceremony. |

If provider creation succeeded but DB binding failed, retry binding using the same authenticated creation result or lookup. After an ambiguous create, use a verified idempotent replay or authoritative lookup. Without either, prohibit a second create. Reject or defer callbacks before binding and retrieve the result after binding where supported. Unknown callback transactions cannot bind themselves. Late results after revocation or expiry cannot pass. A separate reconciler owns orphan cancellation, cleanup and deletion follow-up in transactions separate from provider network calls.

## Lock order, outcome precedence and final fence

Use bounded READ COMMITTED transactions and re-read state after lock waits. Preserve the approved parent order: profile FOR SHARE, transaction advisory lock using `hashtextextended(employee_uuid::text, 0)`, employee FOR SHARE, branch FOR NO KEY UPDATE, schedule FOR UPDATE, required assignment keys, relevant session rows in stable schedule order, request and challenge FOR UPDATE, then the shared security gate and dependent evidence and invocation claims. Preserve Phase 3's sorted multi-employee and branch acquisition. Account for implicit FK, uniqueness and trigger locks. Provider intake begins at the challenge, then takes the gate and dependent rows, and cannot acquire earlier parent or request locks later. Policy and verifier writers take the exclusive gate before configuration changes. Enrollment writes that need actor parents acquire them before the gate. Overdue maintenance takes profile, advisory, employee and due session locks in order and no earlier locks thereafter. Retention must follow the same parent order and delete in FK child-first order. Provider/network activity stays outside locks and transactions. [Existing parent order](../supabase/migrations/202612020002_phase3_shift_scheduling.sql#L168) · [Policy publication gate](archive/phase4b4b/202612050001_phase4b_disabled_attendance_boundary.sql#L245)

Authenticate principal and actor, then resolve actor/key and canonical intent. Replay an authorized matching terminal receipt before fresh evidence requirements. Apply disable and binding gates before terminal evaluation. For a bound attempt use stable precedence: expiry, policy/context/verifier/enrollment drift, schedule/business eligibility, authenticated definitive provider failure, provider pending or absent evidence, GPS, then IPv4. Untrusted or misbound input cannot create a terminal denial.

Sample database wall time at `t0` after ordered locks and relevant reads. Evaluate the decision and separately authorized overdue plan. Write provisional terminal changes, then sample `t1` after write-time waits. Recheck binding, invocation authority and lease, one-time claim, role and eligibility, challenge expiry, business date, effective policy, epoch, context, enrollment and verifier generations, and exact outcome/reason and timing classification. On acceptance, recheck all four factors and their freshness. On rejection, verify the same reason still wins. Recompute the exact due-session set and audit plan even for independent overdue work. Verify write cardinalities, consumption and linkage. If time regresses or the fence differs, abort the **entire transaction**. Return receipts only after commit. Neither sample is a commit timestamp. On uncertain commit, retry or look up the same key before starting a new attempt.

## Evidence, business and privacy invariants

- GPS, PUBLIC_IPV4, FACE_1_TO_1 and LIVENESS are distinct mandatory factors. There is no fallback factor. Face and liveness require the **same provider transaction and capture ceremony**, authentic results bound to the actor's enrollment generation, and age at most **60 seconds per factor** from authenticated evidence time. Callback time never resets freshness.
- GPS requires finite in-range coordinates and a sample at or after challenge issue, no future samples, age at most **30 seconds**, and accuracy **greater than zero and at most 30 m**. Use server Haversine arithmetic consistent with the client reference, including the 6,371,000 m radius, and compare unrounded distance plus accuracy to the branch radius. A client measurement, permissions, `mocked=false` and a passing geofence do not prove physical presence. [Client reference, lines 3–44](../src/phase4/gpsValidation.ts#L3)
- Check-in opens at start minus 15 minutes, is late strictly after start plus five minutes, and closes at start plus 60 minutes inclusive while strictly before scheduled end. Checkout is strictly after check-in. It is early before end, on time at end, and late after end through end plus 120 minutes inclusive. Missing checkout is strictly after that deadline. Preserve one session per schedule and at most one OPEN session per employee.
- Check-in requires current assignment and an active employee and branch under applicable business dates. Eligible checkout after transfer uses the original session, assignment and attendance branch, with current actor/employee and original branch eligibility. ADMIN self-attendance and attendance on behalf of someone else are prohibited.
- No raw GPS coordinates, observed IP, face images, videos, embeddings, biometric templates or provider secrets in attendance storage or logs. Minimize factor metadata and retain only authorized timestamps, derived GPS measurements, opaque bindings and results. Enrollment proofing, notice, deletion, backup expiry, provider authenticity and confidence policies require approval. No unrestricted evidence writes for application roles. Use distinct restricted issuers, finalizers, intake, cleanup, retention and maintenance identities. A runtime with broader credentials is not least-privileged merely because one connection is execute-only.

## Implementation units and evidence status

| Unit | Scope |
| --- | --- |
| **A0 · authorized** | Contract and static/specification guards only. |
| A1 · proposed | Inert schema and interface foundation, dependent on migration 10 and separate authorization. |
| B · proposed | Canonical intent and immutable V2 context. |
| C · proposed | Logical idempotency, replay registry and test fixtures. |
| D · proposed | Disabled issuance, reservation, intake and finalization interfaces. |
| E · proposed | Provider lifecycle and enrollment binding primitives. |
| F · proposed | Authoritative GPS computation and timing helpers. |
| G · proposed | Atomic finalizer and post-write fence, success paths restricted to approved fixtures until activation. |
| H · proposed | Native fixture, rollback, concurrency and ACL acceptance. |
| I · proposed | Hosted trust-boundary evidence and separate activation readiness review. |

Native SQL, forced rollback, concurrency, provider integration and hosted acceptance are **NOT RUN**. The actual migration principal, native PG17 rehearsal, hosted ownership transfer and temporary-access cleanup, maintenance interruption approval, and separate deployment authorization remain open. Invocation lease bounds, credential isolation, IPv4 provenance, provider guarantees, replay-key custody and privacy-safe retention also remain unresolved. A0 static checks and test-local specification cases do not establish transaction correctness, runtime authorization, cryptographic authenticity or concurrency safety. Independent A0 source review is required before any checkpoint or further implementation.
