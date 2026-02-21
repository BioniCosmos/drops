# Federation Specification

## Overview

Drops's federation architecture allows users on different servers to share files with each other — similar to how email works across providers, or how Matrix homeservers federate.

**Important**: Federation is implemented as `NoopFederation` during v0.1 (the interface exists but does nothing). The real implementation is planned for v0.3.

## Federation Model

```
┌─────────────────┐      Federation Events        ┌─────────────────┐
│  alice@server-a │ ────────────────────────────▶ │  server-b       │
│                 │                               │                 │
│  alice shares   │                               │  bob@server-b   │
│  a file with bob│                               │  receives notif │
└─────────────────┘                               └─────────────────┘
         │                                                  │
         │ Content transfer (direct download or P2P)        │
         └──────────────────────────────────────────────────┘
```

**Key design**: The federation layer only synchronizes **metadata and permission events** — it does not transfer actual file content. Content is fetched on demand from the origin server via CID, or transferred via P2P.

## FederationBackend Trait

```rust
#[async_trait]
pub trait FederationBackend: Send + Sync {
    /// Send a federation event to a target server.
    async fn send_event(
        &self,
        target: &ServerDid,
        event: &FederationEvent,
    ) -> Result<()>;

    /// Handle an inbound event from another server.
    async fn handle_incoming(
        &self,
        event: FederationEvent,
    ) -> Result<()>;

    /// Discover / verify a remote server.
    async fn resolve_server(&self, did: &ServerDid) -> Result<ServerInfo>;
}

/// Placeholder implementation for v0.1
pub struct NoopFederation;

#[async_trait]
impl FederationBackend for NoopFederation {
    async fn send_event(&self, _: &ServerDid, _: &FederationEvent) -> Result<()> {
        Ok(())  // silently discard
    }
    async fn handle_incoming(&self, _: FederationEvent) -> Result<()> {
        Ok(())
    }
    async fn resolve_server(&self, _: &ServerDid) -> Result<ServerInfo> {
        Err(FederationError::NotSupported)
    }
}
```

## Federation Event Format

All federation events are JSON, signed by the sending server with Ed25519.

### Base Structure

```json
{
  "id": "uuid-v7",
  "version": 1,
  "type": "drops.share.grant",
  "sender": "did:web:server-a.example.com",
  "recipient_server": "did:web:server-b.example.com",
  "timestamp": "2024-01-01T00:00:00Z",
  "payload": { ... },
  "signature": "base64url(Ed25519Sig)"
}
```

### Event Types

| Event Type           | Description                                            |
| -------------------- | ------------------------------------------------------ |
| `drops.share.grant`  | Grant a share permission                               |
| `drops.share.revoke` | Revoke a share permission                              |
| `drops.user.follow`  | Follow a user (subscribe to their share notifications) |
| `drops.server.ping`  | Server health check                                    |

### `drops.share.grant` Payload

```json
{
  "grantor": "did:web:server-a.example.com:users:alice",
  "grantee": "did:web:server-b.example.com:users:bob",
  "resource": {
    "type": "file",
    "cid": "drops:zQm...",
    "name": "document.pdf",
    "size": 1048576,
    "mime_type": "application/pdf",
    "fetch_url": "https://server-a.example.com/api/v1/content/drops:zQm..."
  },
  "permission": "read",
  "expires_at": null,
  "ucan_token": "eyJ..."
}
```

## Server-to-Server HTTP Endpoints

```
POST /federation/v1/events        ← receive events from other servers
GET  /federation/v1/server-info   ← return server DID and capabilities
```

### Authentication

Server-to-server requests use HTTP Signatures (similar to ActivityPub), signed with the server's Ed25519 key.

## Server Discovery

1. Extract the domain from a handle: `@alice@example.com` → `example.com`
2. `GET https://example.com/.well-known/drops.json`
3. Verify the `server.did` in the response against its DID Document

## Protocol Version Negotiation

`/federation/v1/server-info` returns:

```json
{
  "did": "did:web:example.com",
  "federation_versions": ["1.0"],
  "capabilities": ["share", "user-discovery"]
}
```

## Long-term: Relay Nodes (Optional)

Similar to Bluesky's Relay — small servers can connect to a relay to accelerate federation sync, avoiding the need to maintain a direct connection with every peer server.
