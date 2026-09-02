---
title: TLS and mTLS at the Gateway
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-09-02
tags:
  - type/concept
  - area/security
sources:
  - infra/envoy/envoy.yaml
  - scripts/bootstrap-local-pki.mjs
  - packages/pki/src/x509.ts
  - packages/pki/src/trust.ts
  - packages/gateway-core/src/policies/auth/mtls.policy.ts
aliases:
  - TLS and Mutual TLS
  - TLS and mTLS
---

# TLS and mTLS at the Gateway

> [!summary] At a glance
> TLS lets a client verify Envoy and encrypts the connection; mTLS additionally lets Envoy verify a client certificate before the gateway authorizes its registered fingerprint.

## Definition

**TLS** protects data moving between two systems. It provides:

- **confidentiality:** other parties cannot read the traffic;
- **integrity:** changes to the traffic are detected;
- **server authentication:** the client verifies the server it reached.

**Mutual TLS**, usually shortened to **mTLS**, adds client authentication at the
TLS layer. The server still proves its identity to the client, and the client
also proves possession of a trusted client certificate's private key.

## Keys, Certificates, and CAs

A public/private key pair has two complementary parts:

- The **private key** is secret and creates signatures.
- The **public key** can be shared and verifies those signatures.

A certificate is a signed public document containing a public key, identity
information, permitted uses, and validity dates. It does not contain the private
key.

A **Certificate Authority (CA)** has its own private key and CA certificate. It
uses the private key to sign other certificates. Systems that trust the CA
certificate can verify those signatures.

| Material | Secret? | Purpose |
| --- | --- | --- |
| CA private key | Yes | Signs server certificates, client certificates, and revocation lists |
| CA certificate | No | Trust anchor distributed to certificate verifiers |
| Server private key | Yes | Lets Envoy prove it owns the server certificate |
| Server certificate | No | Identifies the gateway hostnames to clients |
| Client private key | Yes | Lets a client prove it owns the client certificate |
| Client certificate | No | Carries the client's CA-signed public identity |

## Certificate Requests and Chains

A **Certificate Signing Request (CSR)** contains a public key and requested
identity information signed with the matching private key. A client sends the
CSR to a CA; the private key never needs to leave the client.

A **certificate chain** connects a leaf certificate to a trusted root CA,
potentially through intermediate CAs:

```text
Trusted root CA
└── Intermediate CA
    └── Client or server certificate
```

A **trust bundle** is the set of CA certificates a verifier accepts. A
**Certificate Revocation List (CRL)** is a CA-signed list of certificates that
must be rejected before their normal expiry.

## Regular TLS Handshake

When a client connects to Envoy on port `8443`, the simplified handshake is:

```mermaid
sequenceDiagram
    participant Client
    participant Envoy
    Client->>Envoy: ClientHello with TLS options and requested hostname
    Envoy-->>Client: ServerHello and server certificate chain
    Client->>Client: Verify CA signature, hostname, dates, and certificate use
    Envoy-->>Client: Signature over this handshake using server private key
    Client->>Client: Verify signature using certificate public key
    Client-->>Envoy: Finished
    Note over Client,Envoy: Encrypted HTTPS connection established
```

The certificate is public and can be copied, so merely sending it proves
nothing. Envoy proves ownership by signing data unique to this handshake with
the corresponding server private key. The client verifies that signature with
the public key inside the certificate.

The handshake also derives temporary symmetric session keys. Those keys encrypt
the HTTP traffic efficiently; certificate private keys are not used to encrypt
every request body.

## mTLS Handshake

mTLS extends the same connection with proof from the client:

```mermaid
sequenceDiagram
    participant Client
    participant Envoy
    participant Gateway as gateway-core
    participant DB as PostgreSQL
    Client->>Envoy: TLS handshake and client certificate
    Envoy->>Envoy: Validate chain, dates, client-auth use, and CRL
    Client-->>Envoy: Signature using client private key
    Envoy->>Envoy: Verify signature with certificate public key
    Envoy->>Gateway: HTTP request plus connection-derived fingerprint
    Gateway->>Gateway: Verify immediate source is trusted Envoy
    Gateway->>DB: Resolve certificate, credential, and product grants
    DB-->>Gateway: Current authorization data
    Gateway->>Gateway: Allow or reject this proxy and environment
```

Envoy's public listener accepts connections without a client certificate because
API-key and OAuth traffic share the same port. An endpoint configured with
`mtls-auth` still requires a registered, valid client certificate and rejects a
request that did not establish that identity.

## Trust Versus Authorization

mTLS has two distinct decisions:

1. **Cryptographic trust in Envoy:** Was the certificate signed by a trusted CA,
   is it current, and does the caller hold its private key?
2. **Application authorization in `gateway-core`:** Is this exact certificate
   registered to a valid credential with permission for this API?

Envoy removes any client-provided `x-gateway-client-cert-sha256` header and
replaces it with the SHA-256 fingerprint of the certificate used on the live
connection. The gateway accepts that header only when the immediate connection
originated from a configured trusted ingress CIDR.

The gateway then uses the fingerprint to find one `AppCertificate`. That record
links to one app credential. Another certificate, even from the same trusted CA,
is not accepted unless its own fingerprint is registered and authorized.

## Local Development

`npm run dev:local` creates or reuses a local development CA. That CA signs:

- the Envoy server certificate covering local gateway hostnames;
- two seeded client certificates used by the mTLS examples.

The public CA certificate, trust bundle, CRL, server certificate, and client
certificates live under `.local-secrets/`. The CA private key is encrypted in
the local keystore, and client private keys stay in their client directories.

This makes the complete handshake testable locally. Production should replace
the file-backed CA keystore and file SDS delivery with managed KMS/HSM and
durable secret distribution.

## Common Misunderstandings

- A certificate is not a secret; its private key is.
- A CA certificate does not issue certificates by itself. Issuance requires the
  CA private key.
- TLS authenticates the server by default; mTLS authenticates both sides.
- Reusing a client certificate is not the same as sending an API key. The client
  proves possession of its private key inside the TLS handshake.
- A TLS-valid certificate can still receive `403` when its app credential lacks
  an appropriate product grant.

## Related Notes

- [[Client Identity and API Authorization]]
- [[Multi-Client PKI]]
- [[mTLS Authentication]]
- [[ADR-006 Envoy and Managed Client PKI]]
- [[How to Operate the PKI]]
- [[Runtime Request Flow]]

