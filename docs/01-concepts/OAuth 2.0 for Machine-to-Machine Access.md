---
title: OAuth 2.0 for Machine-to-Machine Access
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-09-02
tags:
  - type/concept
  - area/security
sources:
  - packages/gateway-core/src/policies/oauth/oauth-token.policy.ts
  - packages/gateway-core/src/policies/oauth/oauth-access-token.policy.ts
  - packages/gateway-core/src/oauth/runtime.ts
  - packages/shared/src/policies/config.ts
aliases:
  - Machine-to-Machine OAuth
  - OAuth Client Credentials Explained
---

# OAuth 2.0 for Machine-to-Machine Access

> [!summary] At a glance
> OAuth lets a machine client exchange long-lived authentication material for a short-lived, limited access token that protected APIs can verify without receiving the original secret or private key.

## Definition

OAuth 2.0 is an authorization framework built around access tokens. Instead of
sending a long-lived secret or private key to every protected API, a client
first authenticates at a token endpoint and receives a short-lived token.

This project implements machine-to-machine access. It does not ask a human user
to approve access in a browser and does not implement interactive OAuth grants.

## Roles in This Project

| OAuth idea | Project component |
| --- | --- |
| Client | Developer app using one app credential |
| Authorization server | System-managed gateway token and JWKS endpoints |
| Token endpoint | `POST /oauth/token` in the hostname-selected environment |
| Protected resource | A proxy operation using `oauth-access-token` |
| Access token | Short-lived RS256 JWT issued by the gateway |
| Permission | Product, proxy, environment, and scope authorization |

The request hostname matters. It selects the environment, which becomes the
token issuer and authorization boundary.

## Why Exchange Credentials for a Token?

Long-lived client material is valuable. A consumer secret or private signing
key should be exposed to as few systems as possible.

An access token:

- has a short expiration time;
- contains only approved products, proxies, environment, and scopes;
- can be presented without resending the original client secret;
- can be verified locally by protected endpoints;
- limits the effect of credential revocation to the remaining token lifetime.

## Client Credentials Grant

Client Credentials authenticates with a consumer key and secret:

```mermaid
sequenceDiagram
    participant Client
    participant Token as Token endpoint
    participant DB as PostgreSQL
    participant API as Protected API
    Client->>Token: consumerKey + consumerSecret + requested scopes
    Token->>DB: Load credential and approved product grants
    Token->>Token: Verify secret hash, environment grants, and scopes
    Token-->>Client: Short-lived RS256 access token
    Client->>API: Authorization: Bearer access_token
    API->>API: Verify signature, claims, proxy, environment, and scopes
    API-->>Client: Protected response
```

The platform stores only a salted scrypt hash of the consumer secret. The
plaintext secret is returned once when the credential is created.

## JWT Bearer Grant

JWT Bearer replaces the shared secret with proof of a private signing key:

```mermaid
sequenceDiagram
    participant Client
    participant Token as Token endpoint
    participant DB as PostgreSQL
    participant Redis
    Client->>Client: Sign short-lived JWT assertion with private key
    Client->>Token: JWT assertion
    Token->>DB: Load credential, public JWK, and grants
    Token->>Token: Verify signature, kid, iss, sub, aud, times, and jti
    Token->>Redis: Reject reuse of the assertion jti
    Token-->>Client: Short-lived RS256 access token
```

The client private key never enters the platform. The registered public JWK lets
the token endpoint verify the assertion. Redis provides replay protection so
the same assertion cannot be exchanged twice.

The assertion and returned access token are different JWTs:

- The client assertion authenticates the client at the token endpoint.
- The gateway access token authorizes calls to protected APIs.

See [[JWTs, Assertions, and Access Tokens]] for the distinction.

## Scopes and Boundaries

A scope is a named permission such as `accounts:read`. A requested scope must be
allowed by the token policy, active API products, and credential grants. A scope
does not bypass product, proxy, or environment authorization.

The access token records the authorized environment, proxy IDs, product IDs,
scopes, client identity, issuer, audience, and expiration. A token issued for
one environment or proxy is rejected when used outside that boundary.

## Supported and Unsupported Flows

Current public client grants:

- Client Credentials;
- JWT Bearer Grant.

The platform does not implement Authorization Code, Implicit, Resource Owner
Password, refresh tokens, `private_key_jwt`, or arbitrary third-party JWT
authentication. Administrator developer tokens use a separate internal
exchange and are not a general client grant.

Exact parameters, lifetimes, claims, and error responses belong to
[[OAuth Token Issuance]] and [[OAuth Access Token Verification]].

## Common Misunderstandings

- OAuth is not the same as JWT. OAuth defines a token-based flow; JWT is one
  possible token format.
- Client Credentials does not mean the key and secret are sent to every API.
  They are sent only to the token endpoint.
- JWT Bearer does not make the client assertion the API access token.
- A valid token signature is only one check; issuer, audience, expiry,
  environment, proxy, and scopes must also match.
- Revoking a credential stops new tokens but does not erase a token already
  issued. That token remains usable until its short expiration.

## Related Notes

- [[Client Identity and API Authorization]]
- [[JWTs, Assertions, and Access Tokens]]
- [[OAuth 2.0]]
- [[OAuth Token Issuance]]
- [[OAuth Access Token Verification]]
- [[ADR-005 Signed OAuth Tokens]]
