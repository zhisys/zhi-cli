# Proposal: `zhi init` — Scaffolding Proyek

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-22.

## 1. Ringkasan

`zhi init` adalah subcommand **scaffolding** yang menyiapkan state per-project
zhi-cli di root project: membuat manifest `.zhi.json` (metadata project yang
dikelola zhi), membuat `.zhi/` (runtime state, gitignored), menyisipkan baris
wajib ke `.gitignore`, dan (opsional) membuat `CHANGELOG_FIXES.md` dengan
anchor sisip yang dipakai aturan `CHANGELOG_FIXES` global instruction.

Command ini **menulis file** — kebalikan dari `zhi doctor`
(meng-*amati*, tidak mengubah apa pun). Ia menjawab pertanyaan:
**"bagaimana saya menyiapkan project ini supaya aturan zhi
(`.zhi/`, `.output/`, disiplin changelog) langsung jalan?"**

`zhi init` aman dijalankan ulang: semua operasi bersifat **idempoten**
(sudah ada → tidak diubah, dilaporkan sebagai `ok`; belum ada → dibuat,
dilaporkan sebagai `created`). Tidak ada operasi yang destruktif —
tidak ada file yang pernah dihapus atau di-overwrite.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi init` tercatat di `.zhi/log.json`? | **Ya** — ia sebuah `zhi <command>`, mekanisme global log berlaku (efek samping global, bukan dari init sendiri). |
| 2 | Idempoten? | **Ya** — jalankan dua kali = hasil identik; baris kedua ke atas tidak menambah duplikat. Status per-langkah: `ok` (sudah ada) / `created` (baru dibuat). |
| 3 | Output default? | **Teks** — satu baris per langkah, prefix status, siap di-grep (lihat §4). |
| 4 | Output `--print`? | **JSON** — array objek langkah (`InitStep[]`), konsisten dengan pola `--print` per-subcommand di `docs/id/proposals/flags/print.md`. |
| 5 | `zhi init` dukung `--save`? | **Tidak** — hasilnya metadata *aksi setup*, bukan data hasil kerja; menyimpan ke `.output/` kurang bermakna (aturan `save.md` §3: "tidak semua subcommand menghasilkan data yang bisa disimpan secara bermakna"). |
| 6 | Exit code? | **0** bila semua langkah `ok`/`created`. **1 (FAIL)** bila ada langkah `error` (filesystem tak bisa ditulis, project root tak terdeteksi, dsb.). |
| 7 | Langkah apa saja? | Daftar di §3: `.zhi.json`, `.zhi/`, `.gitignore`, `CHANGELOG_FIXES.md`. |
| 8 | Apakah ada flag untuk memilih langkah? | **Tidak di v1** — satu perintah menyiapkan semuanya. Opsi selektif (`--gitignore-only`, dsb.) masuk v2 (lihat §7). |
| 9 | Perilaku bila `.gitignore` tidak ada? | **Buat baru** berisi semua baris mandatory + recommended (lihat §3.2). |
| 10 | Perilaku bila `CHANGELOG_FIXES.md` sudah ada? | **Jangan sentuh** — langkah changelog `ok`, tidak menambah apa pun; user yang sudah punya entri tidak boleh diganggu oleh scaffold. |
| 11 | Apakah `.zhi.json` gitignored? | **Tidak** — manifest adalah *metadata konfigurasi* (bukan state runtime), wajib di-commit agar `zhi sync`/`zhi doctor` di mesin lain tahu state project. Yang gitignored tetap hanya `.zhi/` (state runtime: `log.json`, cache, dsb.). |
| 12 | Deterministik? | **Ya** — `zhi init` pada project yang sama menghasilkan `.zhi.json` byte-identik (tidak ada field yang bergantung pada timestamp init, `updatedAt` di `managedFiles` baru muncul setelah sync nyata). Ini kunci idempotensi run kedua (keputusan #2) dan bebas-noise `git diff`. |

## 3. Langkah Init

Setiap langkah mengembalikan salah satu status:

- ✅ `ok` — sudah ada / tak perlu perubahan
- ➕ `created` — baru dibuat oleh `zhi init`
- ❌ `error` — tidak bisa dilaksanakan (menyebabkan exit 1)

Langkah bersifat **aditif & tahan-gagal**: satu langkah `error`
**tidak** menghentikan langkah lain — semua dijalankan, lalu diringkas.

Urutan langkah: `.zhi.json` dulu (manifest = sumber kebenaran metadata),
kemudian state & hygiene files.

### 3.1 `.zhi.json` (manifest project)

File manifest di **root project** (bukan di dalam `.zhi/`) yang menyimpan
metadata project yang dikelola zhi. Tipe-nya hidup di
`src/types/shared/manifest.ts` (shared — dipakai `zhi init` untuk menulis
dan command sync/doctor versi ke depan untuk membaca):

```ts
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
   * Peta file terkelola oleh zhi.
   * Key: path relatif POSIX dari project root (mis. "src/cli/index.ts").
   */
  managedFiles: Record<string, ZhiManagedFile>;
}
```

Isi yang ditulis `zhi init` (v1, deterministik — lihat keputusan #12):

```json
{
  "schemaVersion": 1,
  "kind": "cli",
  "sync": { "enabled": false, "ignore": [] },
  "managedFiles": {}
}
```

Aturan:

- `name` **tidak ditulis** oleh `zhi init` v1 — `package.json` sudah
  memegangnya; `name` di manifest hanya untuk override eksplisit
  (fitur v2, lihat §7).
- `kind` — v1 selalu `"cli"` (ini CLI zhi-cli itu sendiri). Deteksi
  otomatis (mis. ada `vite.config` → `frontend`, ada `tsconfig` + `main`
  module → `backend`) masuk v2.
- `template` **tidak ditulis** di v1 — init tanpa template.
- `sync.lastSyncedAt` **tidak ditulis** — baru muncul setelah sync
  nyata (command sync, v2).
- `managedFiles` dimulai `{}` — terisi oleh command sync (`zhi sync`,
  v2) yang mencatat file yang ia tulis sendiri, lengkap dengan SHA-256
  anti-drift.
- `.zhi.json` sudah ada → `ok`, **tidak disentuh** (user boleh edit
  manual; zhi tidak pernah overwriting manifest yang sudah ada, sesuai
  keputusan #10 untuk `CHANGELOG_FIXES.md` — pola sama).
- Ditulis `JSON.stringify(manifest, null, 2)` + newline akhir.
- Field dengan nilai `undefined` **tidak muncul** di JSON output
  (bukan `"name": undefined`), sesuai `exactOptionalPropertyTypes`.

### 3.2 `.zhi/` (mkdir)

Folder state runtime per-project (lihat `docs/id/proposals/commands/log.md` §3).
Sudah ada → `ok`; belum ada → `mkdir -p` → `created`.
Manifest `.zhi.json` ada **di samping** folder ini (di root, bukan di
dalamnya): `.zhi.json` = metadata di-commit; `.zhi/` = state gitignored.

### 3.3 `.gitignore` (insert-if-missing)

Sumber kebenaran baris yang wajib ada: `GITIGNORE_MANDATORY` +
`GITIGNORE_RECOMMENDED` di `src/constants/shared/gitignore-entries.ts`
(satu-satunya sumber — `zhi init` **tidak** menduplikasi daftar di sini).

Aturan:

- `.gitignore` tidak ada → buat berisi semua baris (mandatory dulu,
  recommended sesudah, dipisah satu baris kosong), header
  `# zhi-cli managed entries` → `created`.
