---
title: "Authentication and Authorization"
type: architecture
doc_status: current
implementation_status: implemented
last_verified: "2026-09-02"
tags:
  - type/architecture
  - area/security
sources:
  - packages/database/prisma/schema.prisma
  - packages/gateway-core/src/auth/authorization.ts
  - packages/gateway-core/src/policies/oauth/oauth-token.policy.ts
  - packages/gateway-core/src/policies/oauth/oauth-access-token.policy.ts
  - packages/gateway-core/src/policies/auth/mtls.policy.ts
  - packages/management-api/src/services/applications.ts
  - packages/management-api/src/services/developer-tokens.ts
  - packages/admin-panel/app/api/auth
  - packages/admin-panel/components/session-shell.tsx
  - packages/gateway-cli/src/operations.ts
  - infra/keycloak/themes/api-gateway/login
  - infra/envoy/envoy.yaml
aliases:
  - Authentication Architecture
---

# Authentication and Authorization

> [!summary] At a glance
> Applications own credentials; credentials authenticate clients; approved product grants authorize proxies, environments, and scopes. OAuth exchanges supported client authentication for short-lived, environment-bound RS256 access tokens.

## Conceptual Prerequisites

Readers new to API security should begin with
[[Client Identity and API Authorization]], then use
[[Choosing a Client Authentication Method]] to compare the four supported
methods. [[TLS and mTLS at the Gateway]],
[[OAuth 2.0 for Machine-to-Machine Access]], and
[[JWTs, Assertions, and Access Tokens]] explain the protocol mechanics used
below.

## Context

The gateway supports four client-facing methods:

- API key: `consumerKey` in a configurable header.
- OAuth Client Credentials: `consumerKey` and a one-time-issued secret.
- OAuth JWT Bearer Grant: a short-lived assertion signed by an application key.
- Direct mTLS: a certificate validated by a trusted ingress.

Authentication and authorization are separate. A valid credential does not
grant API access until it has an approved `CredentialProductGrant`.

## Components

```mermaid
erDiagram
  Organization ||--o{ DeveloperApp : owns
  DeveloperApp ||--o{ AppCredential : has
  AppCredential ||--o{ AppPublicKey : verifies_assertions
  AppCredential ||--o{ AppCertificate : identifies_mtls
  CertificateAuthority ||--o{ AppCertificate : issues
  AppCredential ||--o{ CredentialProductGrant : receives
  ApiProduct ||--o{ CredentialProductGrant : authorizes
  ApiProduct }o--o{ ApiProxy : bundles
  ApiProduct }o--o{ Environment : optionally_allows
  ApiProxy ||--o{ ProxyDeployment : deploys
```

`AppCredential` is the common identity anchor. Every credential has a generated
consumer key and a generated secret whose salted scrypt hash is the only stored
form. The selected endpoint policy determines how that credential is used:
API key resolves the consumer key, Client Credentials also verifies the secret,
JWT Bearer requires an active `AppPublicKey`, and mTLS requires an active
`AppCertificate`. Public JWKs and certificates are optional, independently
revocable records with validity windows.

Application registration creates the app, its initial credential, and approved
product grants in one transaction. The plaintext consumer secret appears only
in the creation response. A failed product or scope validation rolls back the
entire aggregate.

The system-managed `platform-oauth` proxy exposes local endpoints at
`POST /oauth/token` and `GET /oauth/.well-known/jwks.json` in every environment.
Local endpoints return from a terminal policy and never invoke an upstream.
The request hostname selects the environment. Its `publicOrigin` is the access
token issuer and `<publicOrigin>/oauth/token` is the assertion audience.

Personal labs apply an additional ownership boundary. The workspace hostname
selects a workspace-scoped copy of `platform-oauth`; credentials must belong to
that workspace and issued access tokens include `workspace_id`. A lab API key,
assertion, access token, or certificate cannot authorize another lab or a
standard environment. The Playground can use [[Local Client Agent Architecture|gatewayctl]]
to sign assertions and execute mTLS while private keys remain on the client.

### Administrative Login Boundary

The Admin Panel and Keycloak have deliberately separate responsibilities. The
Admin Panel checks its HttpOnly session and starts Authorization Code + PKCE by
redirecting the browser to `/api/auth/login`. Keycloak renders the real login
form, receives the username and password, and returns only an authorization
code to the callback. The Admin Panel exchanges that code server-side and never
receives or stores the user's password.

The `api-gateway` Keycloak theme changes only presentation. It inherits the
native `keycloak.v2` templates so validation, password-manager behavior, error
messages, keyboard behavior, and OIDC semantics remain owned by Keycloak.

```mermaid
sequenceDiagram
  Browser->>Admin Panel: GET /
  Admin Panel-->>Browser: Administrative access surface
  Browser->>Admin Panel: GET /api/auth/login
  Admin Panel-->>Browser: Redirect with PKCE challenge
  Browser->>Keycloak: Authorization request
  Keycloak-->>Browser: Themed native login form
  Browser->>Keycloak: Username and password
  Keycloak-->>Browser: Redirect with authorization code
  Browser->>Admin Panel: GET /api/auth/callback
  Admin Panel->>Keycloak: Code + PKCE verifier
  Keycloak-->>Admin Panel: Access token
  Admin Panel-->>Browser: HttpOnly session cookie
```

