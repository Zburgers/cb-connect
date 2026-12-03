# CB Connect major-release decision register

**Status:** Canonical decision register; Gate 0 preflight decisions D-002 through D-007 resolved by the sole project owner on 2026-08-05.

Engineering must not invent names, credentials, jurisdictions, legal conclusions, clinical approval or store authority. “Required input” means implementation may continue only where the program explicitly says missing authority blocks the affected exposure rather than unrelated safe work.

## Status vocabulary

- **Required input:** an authorized person must supply or approve the answer.
- **Engineering proposal required:** engineering may draft the answer, but the named authority approves it.
- **Deferred:** intentionally resolved just before the blocking gate.
- **Resolved:** the decision, approver, date and evidence link are recorded here.

## Decisions

| ID | Decision | Required authority | Blocks | Status | Progress evidence |
|---|---|---|---|---|---|
| D-001 | Initial target jurisdictions and legal data-controller/operator identity | Product owner and privacy/legal | Only affected consent/retention claims and public rollout | Deferred until affected exposure | — |
| D-002 | Named release operator and incident owner, with an escalation route | Product owner/operator | Gate 0 production rollout and exit | Resolved 2026-08-05 | Sole owner is operator and incident authority; this repository/GitHub thread is the escalation record |
| D-003 | Exact production Convex selector plus frontend/backend compatibility-version scheme | Engineering and release operator | Gate 0 release identity/deploy tasks | Resolved 2026-08-05 | `prod:festive-malamute-715`; compatibility `v1` approved |
| D-004 | Isolated Clerk and Convex preview/test environments and credential ownership | Engineering, security/operator | Gate 0 authenticated release suite and rehearsals | Resolved 2026-08-05 | Owner approved Clerk test instance `holy clerk` and isolated Convex dev deployment |
| D-005 | Clerk test-user provisioning, rate-limit-safe cleanup and artifact-redaction method | Engineering and Clerk environment owner | Gate 0 authenticated fixture tasks | Resolved 2026-08-05 | Fixture proposal approved with seven-day restricted failure artifacts |
| D-006 | Critical-journey SLI definitions, baseline window, approved SLOs and error-budget policy | Engineering proposes; operator/product approve | Only affected rollout or reliability claims | Resolved 2026-08-05 | Definitions and targets are documented; measurement continues in parallel |
| D-007 | Backup/restore owner, approved non-production restore target and RPO/RTO objectives | Operator and product owner | Only recovery-sensitive rollout steps | Resolved 2026-08-05 | Sole owner; isolated dev target; RPO 24h and RTO 4h approved |
| D-008 | User timezone source, default, change behavior and authoritative definition of user-local “today” | Product and engineering; privacy reviews private context | Gate 1 date invariants and replacement of PR #8's UTC fallback | Resolved 2026-08-12 | Device-local IANA timezone is authoritative for user-facing dates; validate and normalize consistently; no silent UTC fallback for an identified user |
| D-009 | Exact observation certainty, provenance, confirmation and `legacy_unknown` schema/mapping | Product, engineering and privacy | Gate 1 schema/migration | Resolved 2026-08-12 | Partner assistance is accepted immediately; primary user's later correction/deletion is authoritative; approximate dates remain explicit approximate facts and never become exact implicitly |
| D-010 | Treatment of suspected auto-ended, duplicate, overlapping and ambiguous legacy rows | Product, engineering, privacy/legal | Gate 1 production migration | Resolved 2026-08-12 for conservative policy; aggregate audit still required | Preserve ambiguous rows as explicit `legacy_unknown`; exclude them from high-confidence facts/prediction until corrected; never fabricate confirmation or delete history silently |
| D-011 | Clinical/content reviewer and approval process for phase, Late and relationship-guidance copy | Product owner and qualified reviewer | Only affected health-adjacent copy exposure | Deferred until Gate 2 copy task | — |
| D-012 | Data retention/deletion rules for users, couples, messages, notifications, snapshots and research artifacts | Privacy/legal and product owner | Destructive deletion/migration, final retention behavior and production exposure | **Resolved for notification data 2026-12-04** | Notification records retained until account deletion; manual deletion on request until a Clerk deletion cascade exists; legacy `notificationLog` deletion approved as a separate tested task. Cycle/health-history retention and research artifacts remain under the earlier safe proposal |
| D-013 | Prediction benchmark dataset authority, consent basis, calibration split and preregistration approver | Product, privacy and engineering/statistical reviewer | Real Gate 3 benchmark outcome viewing/promotion | Product protocol frozen 2026-09-20; dataset permission/consent basis and named statistical/preregistration approval still required before real outcomes | G3-BENCH-V1 freezes a 60/20/20 user-level development/calibration/locked-evaluation split, walk-forward evaluation, external-data Level-2 use, metrics/subgroups and promotion criteria; criteria may not be loosened after results |
| D-014 | Apple, Google and EAS account ownership, bundle/package IDs, signing recovery and supported OS matrix | Mobile release owner/product; delegated engineering identifiers/build policy | Gates 5-6 at the affected release/distribution task; **not** safe Expo scaffolding or Android APK work | **Platform/distribution direction resolved 2026-10-14; task-specific signing custody, native auth isolation and device evidence still required** | [Approved Expo single-client + Android-first APK + optional free-account personal iOS decision](2026-10-14-gate-5-mobile-client-distribution-freeze.md). No paid Apple Developer program planned. SwiftUI/xtool intentionally deferred; engineering chooses IDs, validates Android signing custody, and proves any iOS personal-install tooling before claiming success |
| D-015 | Pilot cohort sizes, staffing, observation windows and staged rollout percentages | Product owner and operator | Only the affected pilot/store rollout | Deferred until affected pilot | — |
| D-016 | Research consent, withdrawal, secure storage, access logging, cohort sufficiency and independent ML reviewer | Privacy/legal, product and statistical/ML reviewer | Research Gate 7 | Deferred; shadow research only | Minimum cohort rules remain hard entry criteria |
| D-017 | Gate 3 personalization, variability, partner-assistance, segmentation, confidence, external-data and model-selection contract | Product owner; engineering implements; privacy/statistical authority remains under D-013/D-012 where applicable | Gate 3 implementation semantics | Resolved 2026-09-20 | `docs/decisions/2026-09-20-gate-3-prediction-design-freeze.md` |
| D-018 | Fresh-relationship default for `sharingPhase` after partner replacement | Product owner; privacy authority for consent boundary | Only phase-sharing behavior for a replacement partner | Required input | Current pairing creation defaults it on; no approved replacement-specific rule is recorded |
| D-019 | Production exposure of the Gate 4 in-app notification path | Product owner/operator | Setting production `CB_CONNECT_NOTIFICATION_*_V1` flags | Resolved 2026-12-04 | All users, per-purpose opt-in; relationship notices only; scheduler and health templates stay off |