- `.gitignore` ada → periksa tiap pattern; sisipkan hanya yang hilang,
  di bawah blok komentar zhi:
  ```
  # zhi-cli managed entries (zhi init)
  node_modules/
  dist/
  .output/
  .zhi/
  .env
  .env.*
  *.log
  ```
  - Semua pattern sudah ada (di mana saja dalam file) → `ok`, file tak disentuh.
  - Sebagian hilang → sisipkan **hanya** yang hilang tepat di bawah blok
    zhi; baris yang sudah ada di luar blok **tidak dipindah/dihapus**
    (tidak menyentuh isi user di luar blok yang ia kelola).
  - File asli tak berubah di luar blok → aman di-commit ulang;
    `git diff` hanya menampilkan baris-baris yang benar-benar ditambahkan.

### 3.4 `CHANGELOG_FIXES.md` (buat bila tak ada)

Sesuai aturan global "Catatan Perbaikan" di `CLAUDE.md` project ini:

- Sudah ada (apa pun isinya, termasuk kosong) → `ok`, tidak disentuh.
- Tidak ada → buat berisi:
  ```markdown
  # CHANGELOG_FIXES — Catatan Perbaikan

  <!-- ENTRI BARU DI BAWAH BARIS INI -->

  ## Format
  - `### Fix #N — Judul Singkat: Gejala + Akar`
  - Tabel per entri: Tanggal · File · Masalah · Akar · Fix · Verifikasi · Pelajaran · Log Keyword · Deploy
  - Entri terbaru di ATAS (di bawah anchor).
  ```
  → `created`.

## 4. Bentuk Output

### Default (teks)

```
$ zhi init
  [created] .zhi.json             (manifest v1, kind=cli)
  [created] .zhi/                 (mkdir .zhi/)
  [ok]    .gitignore              (semua baris zhi sudah ada)
  [created] CHANGELOG_FIXES.md    (scaffold + anchor sisip)
