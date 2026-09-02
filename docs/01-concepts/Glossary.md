---
title: "Glossary"
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-09-02
tags:
  - type/concept
  - area/project
sources:
  - packages/database/prisma/schema.prisma
  - packages/shared/src/policies/config.ts
  - packages/gateway-core/src/auth/authorization.ts
  - infra/envoy/envoy.yaml
aliases: []
---
# Glossary

> [!summary] At a glance
> This glossary defines the project vocabulary used across architecture, package, guide, and reference notes.

Quick reference for key terms used throughout this documentation vault.

---

| Term                        | Definition                                                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API Gateway**             | A server that acts as the single entry point for client requests, routing them to backend services while applying security, rate limiting, and transformations. See [[What is an API Gateway]]. |
| **API Proxy**               | Stable logical identity used by products while routing configuration evolves through revisions. See [[Apigee - Overview]].                         |
| **ApiProxyRevision**        | Immutable OpenAPI and Gateway YAML bundle containing one proxy version's base path, operations, and policies.                                       |
| **BasePath**                | Revision URL prefix (e.g., `/api/users`) used to select the longest matching active proxy deployment.                                                |
| **ProxyOperation**          | Method and public path derived from OpenAPI, with a backend `targetPath` and ordered policies.                                                       |
| **ProxyDeployment**         | Historical activation of one exact proxy revision in one environment, with its upstream server and status.                                          |
| **UpstreamBaseUrl**         | Backend origin configured per deployment and combined with each operation `targetPath`.                                                             |
| **Policy**                  | A reusable, configurable unit of gateway logic such as authentication or rate limiting. The project currently executes ordered endpoint request policies. See [[Policies in Apigee]]. |
| **Flow**                    | In Apigee, a request or response stage where policies execute. This project's current runtime has one ordered endpoint request-policy chain rather than the full Apigee flow model. |
| **PreFlow**                 | The first flow stage — policies here always execute on every request. Typically used for authentication and input validation.                        |
| **PostFlow**                | The last flow stage — policies here always execute after conditional flows. Typically used for logging and response transformation.                  |
| **Organization**            | Top-level ownership boundary for proxies, products, apps, authorities, memberships, and audit events.                                                |
| **Environment**             | Closed deployment target defined by stage and country/region, with one unique HTTPS public origin used for runtime selection.                          |
| **Data Plane**              | The components handling real-time API traffic. Routing configuration stays in memory; API-key and mTLS authorization still query PostgreSQL, while gateway-issued access-token verification is stateless. See [[Data Plane vs Control Plane]]. |
| **Control Plane**           | The component that handles administrative operations (`management-api` + `admin-panel`). Persists config to PostgreSQL. See [[Data Plane vs Control Plane]]. |
| **Longest Prefix Match**    | The routing algorithm that selects the active revision with the longest matching base path. E.g., `/api/users` beats `/api` for `/api/users/123`.    |
| **ORM**                     | Object-Relational Mapping — a technique for querying and manipulating a database using an object-oriented language. We use Prisma as our ORM.       |
| **Prisma**                  | A next-generation Node.js/TypeScript ORM that provides type-safe database access, migrations, and schema management. Used in our Control Plane.     |
| **Reverse Proxy**           | A server that forwards client requests to backend servers and returns the response. The API Gateway functions as a reverse proxy.                    |
| **Hot Reload**              | The ability to update the Data Plane's in-memory configuration without restarting the process. See [[Hot Reload Sync]].                             |
| **Authentication**          | Establishing which client credential is making a request. See [[Client Identity and API Authorization]]. |
| **Authorization**           | Deciding whether an authenticated credential may use a proxy, environment, product, and scopes. See [[Client Identity and API Authorization]]. |
| **DeveloperApp**            | A registered software client, partner, or internal team owned by one organization. |
| **AppCredential**           | One technical identity belonging to a developer app. It owns a consumer key, secret hash, product grants, and optional public keys or certificates. |
| **Consumer Key**            | Globally unique identifier for an app credential; used directly by API-key authentication and as the client identifier in OAuth grants. |
| **Consumer Secret**         | Secret paired with a consumer key for Client Credentials. The plaintext is returned once; only a salted scrypt hash is stored. |
| **API Product**             | A consumable bundle of proxies, optional environment restrictions, and scopes. |
| **Credential Product Grant** | Approval connecting one app credential to one API product with an allowed scope set. |
| **Scope**                   | A named permission carried by a product grant or access token, such as `accounts:read`. Scopes refine rather than replace proxy and environment authorization. |
| **OAuth 2.0**               | Token-based authorization framework. This project supports machine-to-machine Client Credentials and JWT Bearer Grant. See [[OAuth 2.0 for Machine-to-Machine Access]]. |
| **Grant**                   | The process by which a client authenticates at the token endpoint and obtains an access token. |
| **Client Credentials**      | OAuth grant where a client exchanges its consumer key and secret for a short-lived access token. |
| **JWT Bearer Grant**        | OAuth grant where a client authenticates with a short-lived JWT assertion signed by its private key. |
| **Access Token**            | Short-lived gateway-issued Bearer credential authorizing selected environment, proxies, products, and scopes. |
| **JWT**                     | JSON Web Token: a signed `header.payload.signature` data format. JWT content is encoded, not encrypted. See [[JWTs, Assertions, and Access Tokens]]. |
| **JWT Assertion**           | Short-lived signed JWT used to prove an identity or authorize an exchange; it is not necessarily an API access token. |
| **JWK**                     | JSON Web Key: JSON representation of a cryptographic key. This platform registers client public JWKs for JWT Bearer verification. |
| **JWKS**                    | JSON Web Key Set: a collection of public JWKs published so verifiers can validate signatures. |
| **Issuer (`iss`)**          | Identity that created and signed a JWT. Gateway access-token issuers are environment-specific public origins. |
| **Audience (`aud`)**        | Service or API for which a JWT is intended. A token for another audience must be rejected. |
| **Public Key**              | Shareable half of an asymmetric key pair, used here to verify signatures. |
| **Private Key**             | Secret half of an asymmetric key pair, used to create signatures and prove key possession. |
| **Certificate**             | CA-signed public document binding a public key to identity, permitted uses, and validity dates. It contains no private key. |
| **Certificate Authority (CA)** | Trusted issuer that signs certificates and revocation lists with its protected CA private key. |
| **CSR**                     | Certificate Signing Request containing a public key and requested identity, signed with the matching client private key. |
| **Certificate Chain**       | Ordered certificates connecting a client or server leaf certificate through optional intermediate CAs to a trusted root. |
| **Trust Bundle**            | Collection of CA certificates accepted by a verifier such as Envoy. |
| **CRL**                     | Certificate Revocation List: CA-signed list of certificates that must be rejected before their normal expiry. |
| **TLS**                     | Transport Layer Security: encrypted, integrity-protected connection in which the client verifies the server certificate. See [[TLS and mTLS at the Gateway]]. |
| **mTLS**                    | Mutual TLS: TLS where the server also verifies a client certificate and proof of its private key. |
| **Certificate Fingerprint** | SHA-256 digest identifying one exact certificate. Envoy derives it from the live TLS connection for gateway authorization. |
| **Envoy**                   | The only public HTTPS ingress. It terminates TLS, validates optional client certificates, sanitizes identity headers, and forwards requests to `gateway-core`. |

---

## See Also

- [[What is an API Gateway]] — Conceptual introduction
- [[Apigee - Overview]] — Apigee's resource hierarchy and concepts
- [[Data Plane vs Control Plane]] — Architecture separation pattern
- [[Choosing a Client Authentication Method]] — Security learning path and method comparison