## Gate 0 preflight progress

The 2026-08-04 read-only baseline is recorded in [Gate 0 baseline](../evidence/reliability-gate-0/baseline.md). It verifies the local planning integration, current `origin/main`, PR #8/CI/deploy evidence, public liveness and the documented Convex function identity candidate. It does not establish production host/process persistence, frontend/backend version alignment or approval authority.

The fixture and measurement proposals were approved by the sole project owner on 2026-08-05. D-002 through D-007 are resolved for Gate 0 execution. Their success criteria still require implementation and direct evidence; approval is not evidence that a release or rehearsal passed.

### Engineering proposal for D-003

- Candidate production Convex selector: `festive-malamute-715`, independently queried in the baseline; the release operator must confirm that it is still the intended production deployment.
- Compatibility scheme: exact equality on a shared opaque contract version, initially proposed as `v1`. Frontend and Convex publish the same `CB_CONNECT_COMPATIBILITY_VERSION`; a breaking read-model, schema or endpoint contract increments the major version and requires a coordinated pair. A non-breaking implementation change keeps the same contract version only when the compatibility tests pass.
- Release identity: commit SHA and build ID remain immutable per artifact; the compatibility version is not inferred from `package.json` or a CLI default.
- Approval needed: engineering confirms the contract semantics and the named release operator confirms the selector and initial version before deployment work begins.

## D-002 — Release and incident ownership