--------------------------------
  3 created · 1 ok · 0 error
zhi init: done.
```

- Prefix bracket 4 kolom rata (`[ok]`, `[created]`, `[error]`) — siap
  di-grep dengan `^\s*\[error\]` untuk langkah yang gagal.
- Baris ringkasan + konklusi di akhir, ke stdout.
- Gagal total (project root tak terdeteksi, filesystem tak bisa
  ditulis) → pesan ke stderr, exit 1.

### Dukungan flag

| Flag | Berfungsi di `zhi init`? | Efek |
|---|---|---|
| `--print` | Ya | stdout diganti array JSON `InitStep[]` |
| `--save` | **Tidak** (keputusan #5) | → exit 2 (USAGE), flag tak dikenal |

**Parser lokal.** Sesuai keputusan per-subcommand di `print.md` §3,
flag di-parse oleh parser lokal `zhi init` (`parseInitArgs`, §5),
**bukan** oleh `parse-flags.ts` global. Konsekuensi sama:
`zhi --print init` (flag di depan subcommand) → exit 2 (USAGE).

**Matriks kombinasi.**

| Kombinasi | stdout | stderr | exit |
|---|---|---|---|
| (tanpa flag) | daftar langkah teks | — | 0 / 1* |
| `--print` | JSON | — | 0 / 1* |

\* Exit code ditentukan hasil langkah (§2 keputusan #6) dan **tidak
dipengaruhi** oleh flag (aturan global `--print` §2).

**Aturan channel** (mengikuti `print.md` §4 & `save.md` §4):

- Saat `--print`, stdout 100% `JSON.parse()`-able — tidak ada prefix
  `[zhi init]` atau baris lain yang tercampur.
- Saat default (teks), stdout hanya berisi baris-per-langkah +
  ringkasan.

**Flag tak dikenal.** Flag di luar `--print` (mis. `--save`, `--force`,
`--gitignore-only`) masuk `unknown` → exit 2 (USAGE), dengan pesan:

```
[zhi init] Unknown option(s): <…>
  Usage: zhi init [--print]
