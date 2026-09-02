---
title: Monorepo and Packages
type: architecture
doc_status: current
implementation_status: partial
last_verified: 2026-08-11
tags:
  - type/architecture
  - area/project
sources:
  - package.json
  - packages/shared/package.json
  - packages/database/package.json
  - packages/pki/package.json
  - packages/gateway-cli/package.json
  - packages/gateway-core/package.json
  - packages/management-api/package.json
  - packages/lab-egress/package.json
  - packages/admin-panel/package.json
aliases: []
---

# Monorepo and Packages

> [!summary] At a glance
> npm workspaces coordinate eight packages with a deliberate dependency direction from shared contracts, persistence, and PKI toward runtime applications.

## Context

The root `package.json` includes every directory under `packages/*`. Root
scripts delegate build, test, lint, and development tasks to those workspaces.

## Components

```mermaid
flowchart TD
    SHARED["@api-gateway/shared"] --> DATABASE["@api-gateway/database"]
    PKI["@api-gateway/pki"] --> GATEWAYCTL["@api-gateway/gatewayctl"]
    DATABASE --> GATEWAY
    DATABASE --> EGRESS["@api-gateway/lab-egress"]
    DATABASE --> MANAGEMENT["management-api"]
    PKI --> MANAGEMENT
    MANAGEMENT -. "HTTP/BFF" .-> PANEL["admin-panel"]
```

| Package | Current responsibility | Status |
| --- | --- | --- |
| [[shared]] | Routing, deployment, and policy contracts | Implemented |
| [[database]] | Prisma schema, client, seeds, and deployment operation | Implemented |
| [[pki]] | Reusable X.509, CRL, trust-bundle, and client CSR operations | Implemented |
| [[gatewayctl]] | Local developer CLI and loopback client-key agent | Implemented |
| [[gateway-core]] | Routing, policy execution, and forwarding | Implemented |
| [[management-api]] | OIDC-authorized PKI control plane; general gateway CRUD remains partial | Partial |
| [[lab-egress]] | Isolated Lab egress and constrained upstream forwarding | Implemented |
| [[admin-panel]] | OIDC session, BFF, and PKI views; proxy/product mutation remains partial | Partial |

## Data Flow

`shared` and `pki` must not depend on runtime applications. `database` owns
persistence. `gateway-core` and `lab-egress` consume validated configuration.
`gatewayctl` consumes PKI operations but does not access database state. The
Management API should call database domain operations rather than duplicating
invariants.

## Failure Modes

- Building a consumer before its internal dependencies can leave stale `dist` output.
- Root `dev` starts all available workspace dev scripts and can encounter port collisions.
- Placeholder test and lint scripts can produce a successful command without meaningful coverage.

## Constraints

Package names are not fully uniform: internal libraries use the
`@api-gateway/*` scope while application packages currently use unscoped names.
This is existing behavior, not a documentation convention.

## Sources

See each package note for boundaries and public contracts.
