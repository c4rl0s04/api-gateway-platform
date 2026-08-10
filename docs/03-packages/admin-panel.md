---
title: admin-panel
type: package
doc_status: current
implementation_status: partial
last_verified: 2026-08-10
tags:
  - type/package
  - area/admin-panel
sources:
  - packages/admin-panel/package.json
  - packages/admin-panel/app
  - packages/admin-panel/components/access-screen.tsx
  - packages/admin-panel/components/session-shell.tsx
  - packages/admin-panel/components/playground-workspace.tsx
  - packages/admin-panel/components/personal-lab-workspace.tsx
  - packages/admin-panel/components/lab-quick-playground.tsx
  - packages/admin-panel/components/lab-proxy-inspector.tsx
  - packages/admin-panel/components/lab-revision-workspace.tsx
  - packages/admin-panel/components/lab-advanced-workspace.tsx
  - packages/admin-panel/lib/api-client.ts
  - packages/admin-panel/lib/playground-service.ts
  - infra/keycloak/themes/api-gateway/login
  - scripts/dev-local.sh
aliases: []
---

# admin-panel

> [!summary] At a glance
> `admin-panel` is a Next.js control-plane UI with OIDC Authorization Code + PKCE, an HttpOnly session, a Management API BFF, and a shared visual foundation for administrative access.

## Responsibility

The package is the browser interface for organization, proxy creation and
deployment, app, certificate authority, certificate, runtime status, audit,
and policy-aware proxy testing. It also owns the pre-authentication session
surface shown before the browser redirects to the identity provider.

## Boundaries

The browser never calls internal Management API directly. Route handlers own
OIDC login/callback/logout and proxy authenticated `/api/management/*` calls.
The Admin Panel does not render username or password fields and never receives
those credentials; the Keycloak login theme is a separate runtime resource.

## Public Contracts

- `GET /api/auth/login`, callback, session, and logout.
- `/api/management/[...path]` authenticated BFF.
- `POST /api/playground` constrained gateway execution BFF.
- `/api/lab/[...path]` OIDC-authenticated Personal Lab BFF.
- `POST /api/lab/playground` constrained workspace gateway executor.
- Dashboard, configured proxy creation, inventory/detail, applications,
  authorities, certificates, proxy playground, and Personal Lab pages.

## Runtime Flow

The session shell first renders the stable access surface while it requests
`/api/auth/session`. A `401` exposes the sign-in command, while service and
network failures expose an inline retry state. The sign-in command redirects to
Keycloak. PKCE state and verifier are HttpOnly cookies; callback exchange stores
the short-lived access token in an HttpOnly cookie. Client components call the
BFF for reads and mutations.

The playground reads proxy metadata through the Management API BFF. Its
dedicated server route revalidates the active deployment and operation, checks
any edited URL against that deployment origin and operation path, and sends the
request to Envoy over the internal network. OpenAPI request bodies provide
media types and editable examples, while a live redacted cURL shows the request
before execution. It supports API key, existing Bearer tokens, automatic
Client Credentials and JWT Bearer exchanges, and direct execution of the
managed OAuth token and JWKS operations. `gatewayctl` adds an origin-bound local
client for assertion signing and mTLS execution because private client keys
must never enter the browser or BFF. The standard Playground only matches and
uses installed certificates; CRT registration belongs to the application
configuration. It builds a shell-quoted local import command and refreshes the
agent's public identity list after the operator runs it; the panel never submits
the entered filesystem paths to the platform. The Personal Lab separately owns
its guided CSR issuance and certificate installation workflow.

The Personal Lab page provisions and reads an OIDC-owned workspace through the
Lab BFF. It displays a runnable sample, a quick policy-aware executor, a proxy
inspector, an immutable revision editor, and advanced workflows for upstreams, revisions,
deployments, products, apps, credentials, and audit. The inspector exposes each
logical proxy's active routes, products and scopes, immutable revisions,
operations, targets, and ordered policy configuration. The server-side executor
only accepts resources from the active workspace and rewrites the selected
deployment to its workspace hostname.

From the inspector, `Create revision` opens a dedicated five-step workspace.
It can hydrate the exact OpenAPI and Gateway source of any previous revision or
start with a blank contract. The shared definition, routing, and policy editors
produce a validated multipart import, show a normalized change summary, and
then optionally deploy the new revision. Deploy and rollback actions wait for
`/api/lab/runtime-sync`; PostgreSQL state is not presented as applied runtime
state until all live gateway instances confirm the outbox version.

The page keeps those responsibilities in four distinct reading bands: workspace
context, quick execution, proxy inspection, and advanced construction. Runtime
and policy evidence use normal operational text sizes rather than metadata
sizes. Advanced construction follows the dependency order vertically, with a
separate form region for each upstream, proxy/deployment, product, application,
credential, and audit step; it collapses to the same linear order on narrow
viewports.

## Authentication Interface

The pre-authentication surface and the `api-gateway` Keycloak login theme share
the following visual contract:

- Geist Sans for interface text and Geist Mono for technical identifiers.
- An off-white canvas, white surfaces, graphite text, and dark red accent.
- The Lucide `Waypoints` symbol and `API Gateway Platform` product name.
- A shadow-defined access surface, deliberate whitespace, and a quiet security
  footer that keeps the login hierarchy consistent across both runtimes.
- Maximum `8px` radius, tactile command states, visible keyboard focus, controls
  of at least `44px`, and reduced-motion support.

Admin Panel tokens are defined in `app/globals.css`. Keycloak owns its own
self-contained copies of the fonts and equivalent tokens under
`infra/keycloak/themes/api-gateway/login`; the theme inherits `keycloak.v2` and
does not override FreeMarker templates. The generated local realm selects the
theme through `loginTheme: api-gateway` and displays the product name through
`displayName`.

## Configuration

Compose serves the panel on host port `8080`. `MANAGEMENT_API_URL`,
`OIDC_ISSUER`, `OIDC_INTERNAL_BASE_URL`, `OIDC_CLIENT_ID`, and
`OIDC_CALLBACK_URL` configure its control-plane integrations.
`PLAYGROUND_ENVOY_URL`, `PLAYGROUND_CA_CERT_FILE`, and
`PLAYGROUND_REQUEST_TIMEOUT_MS` configure trusted data-plane execution.

## Tests

Tests cover RFC 7636 S256 challenges, random URL-safe OIDC state, BFF token
selection, session failure states, proxy draft reduction and step validity,
Gateway YAML hydration and serialization, immutable revision source loading,
revision difference summaries, policy/path constraints, multipart
request formatting, playground destination constraints, OpenAPI request
examples, managed OAuth execution and redaction, error-to-step mapping, and
the rendered retry action. Local-agent parsing/session tests and Lab portal
tests cover pairing, workspace BFF mapping, quick execution, and advanced
resource payloads.
Platform configuration tests verify the generated realm metadata and read-only
Keycloak theme mount.

## Limitations

- The session does not implement refresh tokens; users log in again after token
  expiry.
- Automated browser tests are not yet part of the package suite.
- Proxy and revision drafts are intentionally not persisted across refreshes or navigation.

## Related Notes

- [[Control Plane Flow]]
- [[Authentication and Authorization]]
- [[Management API]]
- [[How to Use the Proxy Playground]]
- [[How to Learn the Gateway with the Lab]]
- [[How to Connect Local Keys to the Playground]]
- [[Ports]]
