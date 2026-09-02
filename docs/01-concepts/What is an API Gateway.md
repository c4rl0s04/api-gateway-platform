---
title: "What is an API Gateway?"
type: concept
doc_status: current
implementation_status: not-applicable
last_verified: 2026-08-11
tags:
  - type/concept
  - area/project
sources: []
aliases: []
---
# What is an API Gateway?

> [!summary] At a glance
> An API gateway centralizes routing and cross-cutting controls between API clients and backend services.

An **API Gateway** is a server that acts as the single entry point for all client requests to your backend services. Instead of clients communicating directly with multiple microservices, they send everything through the gateway, which routes, transforms, secures, and monitors each request before forwarding it to the appropriate backend.

---

## Why Do Organizations Need One?

Without an API Gateway, every client must know the address of every backend service, handle authentication individually, and deal with different response formats. This leads to:

- **Tight coupling** between clients and services
- **Duplicated logic** (auth, rate limiting, logging) across every service
- **No centralized control** over who accesses what, and how often
- **Difficult monitoring** — no single point to observe all traffic

An API Gateway solves all of this by centralizing cross-cutting concerns in one layer.

---

## The Hotel Receptionist Analogy

Think of an API Gateway like the **front desk of a hotel**:

- Guests (clients) don't go directly to rooms (backend services)
- They go through the **receptionist** (API Gateway) first
- The receptionist **verifies identity** (authentication), **checks reservations** (authorization), **gives directions** (routing), and **logs the visit** (monitoring)
- If a guest is being disruptive, the receptionist can **refuse entry** (rate limiting)

The backend services (rooms) never need to worry about who's knocking — the front desk handles all of that.

---

## How It Works

```
┌──────────┐       ┌───────────────┐       ┌──────────────────┐
│  Client  │ ───►  │  API Gateway  │ ───►  │ Backend Service A │
│  (App)   │       │               │ ───►  │ Backend Service B │
│          │       │  - Routing    │ ───►  │ Backend Service C │
│          │  ◄─── │  - Security   │  ◄─── │                  │
│          │       │  - Rate Limit │       │                  │
│          │       │  - Transform  │       │                  │
└──────────┘       └───────────────┘       └──────────────────┘
```

In this project, the implemented flow is:

1. **Client** sends a request (e.g., `GET /api/users`)
2. **API Gateway** resolves the request host, then matches a configured proxy
   via its base path and an explicit endpoint.
3. Gateway applies its implemented **request policies** (for example API key,
   OAuth, mTLS, and rate limiting).
4. Gateway **forwards** the request to the configured backend service.
5. Gateway relays the backend response to the client. Response-side policies
   and transformations are planned, not currently implemented.

---

## Real-World Examples

| Product                   | Provider  | Type                  |
| ------------------------- | --------- | --------------------- |
| **Google Apigee**         | Google    | Full lifecycle API management |
| **AWS API Gateway**       | Amazon    | Managed gateway (REST, HTTP, WebSocket) |
| **Kong**                  | Kong Inc. | Open-source / Enterprise gateway |
| **Azure API Management**  | Microsoft | Full lifecycle API management |

Our project is inspired primarily by **Google Apigee**, adopting its resource hierarchy and policy-based architecture.

---

## See Also

- [[Apigee - Overview]] — Deep dive into the Apigee model we're following
- [[Data Plane vs Control Plane]] — How we split the system
- [[Glossary]] — Definitions of key terms
