# Proposal: `zhi-wa init` — Setup WhatsApp (Baileys) tanpa Koneksi

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-25.
> Domain: `wa` (`@zhisystem/zhi-wa`), CLI terpisah — **bukan** subcommand
> `zhi-cli wa`. Bentuk: `zhi-wa init [--print] [--json] [--save]`
> (1 argumen posisi, tanpa subcommand nested).
> Library: [`baileys`](https://baileys.wiki/) ·
> [llms.txt](https://baileys.wiki/llms.txt).
> Terkait: `docs/id/wa/proposal.md`,
> `docs/id/ai/proposals/commands/init.md` (pola yang diikuti).

## 1. Konteks & Masalah

Integrasi WhatsApp via `baileys` butuh tiga hal sebelum bisa dipakai:
library terpasang, folder auth state yang **tidak boleh masuk git**
(berisi kunci sesi — siapa pun yang memilikinya bisa membaca/mengirim pesan
sebagai nomor itu), dan config non-rahasia per-project. `zhi-wa init`
menyiapkan ketiganya secara deterministik — tanpa connect, tanpa QR,
tanpa pairing.

## 2. Ringkasan

`zhi-wa init` menjalankan tiga langkah deterministik:

| Langkah | Fungsi |
|---|---|
| `verify-baileys` | Cek package `baileys` bisa di-resolve dari project root (`createRequire().resolve("baileys")`). Tidak memasang apa pun. |
| `verify-wa-config` | `.zhi.json` blok `wa.{stateDir,store}` → tulis default bila kosong (merge, field lain utuh); pastikan `.zhi/` ada dan `.gitignore` memuat `.zhi/` (pakai `initGitignore` dari `src/cli`, idempoten). |
| `write-state` | Tulis `.zhi/wa.json` (`WaState`: `stateDir`, `store`, `generatedAt`, `sessionPresent`). Tidak membuat kredensial/sesi. |

Output default: teks (satu baris per langkah, `[ok]`/`[error]`).
`--print` = teks P1; `--json` = JSON compact `WaSetupResult`;
`--json` menang bila digabung `--print --json`. `--save` menulis ke
`.output/wa-setup.txt` / `.output/wa-setup.json` (kontrak
`save.md` §4a).

Ketiga langkah bersifat aditif (pola `zhi-cli init` §3): satu step `error`
tidak menghentikan step lain; exit 1 bila **ada** step `error`.

**Prinsip: `zhi-wa init` tidak connect ke WhatsApp, tidak mencetak QR,
tidak meminta pairing code, dan tidak menampilkan/menulis kredensial.**

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `init` connect ke WhatsApp? | **Tidak** — hanya menyiapkan config/state/folder. Pairing (QR / pairing code) = command v2 terpisah, karena butuh interaksi dan koneksi jaringan. |
| 2 | Apakah `init` memasang `baileys`? | **Tidak** — `verify-baileys` hanya mengecek resolvable; bila tidak ada → step `error` dengan instruksi `npm install baileys` (exit 1). |
| 3 | Auth state di mana? | `.zhi/wa/` (di bawah `.zhi/`, sudah `GITIGNORE_MANDATORY`). Default `store: "sqlite"` → `.zhi/wa/session.db` (`useSqliteAuthState`, `node:sqlite` bawaan Node 22.13+); opsi `store: "multi-file"` → `.zhi/wa/auth/` (`useMultiFileAuthState`, khusus dev, deprecated untuk produksi). |
| 4 | Config di mana? | `.zhi.json` → `wa: { stateDir, store }` (non-rahasia, committed). **Tidak ada** key/token/creds di `.zhi.json`. |
| 5 | Default `wa` block? | `{ "stateDir": ".zhi/wa", "store": "sqlite" }`. Bila `wa` sudah ada, field yang sudah terisi dipertahankan; hanya field kosong yang diisi default. |
| 6 | Flag? | `--print`, `--json`, `--save` saja (semua sudah ada di `IMPLEMENTED_FLAGS`; **tanpa flag baru**). Output teks default. |
| 7 | Exit code? | `0` semua step ok; `1` ada step error (`baileys` missing, `.zhi.json` tak terbaca, gagal tulis); `2` opsi tak dikenal; `3` no project root. |
| 8 | Mengubah state? | **Ya** — `.zhi.json` (merge blok `wa` bila kosong), `.zhi/wa/` (mkdir), `.zhi/wa.json` (state), `.output/` bila `--save`. Tidak pernah menghapus/menimpa sesi yang ada. |
| 9 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global `src/wa/index.ts`, best-effort). |
| 10 | `--help`? | Flag global bawaan (`help.md` v2): `zhi-wa init --help`/`-h` di-gate di `src/wa/index.ts`, cetak bantuan dari `WA_COMMAND_FLAG_MATRIX`, skip handler, exit 0. |
| 11 | `DOMAINS`? | Sudah memuat `"wa"` (`src/cli/constants/shared/domains.ts`); tidak perlu diubah. |

## 4. Bentuk Output

```ts
export interface WaSetupResult {
  /** Folder state relatif project root, mis. ".zhi/wa". */
  readonly stateDir: string;
  /** "sqlite" | "multi-file" — disimpan di `.zhi.json` `wa.store`. */
  readonly store: "sqlite" | "multi-file";
  /** ISO 8601 — waktu init dijalankan. */
  readonly generatedAt: string;
  readonly steps: readonly WaSetupStep[];
  /** Path state yang ditulis, relatif project root. */
  readonly statePath: string; // ".zhi/wa.json"
}

export interface WaSetupStep {
  readonly name: string; // "verify-baileys" | "verify-wa-config" | "write-state"
  readonly status: "ok" | "error";
  readonly message: string;
}

/** State WA per-project yang ditulis `init` ke `.zhi/wa.json`. */
export interface WaState {
  readonly stateDir: string;
  readonly store: "sqlite" | "multi-file";
  readonly generatedAt: string;
  /** true bila file sesi sudah ada (session.db / auth/creds.json) — deteksi saja, tidak dibuat. */
  readonly sessionPresent: boolean;
}
```

Contoh teks default:

```
[ok]    verify-baileys       baileys resolved (7.x)
[ok]    verify-wa-config     wrote default wa config to .zhi.json
[ok]    write-state          wrote .zhi/wa.json (no session yet)
----------------------------------------
zhi-wa init: done.
```

Detail langkah:

- `verify-baileys`: `createRequire(path.join(root, "package.json")).resolve("baileys")`
  → `ok` ("baileys resolved"); gagal → `error` ("baileys not installed — run: npm install baileys").
  Versi tidak dibaca dari `node_modules`; tidak ada import `baileys` di `init`
  (init harus tetap jalan walau dependency belum ada, agar bisa memberi pesan).
- `verify-wa-config`: `.zhi.json` tidak ada → dibuat manifest default via
  pola `makeDefaultManifest` (`src/cli`) lalu blok `wa` ditambahkan; `.zhi.json`
  ada tapi korup → `error` (tidak menimpa). `wa` lengkap → `ok`
  ("wa config present (not modified)"). Setelah itu `ensureZhiDir` +
  `initGitignore` (memastikan `.zhi/` di-ignore) dan `mkdir -p <stateDir>`.
- `write-state`: tulis `.zhi/wa.json`; `sessionPresent` = cek keberadaan
  `session.db` (sqlite) atau `auth/creds.json` (multi-file). Gagal tulis → `error`.

Catatan kompatibilitas Baileys (v7, dari docs):

- `printQRInTerminal` sudah tidak mencetak apa pun — QR hanya lewat event
  `connection.update.qr`; ini urusan `zhi-wa pair` (v2), bukan `init`.
- `useMultiFileAuthState` deprecated untuk produksi (ribuan file kecil, tulis
  tidak atomik); default `sqlite` memakai `useSqliteAuthState` yang butuh
  `node:sqlite` (Node 22.13+) atau `better-sqlite3` opsional.
- Sesi = kunci privat; `useMultiFileAuthState` sendiri menyarankan folder auth
  di luar source tree dan masuk `.gitignore` — di sini `.zhi/wa/` memenuhi itu.

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/wa/functions/commands/init.ts` | Isi placeholder — `initHandle` + `parseWaInitArgs` (via `resolverFlags` dari `src/cli`). |
| `src/wa/constants/commands/init.ts` | Isi placeholder — `WA_DEFAULT_STATE_DIR`, `WA_DEFAULT_STORE`, `WA_STATE_PATH`, `WA_STORES`. |
| `src/wa/types/commands/init.ts` | Isi placeholder — `WaSetupResult`, `WaSetupStep`, `WaState`. |
| `src/wa/constants/shared/commands.ts` | `WA_COMMAND_BASE_NAMES = ["init"] as const`. |
| `src/wa/constants/shared/flags.ts` | Subset `WA_IMPLEMENTED_FLAGS` (`print`,`json`,`save`,`help`), `WA_VALUE_FLAGS = []`. |
| `src/wa/constants/shared/command-handler-exports.ts` | `{ init: "initHandle" }`. |
| `src/wa/constants/shared/command-flag-matrix.ts` | `WA_COMMAND_FLAG_MATRIX` baris `init` (`print`,`json`,`save`). |
| `src/wa/constants/shared/modules.ts` | `WA_MODULES` import `init.js` (pola `AI_MODULES`; `constants/` → `functions/` lintas-domain diizinkan seperti `src/ai`). |
| `src/wa/index.ts` | Baru — entrypoint `zhi-wa` (shebang, dispatch data-driven, help gate, `appendLog`). |
| `src/wa/{constants,functions,types}/flags/help.ts` | Baru — mirror `src/ai/*/flags/help.ts` (`WA_HELP_OPTIONS`). |
| `src/cli/types/shared/manifest.ts` | Tambah `WaConfig` + `wa?: WaConfig` di `ZhiManifest`. |
| `package.json` | `bin["zhi-wa"] = "./dist/wa/index.js"`. |
| `scripts/postbuild-check.mjs` | Tambah `dist/wa/index.js` ke `ENTRIES`. |

Catatan: `init` **tidak** meng-import `baileys` (dicek via `createRequire`),
sehingga build & typecheck tidak menambah dependency ke `package.json` sampai
`install` dijalankan user. Untuk v2 (pair/send), `baileys` jadi dependency
nyata repo; di v1 cukup didokumentasikan.

## 6. Keterbatasan v1

- Tidak melakukan pairing (QR/pairing code), tidak membuat sesi, tidak
  mengirim pesan — semua v2.
- Tidak memilih/mengubah `store` yang sudah tertulis di `.zhi.json` di luar
  default (tidak ada `--store` flag; edit manual `.zhi.json` bila perlu).
- Tidak menambahkan `baileys` ke `package.json` repo di v1 — `init` tetap
  jalan tanpa `baileys` terpasang dan melapor error dengan instruksi install.
- Tidak ada `--force`; `.zhi/wa.json` ditimpa (state, bukan data user),
  `.zhi.json` hanya di-merge. Sesi yang ada tidak pernah disentuh/dihapus.

## 7. Definition of Done (verifikasi `zhi-wa init`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-wa init` tanpa `baileys` → step `verify-baileys` error + instruksi install, exit 1 | `node dist/wa/index.js init; echo $?` → 1, pesan `npm install baileys` |
| 2 | Setelah `npm install baileys`, `zhi-wa init` → 3 step ok, `.zhi/wa.json` + `.zhi/wa/` ditulis, `.zhi.json` punya blok `wa` default, exit 0 | `node dist/wa/index.js init`; cek file |
| 3 | `zhi-wa init --json` → `WaSetupResult` JSON parseable; `--print --json` → JSON menang | `JSON.parse()` sukses |
| 4 | `zhi-wa init --save` → `.output/wa-setup.json`/`.txt` sesuai `save.md` §4a | file dibuat |
| 5 | `zhi-wa init --folder x` → exit 2 USAGE (flag dikenal resolver global tetapi tidak diterima `init` — validasi per-command menolak `folder`/`name`/`domain`/`file`/`limit`/`fix`/`health`) | exit 2, pesan `Unknown option(s)` |
| 6 | `zhi-wa init --help` → help dari matriks, tidak menjalankan handler, exit 0 | exit 0, `.zhi/wa.json` mtime tidak berubah |
| 7 | `zhi-wa` tanpa argumen → help, exit 0; `zhi-wa bogus` → exit 2 | exit sesuai |
| 8 | `npm run typecheck`, `npm run build` (postbuild-check termasuk `dist/wa/index.js`), `npm test` hijau | output build/test |
| 9 | Sesi yang sudah ada (`.zhi/wa/session.db`) tidak dihapus/ditimpa oleh `init` | mtime isi sesi tetap |