- Decision: The sole project owner acts as product owner, release operator, incident owner and escalation authority. Escalation is recorded in this repository and its GitHub workflow/issue history; any production-impacting ambiguity stops and returns to the owner.
- Alternatives considered: Inventing separate organizational roles was rejected because this is a solo-owned and solo-operated project.
- Approver and authority: Sole project owner and self-hosted service operator, approved directly in the coordinating conversation.
- Approved on: 2026-08-05.
- Applies from commit/deployment: Gate 0 branch at `d586c73`; no production readiness implied.
- Evidence or runbook: Gate 0 agent log and this decision register.
- Review/expiry date: 2026-11-05 or on any ownership/hosting change, whichever comes first.

## D-003 — Production selector and compatibility scheme

- Decision: The intended production Convex selector is `prod:festive-malamute-715`. The initial shared frontend/backend compatibility version is the opaque tag `v1`; breaking contracts increment it and require a coordinated compatible pair.
- Alternatives considered: Inferring compatibility from `package.json` or a CLI default was rejected.
- Approver and authority: Sole project owner and release operator.
- Approved on: 2026-08-05.
- Applies from commit/deployment: Gate 0 implementation after `d586c73`; production deployment remains confined to V1/V2 and their gates.
- Evidence or runbook: Gate 0 baseline and the detailed execution plan.
- Review/expiry date: Revalidate immediately before every production promotion.

## D-004 — Isolated test environments and ownership

- Decision: Use the owner-approved non-production Clerk instance labeled `holy clerk` with isolated Convex dev deployment `dev:hallowed-hummingbird-284`. The sole owner controls credentials. Agents may configure and use these environments for synthetic Gate 0 fixtures.
- Alternatives considered: Production accounts/data and shared static accounts were rejected.
- Approver and authority: Sole project and environment owner.
- Approved on: 2026-08-05.
- Applies from commit/deployment: Gate 0 branch at `d586c73`; development/test only.
- Evidence or runbook: Authenticated fixture contract and Gate 0 agent log.
- Review/expiry date: 2026-11-05 or when either test environment changes.

## D-005 — Fixture provisioning, cleanup and artifacts

- Decision: Agents may create one run-scoped primary/partner pair, link synthetic data, reuse the pair within a run, and delete/revoke it with idempotent cleanup. Restricted failure artifacts are retained seven days and must pass redaction checks. Missing or ambiguous environment identity fails closed.
- Alternatives considered: Production users, persistent shared credentials, conditional skips and unredacted artifacts were rejected.
- Approver and authority: Sole project and Clerk environment owner.
- Approved on: 2026-08-05.
- Applies from commit/deployment: Gate 0 E1-E3 in the approved isolated environments.
- Evidence or runbook: `docs/testing/authenticated-release-fixtures.md`.
- Review/expiry date: 2026-11-05 or on Clerk/CI provisioning changes.

## D-006 — SLI, baseline and error-budget policy

- Decision: Approve the proposed SLI definitions and targets, a 28-day baseline, and allowlisted telemetry boundaries. Any P0/privacy failure or material budget burn pauses non-critical rollout and opens an owner-visible incident; exceptions require owner, controls and expiry.
- Alternatives considered: Treating build success or liveness HTTP 200 as reliability evidence was rejected.
- Approver and authority: Sole project owner acting as product and operations approver.
- Approved on: 2026-08-05.
- Applies from commit/deployment: Gate 0 telemetry and measurement tasks after `d586c73`.
- Evidence or runbook: `docs/reliability/gate-0-measurement-plan.md`.
- Review/expiry date: Review after the first 28-day baseline and at least quarterly thereafter.
- Implementation record: `docs/reliability/slo.md`, `docs/reliability/error-budget-policy.md` and `docs/reliability/incident-response.md` document the approved contract. No target is labeled achieved until the baseline report exists.

## D-007 — Recovery ownership and objectives

