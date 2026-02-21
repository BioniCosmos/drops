# Roadmap

## v0.1.0 — Single-Server MVP

**Goal**: A working single-server installation covering all features from [Drops](https://github.com/BioniCosmos/drops) and [Kaleidos](https://github.com/BioniCosmos/kaleidos), plus Drops's encryption and sharing foundations.

**From Drops:**

- [ ] Code paste as a file type (text content stored encrypted, syntax language in mime_type)
- [ ] Slug-based URLs (`/f/{slug}`, `/raw/{slug}`)
- [ ] Public / private visibility toggle per file
- [ ] Anonymous upload with claim workflow (`anonymous_key`)
- [ ] View tracking: total views + unique views (24h dedup via `file_views` table)
- [ ] Export file + attachments as zip
- [ ] Browse public files (paginated)

**From Kaleidos:**

- [ ] Image dimensions stored on upload (`width`, `height`)
- [ ] Album = directory (already in model)
- [ ] Admin role on users (`is_admin`)
- [ ] Admin settings panel: signup on/off, preprocessing flags (via `server_config`)
- [ ] ETag-based HTTP caching for file downloads (304 Not Modified)

**Core Drops:**

- [ ] Initialize Rust single crate (axum + sqlx + PostgreSQL)
- [ ] Database migrations (all 6 tables + indexes)
- [ ] User registration and login (Argon2id, JWT session)
- [ ] `storage` module: `StorageBackend` trait + local filesystem implementation
- [ ] `crypto` module: file encryption (ChaCha20-Poly1305) + CEK wrapping (age)
- [ ] `federation` module: `FederationBackend` trait + `NoopFederation` placeholder
- [ ] REST API: upload / download / list directory / create directory / delete
- [ ] Share links: generate Share Token, share page accessible without login
- [ ] SvelteKit web client: file browser, upload, download, share, image gallery
- [ ] Docker image (server + PostgreSQL, one-command deploy)

---

## v0.1.x — Processor Framework + Image Processing (patch after MVP)

**Goal**: Generic `FileProcessor` pipeline with the first real implementation: `ImageProcessor`.

- [ ] `FileProcessor` trait + `ProcessorRegistry` (`src/storage/processor.rs`)
- [ ] `PassthroughProcessor` (no-op fallback)
- [ ] `TextProcessor`: detect language for syntax highlighting
- [ ] `ImageProcessor`:
  - Eager on upload: extract `width`/`height`, generate thumbnail (512 px, content-addressed)
  - Lazy + disk cache: format conversion (`?format=webp`), resize/crop (`?w=400&h=300&fit=cover`)
  - EXIF preservation (ICC color profile, orientation)
  - Thundering-herd protection per (CID, variant)
- [ ] Variant cache at `cache/{cid}/{variant_hash}` with manual purge endpoint (admin)

**Frontend (same patch):**

- [ ] `FileRenderer` registry in `apps/web/src/lib/renderers/` (MIME → Svelte component)
- [ ] `ImageViewer`, `VideoPlayer`, `AudioPlayer`, `CodeEditor`, `TextEditor`, `MarkdownEditor`, `FileDownload` components

---

## v0.2.0 — LAN P2P

**Goal**: Two devices on the same local network can transfer files directly without going through a server.

- [ ] `p2p` module: libp2p mDNS peer discovery + TCP transport
- [ ] Server exposes P2P peer info (`/api/v1/p2p/peers`)
- [ ] Encrypted LAN direct file transfer (bypasses the server)
- [ ] Web client: display discovered LAN peers
- [ ] QR code sharing (share link + LAN direct address)
- [ ] `did:web` identity system (generate DID Documents, serve `.well-known` routes)

---

## v0.3.0 — Federation MVP

**Goal**: Users on two different Drops servers can share files with each other.

- [ ] Server discovery (`GET /.well-known/drops.json`)
- [ ] Federation event send/receive (HTTP Signature authentication)
- [ ] Real `FederationBackend` implementation (replaces `NoopFederation`)
- [ ] Cross-server user lookup (`@alice@other.com`)
- [ ] Cross-server share notifications and acceptance
- [ ] Finalize federation protocol choice (AT Protocol extension vs. custom)

---

## v1.0.0 — Production Ready

**Goal**: Secure enough to deploy publicly, stable API, ready for third-party clients.

- [ ] Client-side key management (private keys never leave the device, server is zero-knowledge)
- [ ] UCAN capability tokens (replaces HMAC Share Tokens)
- [ ] S3 / Cloudflare R2 storage backend
- [ ] Versioned API (`/api/v1/` with backward compatibility guarantees)
- [ ] Access audit log
- [ ] Rate limiting and quota management

---

## Backlog (post v1.0)

No fixed version — implemented as needed:

**P2P Extensions**

- [ ] WebRTC transport (browser-to-browser direct connection)
- [ ] Bluetooth near-field sharing (iOS / Android via Tauri plugin)
- [ ] NFC tap-to-share

**Clients**

- [ ] Tauri desktop client (Windows / macOS / Linux)
- [ ] iOS native client
- [ ] Android native client

**Storage**

- [ ] IPFS storage backend (`IpfsStorage` implementation, CID-compatible)
- [ ] Backblaze B2 storage backend

**Federation**

- [ ] Relay nodes (accelerate federation sync for small servers)
- [ ] Federated activity feed (subscribe to others' shared content)

**Platform**

- [ ] Plugin system API
- [ ] Customizable public share page themes
- [ ] Team / organization multi-user management

---

## Technical Debt

> Simplifications made in v0.1 for speed — to be addressed later.

| Item                | v0.1 Approach                         | Production Approach (v1.0)                 |
| ------------------- | ------------------------------------- | ------------------------------------------ |
| Key management      | Server holds user master key          | Client-side keys, server is zero-knowledge |
| Share authorization | HMAC Share Token                      | UCAN capability tokens                     |
| Federation protocol | NoopFederation                        | Real implementation (determined in v0.3)   |
| Identity system     | Username + password + basic `did:web` | Full DID key pair management               |
