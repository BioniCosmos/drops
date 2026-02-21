# Drops

**A sharing-first decentralized cloud storage platform.**

Drops lets you own your files and share them freely — across servers, across networks, and offline. It combines a self-hosted server model with federated sharing and peer-to-peer transfers.

## Key Features

- **Share-first design** — sharing is a first-class primitive, not an afterthought
- **Self-hosted** — run your own server, own your data
- **Federation** — share files with users on other Drops servers (like email across providers)
- **LAN P2P transfer** — send files directly to nearby devices without touching a server
- **End-to-end encryption** — files are encrypted client-side before storage

## Architecture

Drops supports three communication models:

| Model           | Description                                    |
| --------------- | ---------------------------------------------- |
| Client ↔ Server | Traditional REST API for file management       |
| Server ↔ Server | Federation protocol for cross-server sharing   |
| Client ↔ Client | P2P transfers over LAN, Bluetooth, NFC, WebRTC |

## Tech Stack

| Layer             | Technology                            |
| ----------------- | ------------------------------------- |
| Server            | Rust (axum, sqlx, tokio, rust-libp2p) |
| Database          | PostgreSQL                            |
| Web Client        | SvelteKit + TypeScript + Tailwind CSS |
| Desktop (planned) | Tauri 2                               |

## Repository Structure

```
drops/
├── src/                    # Rust server (single crate)
│   ├── api/                # HTTP route handlers (axum)
│   ├── storage/            # StorageBackend trait + local implementation
│   ├── crypto/             # File encryption (ChaCha20-Poly1305 + age)
│   ├── identity/           # DID resolution and identity management
│   ├── p2p/                # libp2p transport layer (v0.2+)
│   └── federation/         # FederationBackend trait + NoopFederation
├── migrations/             # SQLx database migrations
├── apps/
│   ├── web/                # SvelteKit web client
│   └── desktop/            # Tauri desktop client (planned)
├── sdk/
│   └── typescript/         # TypeScript client SDK
└── spec/                   # Protocol specifications
```

## Getting Started

### Prerequisites

- Rust (stable, via [rustup](https://rustup.rs))
- PostgreSQL 15+
- Node.js 20+ and [pnpm](https://pnpm.io)

### Run the server

```bash
# Set up the database
createdb drops
export DATABASE_URL=postgres://localhost/drops
sqlx migrate run

# Build and run
cargo run
```

### Run the web client

```bash
pnpm install
pnpm --filter web dev
```

## Development

```bash
# Server
cargo build                    # Build
cargo test                     # Run all tests
cargo test storage::           # Run tests for a specific module
cargo clippy --all-targets     # Lint
sqlx migrate run               # Apply database migrations
sqlx migrate add <name>        # Create a new migration

# Web client
pnpm --filter web dev          # Dev server
pnpm --filter web build        # Production build
pnpm --filter web check        # Type check (Svelte)
pnpm --filter typescript test  # SDK tests
```

## Protocol Specifications

All protocol design lives in [`spec/`](spec/). The spec is the source of truth — implementation changes should start with a spec update.

| Document                                 | Description                                                  |
| ---------------------------------------- | ------------------------------------------------------------ |
| [spec/identity.md](spec/identity.md)     | Identity system (DID scheme)                                 |
| [spec/storage.md](spec/storage.md)       | Storage protocol (content addressing, encryption, DB schema) |
| [spec/sharing.md](spec/sharing.md)       | Sharing and permission model                                 |
| [spec/federation.md](spec/federation.md) | Federation protocol (event format, server discovery)         |

## Roadmap

See [ROADMAP.md](ROADMAP.md) for the full version-by-version plan.

| Version | Goal                                                 |
| ------- | ---------------------------------------------------- |
| v0.1    | Single-server MVP: upload, download, share links     |
| v0.2    | LAN P2P direct transfer                              |
| v0.3    | Federation MVP (cross-server sharing)                |
| v1.0    | Production-ready: client-side keys, UCAN, S3 backend |

## License

MIT