- Decision: The sole project owner is backup/restore owner and recovery approver. Use `dev:hallowed-hummingbird-284` only with synthetic data as the initial non-production rehearsal target. Approve RPO 24 hours and RTO four hours. Agents may perform non-destructive rehearsal work but scripts must reject production selectors and destructive production operations.
- Alternatives considered: A production restore rehearsal and any target containing real user data were rejected. A dedicated preview target may replace the dev target later if a preview deploy key is provisioned and the decision/log are updated first.
- Approver and authority: Sole project owner and self-hosted operator.
- Approved on: 2026-08-05.
- Applies from commit/deployment: Gate 0 X1 rehearsal only; never production restoration.
- Evidence or runbook: `docs/reliability/gate-0-measurement-plan.md` and the future backup/restore runbook.
- Review/expiry date: Revalidate immediately before X1 and every restore rehearsal.

## D-008 — Device-local timezone authority

- Decision: The device-reported IANA timezone is authoritative for user-facing calendar dates. The client sends the current device timezone with date-bearing writes and the backend validates it before comparing dates; stored timezone is updated when the device timezone changes. Date-only values remain `YYYY-MM-DD` calendar values and are never converted through server-local time. An identified user must not silently fall back to UTC; missing or invalid device timezone fails closed until the client supplies a valid IANA zone.
- Alternatives considered: Backend UTC, runner timezone and browser locale strings were rejected because they can shift a user's calendar date or vary by execution environment.
- Approver and authority: Sole project owner, approved directly in the coordinating conversation.
- Approved on: 2026-08-12.
- Applies from commit/deployment: Gate 1 additive timezone contract under the August 19 feature-first policy; production exposure remains separately blocked by D-012 and its exposure decision.
- Evidence or runbook: `docs/plans/2026-08-20-gate-1-trustworthy-cycle-facts-implementation.md` and `convex/_helpers/calendarDates.ts` tests.
- Review/expiry date: Revalidate on client platform/timezone-library changes or 2026-11-12, whichever comes first.

## D-009 — Observation certainty, provenance and primary autonomy

- Decision: Every new period fact records actor/source and explicit certainty for start and end. Exact and approximate dates are both allowed, but approximate values remain approximate facts and are never silently promoted to exact. Partner-assisted entries are accepted immediately for the primary user's history and may be shown as accepted assistance; the menstruating/primary user's later correction or deletion always wins. Partner assistance cannot prevent primary correction/deletion and does not override primary privacy/revocation controls.
- Alternatives considered: Treating partner assistance as pending until primary confirmation was rejected by the owner; silently treating approximate input as exact was rejected because it pollutes later reliability and prediction work.
- Approver and authority: Sole project owner, approved directly in the coordinating conversation.
- Approved on: 2026-08-12.
- Applies from commit/deployment: Gate 1 additive schema and write path under the August 19 feature-first policy; immediate partner assistance is allowed, while production exposure remains blocked by D-012 and its exposure decision.
- Evidence or runbook: `docs/plans/2026-08-20-gate-1-trustworthy-cycle-facts-implementation.md` and `docs/evidence/cycle-facts-gate-1/REPORT.md`.
- Review/expiry date: Revalidate before Gate 2 prediction/phase exposure or 2026-11-12, whichever comes first.

## D-010 — Conservative legacy compatibility

- Decision: Legacy rows are never rewritten into certainty that the old data cannot prove. Rows with missing provenance, system-inferred endings, duplicate/overlap ambiguity or uncertain closure receive explicit `legacy_unknown` compatibility metadata, remain readable, and are excluded from high-confidence cycle facts and prediction/evaluation inputs until a primary correction establishes current truth. The aggregate audit determines counts and migration scope; it does not expose raw histories or delete rows.
- Alternatives considered: Deleting ambiguous rows, choosing the newest duplicate as truth, and labeling inferred endings confirmed were rejected because each can break history or fabricate health facts.
- Approver and authority: Sole project owner, approved directly in the coordinating conversation; privacy/retention authority remains required for destructive lifecycle actions.
- Approved on: 2026-08-12.
- Applies from commit/deployment: Gate 1 audit/migration implementation is additive and locally qualified; production annotation still requires an approved target, retention decision and recovery boundary.
- Evidence or runbook: `docs/plans/2026-08-20-gate-1-trustworthy-cycle-facts-implementation.md`, `docs/evidence/cycle-facts-gate-1/REPORT.md` and `docs/runbooks/cycle-facts-migration.md`.
- Review/expiry date: Revalidate after the aggregate audit and before any protected migration.

