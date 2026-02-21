# Identity Specification

## Overview

Drops uses the W3C DID (Decentralized Identifiers) standard as its identity foundation, supporting multiple DID methods to cover different deployment scenarios.

## DID Methods

### v0.1: `did:web`

The simplest approach — DID Documents are hosted via DNS + HTTPS.

```
did:web:example.com                  ← server identity
did:web:example.com:users:alice      ← user identity
```

Resolution rule: `did:web:example.com:users:alice` → `GET https://example.com/users/alice/did.json`

Example DID Document:

```json
{
  "@context": ["https://www.w3.org/ns/did/v1"],
  "id": "did:web:example.com:users:alice",
  "verificationMethod": [
    {
      "id": "did:web:example.com:users:alice#key-1",
      "type": "Ed25519VerificationKey2020",
      "controller": "did:web:example.com:users:alice",
      "publicKeyMultibase": "z6Mk..."
    }
  ],
  "authentication": ["#key-1"],
  "keyAgreement": ["#key-1"]
}
```

### Long-term goal: `did:drops` (custom)

Inspired by AT Protocol's DID PLC (Placeholder) scheme — server-hosted, migratable DIDs.

```
did:drops:alice.example.com
```

Supports server migration: when a user moves to another server, their DID and keys remain unchanged; only the service endpoint in the DID Document is updated.

### Offline: `did:key`

Self-contained DID with no server dependency. Used for near-field / offline P2P scenarios.

```
did:key:z6Mk...
```

## Handle System

Human-readable format (similar to Email / AT Protocol handles):

```
@alice@example.com
```

Resolution flow:

1. Query `example.com` for the Drops service discovery document (`.well-known/drops.json`)
2. Resolve `alice` to a DID via the server
3. Resolve the DID Document to obtain the public key and service endpoint

## Key Management

Each user holds two key types:

| Key Type       | Algorithm | Purpose                       |
| -------------- | --------- | ----------------------------- |
| Signing key    | Ed25519   | Authentication, event signing |
| Encryption key | X25519    | File key exchange (ECDH)      |

Key storage:

- **Server-custodied mode** (v0.1): Keys are encrypted and stored on the server, protected by a key derived from the user's password
- **Client-side mode** (long-term goal): Private keys exist only on the user's device; the server never sees them

## Server Discovery

`GET https://example.com/.well-known/drops.json`

```json
{
  "version": "1.0",
  "server": {
    "did": "did:web:example.com",
    "api": "https://example.com/api/v1",
    "federation": "https://example.com/federation/v1"
  }
}
```