```

### `--print` (JSON)

Array objek, bentuknya:

```json
[
  { "id": "manifest",     "status": "created", "detail": "wrote .zhi.json (schema v1, kind=cli)" },
  { "id": "zhi-dir",      "status": "created", "detail": "mkdir .zhi/" },
  { "id": "gitignore",    "status": "ok",      "detail": "all zhi patterns present" },
  { "id": "changelog",    "status": "created", "detail": "scaffolded CHANGELOG_FIXES.md with anchor" }
]
```

| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `string` | Slug langkah (stabil, untuk diff oleh agen/CI) |
| `status` | `"ok" \| "created" \| "error"` | Hasil langkah |
| `detail` | `string` | Pesan manusia-readable (apa yang dilakukan/tidak) |

JSON dicetak `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`).

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/functions/commands/init.ts` (baru) | Handler: `parseInitArgs` (mengenal `--print`) + `handleInit(argv): Promise<ExitCode>`. Pola sama dengan `doctor.ts`. (Sejak Fix #19 handler di `functions/`, bukan `cli/`.) |
| `src/types/commands/init.ts` (baru) | `type InitStatus = "ok" \| "created" \| "error"`; `interface InitStep { id, status, detail }`; `interface InitFlags { print, unknown }`. |
| `src/types/shared/manifest.ts` (baru) | Tipe `ZhiManifest` + pendidiknya (§3.1) — **shared**, karena akan dibaca oleh command sync & doctor (≥2 subcommand). |
| `src/functions/commands/init.ts` (baru) | `runInit(root: string): Promise<InitStep[]>` — empat langkah (§3), tiap langkah fungsi terpisah yang terisolasi agar mudah diuji & ditambah. `makeDefaultManifest(kind)` — pembentuk manifest default (pure, tanpa I/O); file `.zhi.json` & `.gitignore` dibaca/ditulis hanya di sini (I/O terbatas fs, pola sama dengan `log.ts`/`doctor.ts`). |
| `src/cli/index.ts` | Tambah `case "init"` → `handleInit(subcommandArgs)`. |
| `src/constants/shared/gitignore-entries.ts` | Dipakai untuk langkah 3.3 (sudah ada — satu-satunya sumber baris gitignore). |
| `docs` | Proposal ini + entri `docs/id/proposals/flags/print.md` §4 yang menambahkan `zhi init` ke tabel subcommand. |

> Catatan penempatan (sesuai `docs/id/proposals/src-structure.md`): logika langkah
> init masuk `commands/` karena hanya dimiliki `zhi init`; tapi
> `src/types/shared/manifest.ts` masuk `shared/` karena tipe `ZhiManifest`
> akan dipakai ≥2 subcommand (`init` menuliskannya, sync/doctor
> membacanya di masa depan) — sesuai rule "shared/ = module yang
> diimport oleh ≥2 subcommand". `gitignore-entries` tetap di `shared/`
> karena dipakai ≥2 subcommand (`init` + `ts-scan` via
> `SCAN_ALWAYS_IGNORED`).

## 6. Keterbatasan v1

- Tidak ada flag selektif — `zhi init` selalu menjalankan keempat langkah;
  tidak bisa "hanya perbaiki `.gitignore`".
- `kind` di manifest selalu `"cli"`; tidak ada deteksi otomatis
  (frontend/backend/generic) — masuk v2.
- `managedFiles` selalu `{}` — anti-drift via SHA-256 baru terisi oleh
  `zhi sync` (v2); v1 tidak menulis file apa pun selain yang di §3.
- `.gitignore` yang sudah ada: hanya sisip baris yang hilang di bawah
  blok zhi; **tidak** menata ulang, tidak deduplikasi baris user
  di luar blok (mis. user sudah punya `node_modules/` di baris
  pertama + zhi menambah di blok → keduanya tetap; Git menoleransi,
  bukan tugas init).
- `CHANGELOG_FIXES.md` tidak divalidasi isinya (anchor sudah ada?
  format tabel? — itu tugas `zhi doctor` versi ke depan, bukan init).
- Tidak ada opsi scaffold project kosong dari nol (package.json,
  tsconfig) — `zhi init` mengasumsikan project Node sudah ada;
  tanpa project root terdeteksi → `error` di semua langkah, exit 1.
- Tidak ada `--force`/override — tidak ada yang bisa di-override;
  init tidak pernah mengubah isi yang sudah ada.

## 7. Arah v2

- `zhi sync` — command sinkronisasi antar-template/repo yang mengisi
  `managedFiles` (SHA-256 anti-drift + `sync.lastSyncedAt`), memakai
  tipe dari `src/types/shared/manifest.ts`.
- Deteksi template project: `zhi init --template <id>` scaffold
  struktur project dari registry template (`ZhiTemplateRef`), plus
  deteksi `kind` otomatis (ada `vite.config` → `frontend`, dsb.)
  dan tulis `template`/`name` di manifest.
- Flag selektif: `--gitignore-only`, `--changelog-only`, `--state-only`,
  `--manifest-only`.
- `--print` untuk semua langkah setup di `zhi doctor --fix` (bila
  ada; saat ini doctor belum punya `--fix`, lihat `doctor.md` §7).
- Integrasi `zhi vcs guard-check`: langkah init dilaporkan juga
  sebagai "perubahan yang akan di-commit" oleh `zhi vcs status`
  (bukan scope init, hanya konsekuensi).

## 8. Definition of Done

- `zhi init` di project yang belum pernah di-init (tak ada `.zhi.json`,
  `.zhi/`, `.gitignore`, `CHANGELOG_FIXES.md`) → keempat langkah
  `created`, exit 0; `.zhi.json` berisi manifest §3.1
  (`schemaVersion: 1`, `kind: "cli"`, `sync: { enabled: false, ignore: [] }`,
  `managedFiles: {}`), `.zhi/` ada, `.gitignore` berisi blok zhi,
  `CHANGELOG_FIXES.md` berisi anchor.
- `zhi init` dijalankan dua kali → langkah kedua semuanya `ok`,
  exit 0; `git diff` antar dua run = kosong (tidak ada perubahan
  file yang dibuat run pertama oleh run kedua — termasuk `.zhi.json`,
  karena deterministik, keputusan #12).
- `.zhi.json` **tidak** masuk `.gitignore` — `git status`
  menampilkan `.zhi.json` sebagai file untracked/modified yang boleh
  di-commit; hanya `.zhi/` yang ter-ignore.
- `zhi init` di project yang sudah punya `CHANGELOG_FIXES.md`
  dengan entri Fix #1–#5 → file tak disentuh, langkah changelog
  `ok`.
- `zhi init --print` menghasilkan array `InitStep[]` (4 langkah) yang
  100% `JSON.parse()`-able di stdout.
- `zhi init --save` → exit 2 (USAGE), pesan "Unknown option(s)".
- `zhi init` di luar project (tak ada `.git/`/`package.json`
  sampai root drive) → 4 langkah `error` (root tak terdeteksi),
  exit 1.
- Tidak ada file lain yang dibuat/diubah oleh `zhi init` (selain
  `.zhi/log.json` via mekanisme global log, `.zhi.json`, `.zhi/`,
  `.gitignore`, dan `CHANGELOG_FIXES.md`).
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
