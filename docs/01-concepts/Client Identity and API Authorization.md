---
title: Client Identity and API Authorization
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-09-02
tags:
  - type/concept
  - area/security
sources:
  - packages/database/prisma/schema.prisma
  - packages/gateway-core/src/auth/authorization.ts
  - packages/gateway-core/src/policies/auth/api-key.policy.ts
  - packages/gateway-core/src/policies/auth/mtls.policy.ts
aliases:
  - Authentication and Authorization Fundamentals
---

# Client Identity and API Authorization

> [!summary] At a glance
> Authentication establishes which application credential is calling; authorization decides whether that credential may use the requested proxy, environment, and scopes.

## Definition

An API must answer two different questions for every protected request:

1. **Authentication:** Who is making this request?
2. **Authorization:** Is that identity allowed to perform this operation?

A caller can answer the first question correctly and still fail the second. This
is why a valid key, secret, token, or certificate does not automatically grant
access to every API.

This project models machine clients rather than individual end users:

```text
Organization
└── DeveloperApp
    └── AppCredential
        ├── authentication material
        └── CredentialProductGrant
            └── ApiProduct
                ├── proxies
                ├── environments
                └── scopes
```

## Identity Model

An **organization** is the ownership boundary. It owns applications, API
products, proxies, and certificate authorities.

A **developer app** represents an external partner, internal service, or other
software client. It is the business identity administrators recognize.

An **app credential** is one usable technical identity belonging to the app.
One app can have several credentials so teams can rotate material, separate
environments, or disable one integration without replacing the entire app.

Every app credential has a unique consumer key. Depending on the authentication
method, it may also have:

- a secret whose scrypt hash is stored by the platform;
- one or more registered public keys for signed JWT assertions;
- one or more registered client certificates for direct mTLS.

The selected endpoint policy determines which material proves the credential's
identity. See [[Choosing a Client Authentication Method]].

## Authorization Model

An **API product** is a bundle of proxies plus optional environment restrictions
and scopes. A **credential product grant** connects one app credential to one
product and records its approval state and granted scopes.

The authorization path is:

```mermaid
flowchart LR
    MATERIAL["Presented key, token, or certificate"] --> CREDENTIAL["App credential"]
    CREDENTIAL --> GRANT{"Approved product grant?"}
    GRANT -->|"No"| DENY["403 Forbidden"]
    GRANT -->|"Yes"| PRODUCT["Active API product"]
    PRODUCT --> PROXY{"Includes this proxy?"}
    PROXY -->|"No"| DENY
    PROXY -->|"Yes"| ENV{"Allows this environment?"}
    ENV -->|"No"| DENY
    ENV -->|"Yes"| SCOPE{"Required scopes present?"}
    SCOPE -->|"No"| DENY
    SCOPE -->|"Yes"| ALLOW["Continue"]
```

An API product with no explicit environment list is available in all
environments. When it has an environment allowlist, the current environment
must appear in it.

## `401` and `403`

The distinction is useful when diagnosing a rejected request:

| Result | Meaning | Typical example |
| --- | --- | --- |
| `401 Unauthorized` | The caller did not establish a valid identity | Unknown key, bad secret, invalid token, expired certificate |
| `403 Forbidden` | The identity is valid but lacks permission | No approved product for this proxy, environment, or scope |

The HTTP status name `Unauthorized` is historical; in practice, `401` normally
means authentication is missing or invalid.

## Project Mapping

The endpoint policy first resolves an `AppCredential` from the presented
material. API-key and direct-mTLS policies then read current product grants from
PostgreSQL. OAuth token issuance performs the same database-backed checks before
creating a short-lived access token. Protected endpoints can verify that token
locally from its signature and claims.

Personal Lab routes add another boundary: the credential must belong to the
workspace selected by the request hostname. A credential from one lab cannot be
reused in another lab or a standard environment.

> [!important] Identity is not permission
> Registering a public key or certificate proves how a credential may authenticate. Product grants determine what that credential may access.

## Common Misunderstandings

- A developer app is not itself sent over the network; the gateway derives it
  from the authenticated app credential.
- The consumer key identifies a credential, not necessarily the whole app.
- A certificate signed by a trusted CA is not automatically authorized. Its
  fingerprint must be registered to a valid credential with matching grants.
- A valid JWT is not automatically accepted. Its issuer, audience, expiry,
  environment, proxy, and scopes must also match.
- Scopes refine a grant; they do not replace product, proxy, or environment
  authorization.

## Related Notes

- [[Choosing a Client Authentication Method]]
- [[Authentication and Authorization]]
- [[Data Model]]
- [[How to Configure Application Authentication]]
- [[Personal Gateway Lab]]

