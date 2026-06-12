<!--
Sync Impact Report
- Version change: TEMPLATE → 1.0.0
- Modified principles: N/A (initial ratification)
- Added sections:
  - Core Principles: I. Code Quality, II. Testing Standards, III. User Experience Consistency, IV. Performance Requirements
  - Additional Constraints (technology stack & tooling)
  - Development Workflow & Quality Gates
  - Governance
- Removed sections: none (placeholders replaced)
- Templates requiring updates:
  - .specify/templates/plan-template.md ✅ (Constitution Check section is generic and already references this file)
  - .specify/templates/spec-template.md ✅ (no constitution-specific references requiring change)
  - .specify/templates/tasks-template.md ✅ (existing task categories already cover testing/perf/UX work)
  - .specify/templates/commands/*.md — none present, skipped
- Follow-up TODOs: none
-->

# Ebook Checkout Constitution

## Core Principles

### I. Code Quality

All code MUST pass linting (`turbo run lint`) and type-checking
(`turbo run check-types`) before it is considered complete; these checks
MUST be run for every package affected by a change, not just the one being
edited. Code MUST be formatted with the project's Prettier configuration
(`npm run format`) prior to commit. New code MUST follow the existing
patterns and conventions of the package it is added to (naming, module
boundaries, shared `@repo/*` packages for cross-app logic) rather than
introducing one-off styles. Dead code, unused exports, and commented-out
blocks MUST NOT be merged. Every non-trivial function or module MUST have a
clear, single responsibility; if a change requires a comment to explain
*what* the code does, the code MUST be restructured or renamed instead —
comments are reserved for *why* a non-obvious decision was made.

**Rationale**: A monorepo with shared UI and config packages compounds the
cost of inconsistent style and untyped code across every app that depends on
it. Automated checks are the only scalable way to keep quality bars uniform
across `apps/*` and `packages/*`.

### II. Testing Standards (NON-NEGOTIABLE)

Every new feature or bug fix MUST include automated tests that fail before
the change and pass after it. Unit tests are required for business logic
(checkout flow, pricing, cart/order state, ebook entitlement and licensing
rules); integration or contract tests are REQUIRED for any API boundary,
shared package interface, or inter-app communication. Bug fixes MUST include
a regression test that reproduces the original defect. Tests MUST run via
`turbo run test` (or the package-local equivalent) in CI before a change is
merged; a failing or skipped test blocks merge. Test code MUST be treated
with the same quality bar as production code — no disabled assertions, no
`it.skip` left in committed code without an open tracking issue referenced
in the test description.

**Rationale**: Checkout and entitlement logic directly affects revenue and
customer access to purchased content. Untested changes in this path risk
silent financial or access-control regressions that are costly to detect
after release.

### III. User Experience Consistency

User-facing apps (`apps/web`, `apps/docs`, and any future storefront/admin
apps) MUST share a single visual and interaction language via the
`@repo/ui` package; new UI components MUST be added to `@repo/ui` rather
than duplicated per app when they are used (or likely to be used) in more
than one place. Checkout, account, and order-status flows MUST present
consistent terminology, error messages, and status states across every
surface where they appear (web app, emails, admin views). Every
user-facing error MUST give the user a clear next action (retry, contact
support, return to cart) — silent failures or raw technical error text MUST
NOT be shown to end users. Accessibility basics (semantic HTML, keyboard
navigation, sufficient color contrast) MUST be preserved for any new or
modified UI component.

**Rationale**: A checkout flow that behaves or looks differently across
surfaces erodes user trust at the exact moment a purchase decision is being
made, directly impacting conversion and support load.

### IV. Performance Requirements

Pages and API responses on the critical checkout path (cart, checkout,
payment confirmation, order status) MUST avoid unnecessary client/server
round-trips and MUST NOT introduce render-blocking synchronous work that
measurably increases Largest Contentful Paint or Time to First Byte on
those pages. Data fetching MUST avoid N+1 patterns; list and order
endpoints MUST be paginated or bounded rather than returning unbounded
result sets. Bundle size for shared packages (`@repo/ui` and others
consumed by multiple apps) MUST NOT grow without justification — new
dependencies added to a shared package MUST be evaluated for their size
impact on every consuming app. Performance-sensitive changes (anything
touching the checkout path or shared package dependencies) MUST note the
expected performance impact in the PR description.

**Rationale**: Checkout is the most latency- and reliability-sensitive part
of the product; small regressions here have outsized effects on conversion,
and because `@repo/ui` is shared, a regression introduced once propagates
to every app in the monorepo.

## Additional Constraints

- The project is a Turborepo (npm workspaces) monorepo; all apps and
  packages are TypeScript. New apps or packages MUST integrate with the
  root `turbo.json` pipeline (`build`, `dev`, `lint`, `check-types`, and
  `test` once introduced) so they participate in the shared task graph.
- Shared configuration (`@repo/eslint-config`, `@repo/typescript-config`)
  MUST be reused rather than re-implemented; deviations require explicit
  justification recorded in the relevant package's README.
- Task Master (`.taskmaster/`) is the system of record for planning and
  task status; `tasks.json` and `config.json` MUST only be modified via
  `task-master` commands, never edited by hand.

## Development Workflow & Quality Gates

- Every change MUST pass `turbo run lint`, `turbo run check-types`, and the
  test suite for affected packages before being merged.
- Pull requests touching the checkout, payment, or entitlement flows MUST
  describe the testing performed and any performance considerations (per
  Principle IV).
- Code review MUST verify compliance with Principles I–IV; reviewers MUST
  reject changes that introduce duplicated UI components, untested
  business logic, or unbounded data fetches without flagging them.
- Specs, plans, and tasks produced via Spec Kit (`/speckit.*` commands)
  MUST reference this constitution's principles when making design
  trade-offs, and any deviation MUST be explicitly justified in the plan's
  Complexity Tracking section.

## Governance

This constitution supersedes other informal practices and ad-hoc
conventions where they conflict. Amendments require: (1) a documented
rationale for the change, (2) an update to this file via the
`/speckit.constitution` command so the Sync Impact Report and version are
kept current, and (3) propagation of any resulting changes to dependent
templates (`plan-template.md`, `spec-template.md`, `tasks-template.md`) in
the same change.

Versioning follows semantic versioning: MAJOR for backward-incompatible
removals or redefinitions of principles, MINOR for new principles or
materially expanded guidance, PATCH for clarifications and wording fixes.

All PRs and reviews MUST verify compliance with this constitution.
Complexity or deviation from these principles MUST be justified in the
relevant plan's Complexity Tracking section. Use `.taskmaster/CLAUDE.md`
for runtime Task Master workflow guidance.

**Version**: 1.0.0 | **Ratified**: 2026-06-11 | **Last Amended**: 2026-06-11
