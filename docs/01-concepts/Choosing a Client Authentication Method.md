---
title: Choosing a Client Authentication Method
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-09-02
tags:
  - type/concept
  - area/security
sources:
  - packages/gateway-core/src/policies/auth/api-key.policy.ts
  - packages/gateway-core/src/policies/auth/mtls.policy.ts
  - packages/gateway-core/src/policies/oauth/oauth-token.policy.ts
  - packages/gateway-core/src/policies/oauth/oauth-access-token.policy.ts
  - packages/shared/src/policies/config.ts
aliases:
  - Client Authentication Methods
  - API Authentication Methods
---

# Choosing a Client Authentication Method

> [!summary] At a glance
> The platform supports API keys, OAuth Client Credentials, OAuth JWT Bearer Grant, and direct mTLS; they share the same product-grant authorization model but differ in client material, rotation, runtime checks, and operational cost.

## Start With the Shared Model

All four methods ultimately identify an `AppCredential`. Authorization then
checks that credential's approved products, proxies, environments, and scopes.
Changing authentication method does not bypass or replace that grant model.

Each business endpoint uses exactly one authentication policy. Choose the
method based on the client environment, threat model, key-management ability,
and desired operational complexity.

## Comparison

| Method | Long-lived client material | Protected API presents | Token exchange | Protected-request database lookup |
| --- | --- | --- | --- | --- |
| API key | Consumer key | Consumer key header | No | Yes |
| Client Credentials | Consumer key + secret | Short-lived Bearer token | Yes | No |
| JWT Bearer Grant | Private key; public JWK registered in platform | Short-lived Bearer token | Yes | No |
| Direct mTLS | Private key + client certificate | Certificate during TLS | No | Yes |

## API Key

The client sends its consumer key in the endpoint's configured header. The
gateway loads the credential and current product grants from PostgreSQL.

**Good fit:** simple internal examples, low-complexity clients, and situations
where database-backed immediate grant revocation matters more than stronger
proof of key possession.

**Trade-offs:** the key is a bearer credential. Anyone who copies it can use it,
and it is sent with every request. Use HTTPS, rotate it, and do not place it in
URLs or logs.

## OAuth Client Credentials

The client sends its consumer key and secret to `/oauth/token` using HTTP Basic.
After database-backed authentication and authorization, it receives a
short-lived access token. Business API calls send only the token.

**Good fit:** server-to-server clients that can protect a secret but do not have
a public-key infrastructure.

**Trade-offs:** the shared secret exists on both client and platform sides,
although the platform stores only its hash. Revoking the credential stops new
tokens, while existing tokens remain valid until expiry.

## OAuth JWT Bearer Grant

The client signs a short-lived assertion with its private key. The platform
stores only the public JWK, verifies the assertion at the token endpoint, and
returns the same type of access token used by Client Credentials.

**Good fit:** mature machine clients that can protect and rotate asymmetric keys
and want to avoid sharing a reusable secret with the platform.

**Trade-offs:** clients must construct correct claims, manage `kid` rotation,
keep clocks reasonably synchronized, and prevent private-key loss. The token
exchange also depends on Redis replay protection.

## Direct mTLS

The client presents a CA-signed certificate and proves possession of its private
key during the TLS handshake. Envoy verifies the certificate, and the gateway
maps its connection-derived fingerprint to a registered app credential and
current product grants.

**Good fit:** high-trust partner integrations, regulated environments, managed
workloads, and clients that already operate certificate lifecycle tooling.

**Trade-offs:** CA trust, certificate issuance, expiry, CRLs, rotation, private
keys, Envoy trust bundles, and SDS updates all require careful operations. See
[[TLS and mTLS at the Gateway]].

## Decision Guide

```mermaid
flowchart TD
    START["Choose client authentication"] --> CERT{"Can the client operate certificate lifecycle?"}
    CERT -->|"Yes, and transport identity is required"| MTLS["Direct mTLS"]
    CERT -->|"No or unnecessary"| TOKEN{"Use short-lived access tokens?"}
    TOKEN -->|"No"| APIKEY["API key"]
    TOKEN -->|"Yes"| ASYM{"Can the client protect an asymmetric private key?"}
    ASYM -->|"Yes"| JWT["JWT Bearer Grant"]
    ASYM -->|"No, but it can protect a secret"| SECRET["Client Credentials"]
```

This is guidance, not an automatic security ranking. A well-operated simpler
method can be safer than a complex method deployed incorrectly.

## Local Examples

The local seed demonstrates the methods on different operations. Exact values
and the complete example catalog live in [[Seed Example Catalog]].

API key:

```bash
curl -H 'x-api-key: dev-bank-key-abc123' \
  --cacert .local-secrets/pki/authorities/local-development/ca.crt \
  https://qual-es.gateway.localhost:8443/es/banking/v1/accounts
```

Direct mTLS:

```bash
curl --cacert .local-secrets/pki/authorities/local-development/ca.crt \
  --cert .local-secrets/clients/cred-bank-001/client.crt \
  --key .local-secrets/clients/cred-bank-001/client.key \
  https://qual-es.gateway.localhost:8443/es/banking/v1/health
```

For OAuth, first obtain a token using the exact request in
[[OAuth Token Issuance]], then call the protected operation using the Bearer
example in [[OAuth Access Token Verification]].

## Common Misunderstandings

- Client Credentials and API key authentication are not the same. Client
  Credentials exchanges a key and secret for a short-lived token.
- JWT Bearer authenticates the client at the token endpoint; the assertion is
  not used directly on business endpoints.
- Direct mTLS does not require a consumer-key header. The certificate
  fingerprint resolves the credential.
- One valid certificate should identify one credential. Separate applications
  should normally use separate private keys and certificates.
- Strong authentication does not replace rate limiting, authorization, input
  validation, logging, or secret-management controls.

## Related Notes

- [[Client Identity and API Authorization]]
- [[OAuth 2.0 for Machine-to-Machine Access]]
- [[JWTs, Assertions, and Access Tokens]]
- [[TLS and mTLS at the Gateway]]
- [[Authentication and Authorization]]
- [[How to Configure Application Authentication]]

