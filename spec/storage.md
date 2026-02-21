# Storage Specification

## Overview

Drops uses content-addressed storage (CAS) — all files are addressed by the hash of their content. The CID format is compatible with IPFS but does not depend on the IPFS network.

## Content Identifiers (CID)

### Format

```
drops-cid = "drops:" + base58btc(hash-function-code + hash-length + hash-digest)
```

Example:

```
drops:zQmWDTQh5...   ← Blake3 hash of the content
```

### Hash Algorithm

- **Current version**: Blake3 (fast, secure, supports streaming)
- The CID encodes the hash function identifier, so the algorithm can be upgraded in the future without breaking compatibility

## File Encryption

### Upload Flow

```
plaintext_file
    │
    ▼
generate CEK (32 random bytes)   ← Content Encryption Key
    │
    ▼
ChaCha20-Poly1305(plaintext, CEK) → ciphertext
    │
    ▼
Blake3(ciphertext) → CID          ← CID is computed over the ciphertext

CEK → age-encrypt(user_master_key, CEK) → encrypted_CEK
                                          stored in the metadata database
```

### Cryptographic Libraries

- File encryption: `chacha20poly1305` crate (ChaCha20-Poly1305 AEAD)
- CEK wrapping: `age` crate (simple, modern encryption format)
- Large files: chunked encryption, 1 MB per chunk; chunks are linked via AEAD tags to prevent reordering

### v0.1 Simplification

In v0.1 the server holds the user's master key (derived from their password via Argon2). The server can decrypt files. In production (v1.0) this switches to client-side keys — the server stores only ciphertext.

## Metadata Model

### File

```rust
struct File {
    id: Uuid,
    owner_id: Uuid,
    dir_id: Option<Uuid>,
    name: String,
    size: u64,
    mime_type: String,
    cid: String,             // content CID ("drops:z...")
    encrypted_cek: Vec<u8>, // age-encrypted CEK
    created_at: DateTime,
    updated_at: DateTime,
}
```

### Directory

```rust
struct Directory {
    id: Uuid,
    owner_id: Uuid,
    name: String,
    parent_id: Option<Uuid>, // None = root
    created_at: DateTime,
}
```

## StorageBackend Trait

All storage implementations must satisfy this interface:

```rust
#[async_trait]
pub trait StorageBackend: Send + Sync {
    /// Store content and return its CID.
    async fn put(&self, data: &[u8]) -> Result<String>;

    /// Retrieve content by CID.
    async fn get(&self, cid: &str) -> Result<Vec<u8>>;

    /// Check whether content exists.
    async fn exists(&self, cid: &str) -> Result<bool>;

    /// Delete content (only when reference count reaches zero).
    async fn delete(&self, cid: &str) -> Result<()>;
}
```

### Implementation Plan

| Implementation | Version | Description                                              |
| -------------- | ------- | -------------------------------------------------------- |
| `LocalStorage` | v0.1    | Local filesystem, sharded by first two characters of CID |
| `S3Storage`    | v1.0    | AWS S3 / Cloudflare R2 / Backblaze B2                    |
| `IpfsStorage`  | Backlog | IPFS node storage, CID-compatible                        |

## Database Schema (PostgreSQL)

```sql
-- Users
CREATE TABLE users (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username           TEXT NOT NULL UNIQUE,
    did                TEXT NOT NULL UNIQUE,      -- did:web:server:users:{username}
    password_hash      TEXT NOT NULL,             -- Argon2id
    signing_pubkey     BYTEA NOT NULL,            -- Ed25519 public key
    encryption_pubkey  BYTEA NOT NULL,            -- X25519 public key
    encrypted_privkeys BYTEA,                     -- private key bundle encrypted with password-derived key (v0.1)
    is_admin           BOOLEAN NOT NULL DEFAULT false,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Directories / Albums (tree structure; parent_id = NULL means root)
CREATE TABLE directories (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    parent_id  UUID REFERENCES directories(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (owner_id, parent_id, name)
);

-- Files (covers regular files, code pastes, and images)
CREATE TABLE files (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id      UUID REFERENCES users(id) ON DELETE CASCADE,  -- NULL = anonymous
    dir_id        UUID REFERENCES directories(id) ON DELETE SET NULL,
    slug          TEXT NOT NULL UNIQUE,           -- URL-friendly identifier
    name          TEXT NOT NULL,
    size          BIGINT NOT NULL,
    mime_type     TEXT NOT NULL,
    cid           TEXT NOT NULL,                  -- "drops:z..." Blake3 content address
    encrypted_cek BYTEA NOT NULL,                 -- age-encrypted CEK
    is_public     BOOLEAN NOT NULL DEFAULT false,
    anonymous_key TEXT,                           -- set on anonymous uploads; used to claim ownership
    views         INT NOT NULL DEFAULT 0,
    unique_views  INT NOT NULL DEFAULT 0,
    -- Image-specific (NULL for non-images)
    width         INT,
    height        INT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unique view tracking (24-hour deduplication window enforced in application logic)
CREATE TABLE file_views (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id   UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    user_id   UUID REFERENCES users(id) ON DELETE SET NULL,  -- NULL = anonymous viewer
    ip_hash   BYTEA NOT NULL,
    ua_hash   BYTEA NOT NULL,
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (file_id, ip_hash, ua_hash)
);

-- Share tokens
CREATE TABLE share_tokens (
    token          TEXT PRIMARY KEY,
    file_id        UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    created_by     UUID REFERENCES users(id) ON DELETE CASCADE,  -- NULL = anonymous
    permission     TEXT NOT NULL DEFAULT 'read',  -- read / write
    expires_at     TIMESTAMPTZ,                   -- NULL = never expires
    max_downloads  INT,                           -- NULL = unlimited
    download_count INT NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Server-wide configuration (key-value pairs)
-- Core keys:       signing_privkey, signing_pubkey, server_did, server_secret
-- Feature flags:   signup_enabled, thumbnail_preprocessing, format_preprocessing
CREATE TABLE server_config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
```