## D-012 — Notification data retention (resolved 2026-12-04)

- Decision: Approved by the sole project owner for **notification data**: notification events, inbox items, logical deliveries (including `unknown`/terminal states), delivery attempts, scheduler-authority metadata, notification preferences/controls and, when Gate 6 adds them, push installations. These are retained for as long as the owning account exists. Expiry, cancellation, dismissal and read state hide or stop work; they never delete. There is no automatic age-based deletion.
- Account deletion: No automated cascade exists yet. Until one is built, a user's deletion request is handled manually by the owner/operator. Wiring Clerk's `user.deleted` event to a reviewed cascade (including shared messages and derived notification references) is tracked follow-up work and does not block exposure.
- Legacy `notificationLog`: Deletion of the pre-Gate 4 rows is **approved in principle**. It must be implemented as a separate migration with synthetic tests and a dry-run count before it is run against production; until then the rows stay untouched, hidden from users, and receive no new writes.
- Still pending (earlier safe proposal unchanged): retention of cycle/health history, prediction snapshots, research artifacts and evidence duration. User-visible cycle history stays until explicit primary deletion; no destructive migration or hard deletion of those records.
- Alternatives considered: Age-based auto-deletion was rejected for now because it requires an untested cleanup job; building the account-deletion cascade before exposure was rejected as disproportionate for opt-in relationship notices.
- Approver and authority: Sole project owner (product owner and privacy authority), Gate 6 coordinating conversation 2026-12-04. Not legal advice; revisit under D-001 if target jurisdictions impose specific health-data duties.
- Approved on: 2026-12-04.
- Applies from commit/deployment: Production deployment `prod:festive-malamute-715` at compatibility `v1`, together with D-019.
- Evidence or runbook: `docs/plans/2026-12-04-gate-6-push-dated-execution.md` section 2; `docs/plans/2026-09-27-gate-4-event-privacy-retention-execution.md` (retention matrix).
- Review/expiry date: Before adding automatic deletion, before the Clerk deletion cascade ships, before the legacy-log migration runs, or when D-001 jurisdictions are set.

## D-019 — Production exposure of the in-app notification path

- Decision: Set `CB_CONNECT_NOTIFICATION_OUTBOX_V1`, `_PROJECTION_V1`, `_DELIVERY_V1` and `_INBOX_V1` to `true` in production for all users. Every purpose preference still defaults to off, so nothing appears until a user enables a notice type. Only the five relationship notices (`partner_linked`, `partner_message`, `partner_nudge`, `partner_chat_cleared`, `connected_since_updated`) can render; all health/inferred-health templates remain `blocked_d011`, and `CB_CONNECT_NOTIFICATION_SCHEDULER_V1` stays unset. With the outbox on, assisted-period events are recorded but denied at projection.
- Alternatives considered: A staff-only cohort was not chosen; these flags are deployment-wide and per-user opt-in already limits exposure.
- Approver and authority: Sole project owner/operator, 2026-12-04.
- Approved on: 2026-12-04.
- Applies from commit/deployment: `prod:festive-malamute-715`, frontend/backend `82f10a9`, compatibility `v1`.
- Evidence or runbook: Rollback is unsetting the four flags (`convex-safe-exec production -- env remove …`); existing inbox rows stay stored under D-012. Push (Gate 6) is not included and needs its own enablement.
- Review/expiry date: Before enabling the scheduler flag, any D-011 template, or the push channel.

## Resolution format

When resolving a decision, update its row and append a section using:

```markdown
## D-NNN — Decision title

- Decision:
- Alternatives considered:
- Approver and authority:
- Approved on:
- Applies from commit/deployment:
- Evidence or runbook:
- Review/expiry date:
```


## D-013 — Gate 3 benchmark protocol freeze

