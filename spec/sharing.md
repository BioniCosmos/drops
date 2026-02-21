# Sharing & Permissions Specification

## Overview

Sharing is Drops's first design principle. The permission model supports everything from simple public links to complex capability delegation, including cross-federation sharing.

## Permission Levels

| Permission | Description                                               |
| ---------- | --------------------------------------------------------- |
| `read`     | Read file / directory contents                            |
| `write`    | Upload and modify files                                   |
| `share`    | Re-share with others                                      |
| `admin`    | Full control (including delete and permission management) |

## v0.1: Share Tokens

Simple, sufficient, and fast to implement.

### Generation

```
share_token = base64url(HMAC-SHA256(file_id + ":" + expiry_unix_ts, server_secret))
```

### Storage Model

```rust
struct ShareToken {
    token: String,                   // HMAC token
    file_id: Uuid,
    created_by: Uuid,                // user ID
    permission: Permission,          // default: read
    expires_at: Option<DateTime>,
    max_downloads: Option<u32>,
    download_count: u32,
    created_at: DateTime,
}
```

### Access URL

```
https://server.example.com/share/{token}
```

On access:

1. Server validates the token (HMAC check + expiry + download count)
2. Look up `file_id` in the database
3. Decrypt the CEK, decrypt the file content
4. Return the file (supports HTTP Range requests)

### Revocation

Delete the `share_tokens` record from the database.

## Long-term Goal: UCAN (User Controlled Authorization Networks)

Capability-based decentralized authorization — suited for federation and P2P scenarios.

### Core Concept

```
UCAN Token = {
  issuer: did:web:alice@example.com,    // granting party
  audience: did:web:bob@other.com,      // receiving party
  capabilities: [{
    with: "drops://file/Qm...",     // resource
    can: "drops/read"               // permission
  }],
  expiration: 1700000000,
  proof: [parent_ucan_token],           // delegation chain
  signature: Ed25519Signature
}
```

### Advantages

- Valid across federated servers — the receiving server can verify independently without calling back to the issuer
- Supports permission delegation (Alice can delegate a `read` she received to Charlie)
- Fine-grained expiry (auto-invalidates at a specific time)

## Near-field Sharing (P2P)

### LAN Direct Transfer Flow

1. Sender broadcasts an mDNS service: `_drops._tcp.local`
2. Receiver discovers it and establishes a libp2p connection (TCP/QUIC)
3. Sender generates a one-time token (UCAN or a random token)
4. Encrypted file + CEK (wrapped with the receiver's public key) are transferred over the P2P connection
5. Token is invalidated after transfer completes

### QR Code Sharing

For cross-device scenarios (phone → PC):

```json
{
  "type": "drops-share",
  "version": 1,
  "server": "https://example.com",
  "token": "...",
  "lan_peers": ["192.168.1.5:4001"]
}
```

The client tries LAN direct transfer first; falls back to server relay on failure.

## Revocation Matrix

| Scenario                     | Revocation Method                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Share Token                  | Delete the database record                                                                     |
| UCAN Token                   | Add to server-side revocation list (CRL)                                                       |
| Already-transferred P2P file | Cannot physically delete; rotate CEK so old tokens cannot decrypt the new version              |
| Federated share              | Send a revocation event to the remote server; the remote server is responsible for enforcement |