**Indexes:**

```sql
CREATE INDEX ON files (owner_id);
CREATE INDEX ON files (cid);
CREATE INDEX ON files (slug);
CREATE INDEX ON files (is_public, created_at DESC);
CREATE INDEX ON directories (owner_id, parent_id);
CREATE INDEX ON share_tokens (file_id);
CREATE INDEX ON file_views (file_id, viewed_at DESC);
```

## File Processing Pipeline

Every upload and download passes through a `ProcessorRegistry` that dispatches to the appropriate `FileProcessor` based on MIME type.

### FileProcessor Trait (`src/storage/processor.rs`)

```rust
pub struct UploadContext<'a> {
    pub data: &'a [u8],
    pub mime_type: &'a str,
    pub file_name: &'a str,
}

pub struct ProcessedUpload {
    pub data: Vec<u8>,             // transformed bytes (or original if unchanged)
    pub mime_type: String,         // may differ from input (e.g. normalised)
    pub metadata: ProcessorMeta,
}

pub struct ProcessorMeta {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_secs: Option<f32>,          // audio / video (future)
    pub extra: HashMap<String, String>,      // arbitrary k/v (language, EXIF tags, …)
}

pub struct VariantRequest {
    pub format: Option<String>,   // "webp", "avif", "jpeg", …
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fit: Option<String>,      // "cover", "contain", "fill"
}

#[async_trait]
pub trait FileProcessor: Send + Sync {
    fn name(&self) -> &str;

    /// Return true if this processor handles the given MIME type.
    fn accepts(&self, mime_type: &str) -> bool;

    /// Called before encryption + storage. May transform bytes and extract metadata.
    async fn pre_upload(&self, ctx: UploadContext<'_>) -> Result<ProcessedUpload>;

    /// Called after decryption, before sending to client.
    /// Returns transformed bytes; `variant` comes from query params.
    async fn post_download(&self, data: Vec<u8>, variant: &VariantRequest) -> Result<Vec<u8>>;
}
```

### ProcessorRegistry

```rust
pub struct ProcessorRegistry {
    processors: Vec<Box<dyn FileProcessor>>,
}

impl ProcessorRegistry {
    /// Returns the first processor that accepts the MIME type,
    /// or the PassthroughProcessor if none match.
    pub fn find(&self, mime_type: &str) -> &dyn FileProcessor { … }
}
```

### Built-in Processors

| Processor              | Matches        | `pre_upload`                                               | `post_download`                               |
| ---------------------- | -------------- | ---------------------------------------------------------- | --------------------------------------------- |
| `ImageProcessor`       | `image/*`      | Extract dimensions, strip EXIF, generate thumbnail (Eager) | Format conversion, resize/crop (Lazy + cache) |
| `VideoProcessor`       | `video/*`      | Extract duration + dimensions                              | Transcoding (Backlog)                         |
| `AudioProcessor`       | `audio/*`      | Extract duration                                           | —                                             |
| `TextProcessor`        | `text/*`       | Detect language for syntax highlighting                    | —                                             |
| `PassthroughProcessor` | `*` (fallback) | no-op                                                      | no-op                                         |

### Eager vs. Lazy Strategy

| Operation                              | Timing                | Rationale                                                      |
| -------------------------------------- | --------------------- | -------------------------------------------------------------- |
| Extract dimensions (`width`, `height`) | **Eager**             | Negligible cost; stored in DB; always needed for layout        |
| Thumbnail (512 px, same format)        | **Eager**             | Gallery view requires it; lazy generation causes visible delay |
| Format conversion (WebP, AVIF)         | **Lazy + disk cache** | Not always needed; generate on first request                   |
| Custom resize / crop                   | **Lazy + disk cache** | Unbounded variants; cache hot ones                             |
| Video transcoding                      | **Lazy**              | Too slow to block upload                                       |

**Thumbnail storage**: `data/thumb/{cid[0..2]}/{cid}` — content-addressed like the original.

**Lazy variant cache**: `cache/{cid}/{variant_hash}` where `variant_hash = Blake3(format+w+h+fit)`. Cache is safe to delete at any time (will regenerate on next request).

**Thundering-herd protection**: A per-(CID, variant) `tokio::Mutex` ensures only one task regenerates a variant at a time; other requests wait and then read from cache.

## Version Control (Backlog)

File versions are recorded in an append-only log. Each modification produces a new CID; old CIDs are retained until the user explicitly cleans them up.
