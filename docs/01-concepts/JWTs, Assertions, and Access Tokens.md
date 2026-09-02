---
title: JWTs, Assertions, and Access Tokens
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-09-02
tags:
  - type/concept
  - area/security
sources:
  - packages/gateway-core/src/oauth/runtime.ts
  - packages/gateway-core/src/policies/oauth/oauth-token.policy.ts
  - packages/gateway-core/src/policies/oauth/oauth-access-token.policy.ts
  - packages/management-api/src/services/developer-tokens.ts
aliases:
  - JWT Fundamentals
  - JWTs and Access Tokens
---

# JWTs, Assertions, and Access Tokens

> [!summary] At a glance
> JWT describes a signed data format; this project uses that format for client assertions, gateway access tokens, and a short-lived internal developer exchange, each with a different signer and purpose.

## Definition

A JSON Web Token (JWT) is a compact string containing three base64url-encoded
parts separated by dots:

```text
header.payload.signature
```

- The **header** describes how the token was signed, including `alg` and often
  a key identifier `kid`.
- The **payload** contains claims about an identity, permission, audience, and
  lifetime.
- The **signature** lets a verifier detect changes and confirm which key signed
  the header and payload.

JWT content is normally readable by anyone holding the token. A signed JWT is
not encrypted and must not contain secrets.

## RS256 Signatures

This project uses RS256 for client assertions and gateway access tokens:

```text
Private RSA key  → signs JWT
Public RSA key   → verifies JWT signature
```

The signer protects the private key. Verifiers can safely receive the public
key. The `kid` header tells the verifier which registered public key should be
used.

A **JWK** is a JSON representation of one public key. A **JWKS** is a JSON set
of public keys. The gateway exposes its current public verification key through
the environment's JWKS endpoint; it never publishes the private signing key.

## Important Claims

| Claim | Meaning |
| --- | --- |
| `iss` | Issuer: who created the JWT |
| `sub` | Subject: who or what the JWT represents |
| `aud` | Audience: which service is intended to accept it |
| `iat` | Issued at |
| `nbf` | Not valid before |
| `exp` | Expiration time |
| `jti` | Unique token identifier, useful for replay protection |
| `scope` | Space-separated granted permissions |

A correct signature does not make incorrect claims acceptable. The verifier
must also enforce the expected algorithm, key, issuer, audience, times, and
application-specific authorization claims.

## Three Different JWT Roles

| Artifact | Signed by | Verified by | Purpose |
| --- | --- | --- | --- |
| Client assertion | Client private RSA key | Token endpoint using registered public JWK | Authenticate an app credential for JWT Bearer Grant |
| Access token | Gateway private RSA key | Protected gateway endpoint | Authorize access to selected environment, proxies, products, and scopes |
| Internal developer assertion | Management API shared secret | Token endpoint | Authorize one audited administrator token exchange |

These artifacts are not interchangeable even when two happen to use a compact
JWT representation.

### Client Assertion

The client creates a very short-lived assertion with its consumer key as issuer
and subject, the environment's token endpoint as audience, and a unique `jti`.
The token endpoint verifies it with the public JWK registered on that app
credential. Redis records the `jti` temporarily to reject replay.

The assertion proves control of the client private key. It does not authorize a
business API by itself.

### Gateway Access Token

After authenticating the client and checking current grants, the gateway issues
an access token. Its claims bind it to the client, credential, environment,
products, proxy IDs, audience, and scopes.

Protected endpoints verify the signature and claims in memory. They do not look
up the credential or grants in PostgreSQL for every token-authenticated request.
This improves availability and latency, but a revoked credential cannot
invalidate an already issued token before `exp`.

### Developer Exchange Assertion

The Management API can authorize a short-lived developer-token exchange for an
administrator. This internal assertion is separately signed, expires quickly,
and is protected against replay. The resulting access token uses the normal
gateway RS256 access-token format and remains restricted to selected products,
proxies, scopes, organization, and one `qual` environment.

## Verification Flow

```mermaid
flowchart TD
    TOKEN["Received JWT"] --> FORMAT{"Three valid parts?"}
    FORMAT -->|"No"| REJECT["Reject"]
    FORMAT -->|"Yes"| HEADER{"Expected alg and kid?"}
    HEADER -->|"No"| REJECT
    HEADER -->|"Yes"| SIGNATURE{"Signature valid?"}
    SIGNATURE -->|"No"| REJECT
    SIGNATURE -->|"Yes"| STANDARD{"Issuer, audience, and times valid?"}
    STANDARD -->|"No"| REJECT
    STANDARD -->|"Yes"| BOUNDARY{"Environment, proxy, and scopes valid?"}
    BOUNDARY -->|"No"| REJECT
    BOUNDARY -->|"Yes"| ACCEPT["Accept"]
```

## Common Misunderstandings

- JWT is a format, not an authentication protocol by itself.
- Base64url encoding is not encryption.
- Decoding a JWT is not verification.
- A client assertion is not the access token returned by the token endpoint.
- `kid` identifies a candidate key; the signature still has to verify.
- Stateless verification does not mean a token has no authorization rules. The
  rules are carried in signed claims and checked on every request.
- The platform does not accept arbitrary JWTs issued by third parties.

## Related Notes

- [[OAuth 2.0 for Machine-to-Machine Access]]
- [[OAuth Token Issuance]]
- [[OAuth Access Token Verification]]
- [[JWT Validation]]
- [[ADR-005 Signed OAuth Tokens]]

