/**
 * Manifest types for the per-project `.zhi.json` file — the metadata
 * file that zhi manages at the project root (committed, NOT gitignored;
 * runtime state lives in the gitignored `.zhi/` dir instead).
 *
 * Written by `zhi init` (see docs/id/cli/proposals/commands/init.md §3.1) and read by
 * future sync/doctor commands, which is why this module lives in
 * `types/shared/` rather than `types/commands/`.
 * Type-only module: no runtime values.
 */

/** Versi skema manifest .zhi.json */
export type ZhiManifestSchemaVersion = 1;

/** Mode/jenis project yang dikelola zhi */
export type ZhiProjectKind = "backend" | "frontend" | "cli" | "generic";

/** Sumber atau referensi template saat scaffolding/sync */
export interface ZhiTemplateRef {
  /** ID unik template dari registry (mis. "hono-orpc-drizzle", "react-vite-shadcn") */
  id: string;
  /** Versi template (semver atau commit/tag) */
  version: string;
}

/** Konfigurasi sinkronisasi antar-template / repo */
export interface ZhiSyncConfig {
  /** Apakah project ini ikut dalam alur `zhi sync` */
  enabled: boolean;
  /** Daftar path relatif POSIX (pakai "/") yang diabaikan saat sync */
  ignore: string[];
  /** Timestamp ISO-8601 terakhir kali sinkronisasi berhasil */
  lastSyncedAt?: string | undefined;
}

/** Metadata file yang dikelola zhi (anti-drift via SHA-256) */
export interface ZhiManagedFile {
  /** SHA-256 hex lowercase dari isi file saat terakhir ditulis/disinkronkan */
  sha256: string;
  /** Sumber template atau fitur yang menulis file ini */
  source: string;
  /** Timestamp ISO-8601 terakhir kali file diperbarui oleh zhi */
  updatedAt: string;
}

/**
 * Konfigurasi AI per-project — disimpan di `.zhi.json` (bukan rahasia).
 * `AI_API_KEY` sengaja TIDAK ada di sini: key hanya boleh berada di
 * `.env` (gitignored), dibaca via `dotenv` (docs/id/ai/proposals/commands/init.md §6).
 */
export interface AiConfig {
  /** Endpoint OpenAI-compatible, mis. "https://api.openai.com/v1". */
  readonly baseUrl: string;
  /** Nama model, mis. "gpt-4o-mini". */
  readonly model: string;
}

/** Bentuk akar file `.zhi.json` */
export interface ZhiManifest {
  /** Versi skema untuk keperluan migrasi di masa depan */
  schemaVersion: ZhiManifestSchemaVersion;
  /** Nama project (opsional jika ingin override package.json) */
  name?: string | undefined;
  /** Jenis project */
  kind: ZhiProjectKind;
  /** Metadata template asal (opsional bila project di-init tanpa template) */
  template?: ZhiTemplateRef | undefined;
  /** Pengaturan sinkronisasi */
  sync: ZhiSyncConfig;
  /**
   * Konfigurasi AI (`zhi-ai init`, docs/id/ai/proposals/commands/init.md §6).
   * Opsi — ditambahkan 2026-12-22; project yang di-init lebih awal
   * (tanpa `ai` block) tetap valid.
   */
  ai?: AiConfig | undefined;
  /**
   * Peta file terkelola oleh zhi.
   * Key: path relatif POSIX dari project root (mis. "src/cli/index.ts").
   */
  managedFiles: Record<string, ZhiManagedFile>;
}