## Data Flow

### API Key

```mermaid
sequenceDiagram
  Client->>Gateway: x-api-key: consumerKey
  Gateway->>PostgreSQL: credential + approved grants
  Gateway->>Gateway: check status, expiry, approved grant, proxy, environment
  Gateway->>Backend: forward authorized request
```

### Client Credentials

```mermaid
sequenceDiagram
  Client->>Token endpoint: Basic consumerKey:consumerSecret
  Token endpoint->>PostgreSQL: credential + approved grants
  Token endpoint->>Token endpoint: verify scrypt hash and scopes
  Token endpoint-->>Client: RS256 access token
```

### JWT Bearer Grant

```mermaid
sequenceDiagram
  Client->>Token endpoint: signed JWT assertion
  Token endpoint->>PostgreSQL: credential, JWK, approved grants
  Token endpoint->>Redis: SET replay key NX EX
  Token endpoint->>Token endpoint: verify RS256, kid, aud, iss, sub, iat, exp, jti
  Token endpoint-->>Client: RS256 access token
```

### Access Token

```mermaid
sequenceDiagram
  Client->>Gateway: Authorization: Bearer access_token
  Gateway->>Gateway: verify RS256 and claims in memory
  Gateway->>Gateway: check environment_id, proxy_ids, scopes
  Gateway->>Backend: forward authorized request
```

### Developer Multi-Proxy Token

An authorized administrator can issue a short-lived token for manual testing
without creating a privileged application credential. This is not a global or
master token: it is restricted to one standard organization, one `qual`
environment, explicitly selected active products and proxies, and a subset of
their scopes.

```mermaid
sequenceDiagram
  Administrator->>Management API: Select organization, qual environment, products, proxies, scopes
  Management API->>PostgreSQL: Validate role and complete authorization boundary
  Management API->>Gateway: One-time internal developer grant
  Gateway->>Redis: Reject replay with SET NX EX
  Gateway-->>Administrator: Environment-bound RS256 access token
  Administrator->>Selected proxies: Authorization: Bearer access_token
```

`platformAdmin` may issue one for any standard organization;
`organizationAdmin` may issue one only for its organization; `viewer` cannot
issue one. The internal authorization assertion lasts 30 seconds and is signed
with a shared secret kept outside Git. The resulting access token lasts from 60
to 900 seconds, contains `token_kind=developer` and `organization_id`, and is
accepted only by the selected proxies. Issuance is audited without persisting
the token.

### Direct mTLS

```mermaid
sequenceDiagram
  Client->>Envoy: TLS client certificate
  Envoy->>Envoy: validate CA chain, dates, EKU and CRL
  Envoy->>Gateway: connection-derived SHA-256 fingerprint
  Gateway->>Gateway: validate immediate source CIDR
  Gateway->>PostgreSQL: certificate, credential, approved grants
  Gateway->>Backend: forward authorized request
```

For a personal lab, the same flow additionally verifies that the certificate's
credential organization owns the workspace selected by the request hostname.

## Failure Modes

| Failure | Behavior |
| --- | --- |
| PostgreSQL unavailable during API key, token issuance, or mTLS | Policy `failureMode`; security policies default closed |
| Redis unavailable during JWT assertion replay protection | Reject `invalid_grant`; always fail closed |
| Invalid signing key or trusted CIDR configuration | Gateway startup fails; readiness is never reached |
| Invalid access-token signature or claims | `401` |
| Token issuer from another environment | `401` |
| Lab credential or token used on another workspace hostname | `401` or `403` |
| Wrong `environment_id`, proxy, or missing scope | `403` |
| Credential, grant, JWK, or certificate revoked | New DB-backed authentication fails immediately |
| Access token revoked indirectly after issuance | Remains valid until `exp` |

## Constraints

- RS256 only.
- Access tokens default to 900 seconds and cannot exceed 3600 seconds.
- Developer tokens last 60-900 seconds and are restricted to `qual`.
- Developer tokens never bypass product, proxy, environment, organization, or
  scope boundaries.
- JWT assertions cannot span more than 120 seconds and are single-use.
- No refresh tokens or individual access-token persistence/revocation.
- One authentication policy per business endpoint.
- Envoy removes client-supplied identity headers and writes the fingerprint
  derived from the live TLS connection.
- Client private keys never enter the platform; managed issuance accepts CSRs.
- Browser-generated JWT keys are an in-memory lab convenience; reusable or
  mTLS client keys use the local agent.
- Authorization code, password, implicit, `private_key_jwt`, and direct external
  JWT validation are not supported.

## Sources

- [[Data Model]]
- [[Runtime Request Flow]]
- [[OAuth 2.0]]
- [[ADR-005 Signed OAuth Tokens]]
- [[Multi-Client PKI]]
- [[Local Client Agent Architecture]]
- [[Personal Gateway Lab]]