- Decision: Freeze G3-BENCH-V1 before any real candidate outcome review. Users are deterministically partitioned by pseudonymous stable hash into 60% development, 20% calibration and 20% locked final evaluation; each user's folds remain chronological. External academic data may be used for reproduction, estimator selection, robustness/subgroup work and initial history-band calibration only when its source/license or permission, cohort, de-identification, fields, checksum and transfer limitations are recorded. It does not become a Gate 3 population-trained point-prediction prior. Point predictions remain configured-baseline plus the user's own eligible history. Metrics, subgroups, calibration targets and promotion criteria are those frozen in `docs/research/cycle-benchmark-protocol.md`.
- Alternatives considered: synthetic-only qualification was judged too weak for eventual model promotion; importing an external population-trained model directly into Gate 3 was rejected because cohort transferability is not established; using the same data for model selection and final evaluation was rejected for leakage/overfitting risk.
- Approver and authority: Product/model policy approved by the sole project owner on 2026-09-20. Dataset permission/consent basis where applicable and the named engineering/statistical preregistration review authority remain required before real external/CB Connect outcome reports are opened.
- Approved on: Product protocol 2026-09-20; remaining authority pending.
- Applies from commit/deployment: Planning/implementation branch `codex/gate3implementation`; synthetic/golden benchmark implementation may proceed. No production exposure is authorized.
- Evidence or runbook: `docs/research/cycle-benchmark-protocol.md`, `docs/research/2026-09-20-gate-3-prediction-literature-review.md`, and `docs/plans/2026-09-20-gate-3-personalized-prediction-implementation.md`.
- Review/expiry date: Revalidate before the first real dataset manifest is admitted and before opening every new locked evaluation holdout.

## D-017 — Gate 3 prediction product/model contract

- Decision: Approve the complete Gate 3 design freeze: provisional three-interval personalization floor subject to stricter benchmark evidence; one globally approved estimator first; whole eligible history retained with rolling/recency candidates; isolated surprises primarily increase uncertainty while persistent shifts may adapt the point; high variability still receives the best defensible range with lower quality; possible missing logs are preserved/flagged, never fabricated into cycles; authorized partner-assisted exact starts are immediately eligible under D-009; narrow partner correction is allowed only for authorized assisted records while primary correction/deletion remains final; hard context segmentation is private and user-controlled while automatic change detection may only influence/suggest; user-facing probability is reserved for calibrated intervals while an internal numeric quality diagnostic may remain engineering-only; subjective feedback is not a modelling label; Gate 3 prediction features remain start-to-start only; partner projection is reduced and care-oriented; evaluation uses development/calibration/locked holdout partitions.
- Alternatives considered: primary-confirmation gating for partner entries, automatic hard segmentation, per-user estimator routing, public-data population point priors, arbitrary user-visible confidence percentages, symptom/pain features, and variability-driven abstention were rejected for Gate 3.
- Approver and authority: Sole project owner, approved directly in the 2026-09-20 Gate 3 design review. D-012/D-013/D-015/D-016 retain their separate authorities and blockers.
- Approved on: 2026-09-20.
- Applies from commit/deployment: Gate 3 planning and subsequent default-off/non-production implementation only; no production exposure implied.
- Evidence or runbook: `docs/decisions/2026-09-20-gate-3-prediction-design-freeze.md` and `docs/plans/2026-09-20-gate-3-personalized-prediction-implementation.md`.
- Review/expiry date: Revalidate only on material new evidence, before a protocol-version change, or before promoting a materially different model family.

## D-018 — Fresh-relationship phase-sharing default

- Decision: Pending. Confirm whether phase visibility remains enabled when a new partner is paired after revocation, should be disabled until the primary explicitly enables it, or needs another explicit consent boundary. Existing pairing behavior sets `sharingPhase` to true; relationship-integrity remediation preserves that field until the product owner resolves its replacement behavior.
- Alternatives considered: Engineering did not choose a new default or consent interaction because neither is approved for a replacement relationship.
- Approver and authority: Product owner; privacy authority for any consent-boundary decision.
- Approved on: Pending.
- Applies from commit/deployment: Re-pairing only; `sharingPain` and `sharingPeriodWrite` use their already-documented false defaults.
- Evidence or runbook: GitHub issue #43 and the relationship-integrity remediation PR.
- Review/expiry date: Resolve before claiming #43 fully closed or changing replacement-partner phase access.
