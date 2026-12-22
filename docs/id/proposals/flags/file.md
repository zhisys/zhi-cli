# Proposal: `--file` — Target Audit ke Satu File Spesifik

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-22.
> Fokus: flag `--file <path>` membatasi `zhi ts-functions` ke **satu file
> TypeScript** (bukan subtree), melengkapi `--folder` yang membatasi ke
> pohon subdirectory.

## 1. Konteks

`zhi ts-functions` saat ini wajib `--folder <dir>` (Fix #23). Scan
in-memory (`scanFiles({ folder })`) lalu audit setiap file yang
ditemukan. Untuk use-case berikut, memindai seluruh subtree `--folder`
tidak efisien dan tidak relevan:

1. **Audit satu file saja** — user baru saja menulis
   `src/functions/commands/foo.ts` dan ingin tahu rule apa yang
   dilanggar file itu tanpa menunggu audit 15+ file subtree.
2. **CI per-file gate** — pipeline ingin memvalidasi satu file yang
   baru di-touch (mis. oleh PR diff) tanpa menscan seluruh folder.
3. **Debug rule spesifik** — developer sedang menguji satu audit rule
   (mis. `fn-in-const-types`) dan hanya perlu contoh file, bukan
   seluruh `src/`.

Flag `--file <path>` mengisi celah ini: batasi audit ke **satu file
spesifik** (path relatif terhadap project root), tanpa scan in-memory.
Berbeda dengan `--folder` yang *memfilter subtree*, `--file` **menunjuk
satu file eksplisit** — tidak ada traversal.

> **Catatan:** `--file` adalah **substitusi** `--folder` di
> `ts-functions` (bukan pengganti `ts-scan`). `ts-scan` tetap memakai
> `--folder`; `--file` hanya relevan untuk `ts-functions` (dan command
> audit lain di masa depan).

**Default: tidak ada default** — bila `--file` tidak diberikan, perilaku
tidak berubah: `ts-functions` tetap wajib `--folder` (atau exit 2
USAGE bila keduanya tidak diberikan).

**Contoh:**

```
# Audit satu file spesifik (relatif terhadap project root):
$ zhi ts-functions --file src/functions/commands/foo.ts
[warn] src/functions/commands/foo.ts · stripPattern — function di folder
       commands/ — pindahkan ke src/functions/commands/...
...
# (hanya file tersebut di-audit; exit code sesuai temuan)

# --file dengan --print:
$ zhi ts-functions --file src/functions/commands/foo.ts --print
{
  "root": "src/functions/commands/foo.ts",
  "summary": { "files": 1, "functions": 3, ... },
  "reports": [ { "file": "src/functions/commands/foo.ts", ... } ]
}
```

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--file` flag **global** atau **per-subcommand**? | **Per-subcommand**, spesifik `zhi ts-functions` (v1). Alasannya di §3. |
| 2 | Apakah `--file` **eksklusif** dengan `--folder`? | **Ya** — `--file` dan `--folder` tidak bisa diberikan sekaligus. Semantik berbeda (satu file vs subtree) — menggabungkan keduanya membingungkan (mana yang menang?). Memberikan keduanya → `USAGE` (2). |
| 3 | Basis relatif path `--file`? | **Selalu relatif terhadap project root** (konvensi zhi, §4 `ts/scan.md` rule 2). Path absolut di luar project root → tetap diproses (di-convert ke relatif bila di dalam project root; bila di luar → `ENV_GUARD` (3)). |
| 4 | Apakah `--file` perlu scan in-memory? | **Tidak** — `--file` langsung menunjuk satu file; tidak ada `scanFiles()`. File dibaca via `fs.readFileSync` langsung. `--file` + `--print` menghasilkan `TsFunctionsJsonOutput` dengan `reports.length === 1` (atau 0 bila file tak punya function declaration). |
| 5 | Apakah `--file` mengubah exit code? | **Tidak** untuk keberhasilan normal. File tidak ada / bukan file / di luar project root → `ENV_GUARD` (3), sesuai aturan §4 `ts/scan.md` rule 7. |
| 6 | Nilai apa yang valid untuk `--file`? | **Path relatif terhadap project root** (mis. `src/functions/commands/foo.ts`) **atau path absolut** yang berada di dalam project root. Path tanpa extension `.ts`/`.tsx`/`.mts` → tetap diproses (bukan error; audit tak menemukan function → 0 reports). Nilai eksplisit kosong (`--file ""`) → `USAGE` (2). |
| 7 | Apakah `--file` mempengaruhi `--limit`? | **Tidak relevan** — `--limit` tidak ada di `ts-functions` (hanya di `ts-scan`). `--file` menghasilkan maksimal 1 report. |
| 8 | Apakah `--file` berlaku untuk subcommand lain di v1? | **Tidak** — hanya `zhi ts-functions`. `ts-scan` tidak perlu `--file` (scan-nya memang untuk multiple files; `--folder` sudah cukup). |
| 9 | `--file` + `--save`? | **Ya** — `.output/ts-functions_<basename>.json` (mis. `ts-functions_foo.json`), sama dengan `--save` saat `--folder` (suffix dari nama file, bukan folder). |
| 10 | Apa perilaku saat `--file` **tidak diberikan sama sekali**? | Perilaku lama tidak berubah: `ts-functions` wajib `--folder` (exit 2 USAGE bila tidak diberikan). `--file` bersifat *opt-in*: flag-nya sendiri tidak aktif jika user tidak mengetiknya. |

## 3. Kenapa Per-Subcommand, Bukan Global

Argumentasi sama dengan `--folder` (§3 `folder.md`) dan `--limit`
(§3 `limit.md`):

1. **Hanya `ts-functions` yang mengaudit file satu-per-satu.**
   `zhi ts-scan` mengembalikan *daftar* file (scan multiple); `--file`
   tidak bermakna untuk `ts-scan` (sudah ada `--folder` untuk batasi
   cakupan).
2. **Semantik spesifik `ts-functions`.** `--file` menggantikan scan
   in-memory dengan direct file read — detail ini hanya relevan di
   `ts-functions`.
3. **Konsisten dengan pola yang sudah ada** — `--folder`,
   `--print`, dan `--save` semuanya per-subcommand di `ts-functions`.

## 4. Kenapa `--file` Bukan Ganti `--folder`

Kedua flag tampak mirip (membatasi cakupan audit), tapi semantiknya
berbeda:

| Aspek | `--folder <dir>` | `--file <path>` |
|---|---|---|
| Cakupan | Satu pohon subdirectory (multiple files) | Satu file spesifik (maks. 1 report) |
| Scan | Ya — `scanFiles({ folder })` in-memory | Tidak — direct `readFileSync` |
| `reports.length` | N (jumlah file di subtree) | 0 atau 1 |
| Use-case utama | Audit seluruh subtree (mis. `src/functions/`) | Audit satu file (CI per-file, debug rule) |
| Default | `src` (bila tanpa nilai) | Tidak ada default (opt-in) |

`--file` dan `--folder` **saling eksklusif** (keputusan #2 §2):
memberikan keduanya → `USAGE` (2), pesan:
`[zhi ts-functions] --file and --folder are mutually exclusive`.

## 5. Perilaku Rinci

### 5.1 Parser

Tambah `file: string | undefined` ke `AuditFunctionsFlags` di
`src/types/commands/ts-functions.ts`:

```ts
export interface AuditFunctionsFlags {
  print: boolean;
  save: boolean;
  folder: string | undefined;  // --folder (existing, Fix #23)
  file: string | undefined;    // --file (new)
  unknown: string[];
}
```

Parser (`parseAuditFunctionsArgs` di `src/functions/commands/ts-functions.ts`):

```ts
case "--file": {
  const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
  if (next === undefined || next.startsWith("-")) {
    flags.unknown.push("--file");
    i += 1;  // --file tanpa nilai → USAGE
  } else if (next === "") {
    flags.unknown.push("--file");
    flags.unknown.push(next);
    i += 2;  // nilai eksplisit kosong → USAGE
  } else {
    flags.file = next;
    i += 2;
  }
  break;
}
```

**Validasi eksklusivitas** (setelah parser, sebelum handler):

```ts
if (flags.file !== undefined && flags.folder !== undefined) {
  console.error(
    "[zhi ts-functions] --file and --folder are mutually exclusive. " +
    "Use one or the other.",
  );
  return ExitCode.USAGE;
}
if (flags.file === undefined && flags.folder === undefined) {
  console.error(
    "[zhi ts-functions] --file or --folder is required.\n" +
    "  Run: zhi ts-functions --file src/functions/commands/foo.ts\n" +
    "  or:   zhi ts-functions --folder src/functions",
  );
  return ExitCode.USAGE;
}
```

### 5.2 Validasi `--file`

- `--file ""` (nilai eksplisit kosong) → `USAGE` (2)
- Path tidak ada → `ENV_GUARD` (3):
  `[zhi ts-functions] file does not exist: <path>`
- Path ada tapi bukan file (mis. directory) → `ENV_GUARD` (3):
  `[zhi ts-functions] <path> is not a file`
- Path absolut di luar project root → `ENV_GUARD` (3):
  `[zhi ts-functions] file is outside project root: <path>`
- Path relatif di-convert ke absolut via
  `path.resolve(projectRoot, flags.file)`

### 5.3 Implementasi di `handleAuditFunctions()`

Bila `flags.file` diberikan (non-undefined):

```ts
// --file path: direct single-file audit (no scan).
const absFile = path.resolve(projectRoot, flags.file);
if (!fs.existsSync(absFile)) → ENV_GUARD
if (!fs.statSync(absFile).isFile()) → ENV_GUARD
// Check within project root:
const relFile = path.relative(projectRoot, absFile);
if (relFile.startsWith("..")) → ENV_GUARD

const content = fs.readFileSync(absFile, "utf8");
const rel = relFile.split(path.sep).join("/");
const report = auditFile(rel, content);
const reports: AuditFileReport[] = report !== null ? [report] : [];
const summary = buildSummary(reports);
const output: TsFunctionsJsonOutput = {
  root: flags.file,  // --file value (relatif)
  summary,
  reports,
};
```

Bila `flags.folder` diberikan (jalur lama, Fix #23 — tidak berubah):
scan in-memory via `scanFiles({ folder })`, sama seperti sekarang.

**Catatan:** `root` di envelope `TsFunctionsJsonOutput` = nilai
`--file` (relatif terhadap project root), bukan `--folder`.

### 5.4 Contoh Output

```
# Audit satu file:
$ zhi ts-functions --file src/functions/commands/ts-scan.ts
[warn] src/functions/commands/ts-scan.ts · scanSaveName
       — function name should start with "tsScan" (folder prefix rule)
[ok]   src/functions/commands/ts-scan.ts · 3 functions, 1 warn

# --file + --print:
$ zhi ts-functions --file src/functions/commands/ts-scan.ts --print
{
  "root": "src/functions/commands/ts-scan.ts",
  "summary": { "files": 1, "functions": 3, "ok": 2, "warn": 1, "error": 0, "info": 0 },
  "reports": [
    {
      "file": "src/functions/commands/ts-scan.ts",
      "status": "warn",
      "functions": [
        { "name": "scanSaveName", "startLine": 52, "endLine": 68, "status": "warn", ... },
        { "name": "scanFiles",    "startLine": 80, "endLine": 145, "status": "ok", ... },
        { "name": "extractSymbols", "startLine": 150, "endLine": 210, "status": "ok", ... }
      ]
    }
  ]
}

# --file ke file tanpa function declaration:
$ zhi ts-functions --file src/constants/commands/ts-scan.ts
(no functions in src/constants/commands/ts-scan.ts)
# (exit 0; reports.length = 0; summary.functions = 0)

# --file + --save:
$ zhi ts-functions --file src/functions/commands/ts-scan.ts --save
[zhi ts-functions] saved .output/ts-functions_ts-scan.json
```

## 6. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/types/commands/ts-functions.ts` | Tambah `file: string \| undefined` ke `AuditFunctionsFlags`. |
| `src/functions/commands/ts-functions.ts` | `parseAuditFunctionsArgs()`: tambah `--file` ke parser; validasi eksklusivitas `--file`/`--folder`. `handleAuditFunctions()`: bila `--file` → jalur direct single-file audit (tanpa `scanFiles`); bila `--folder` → jalur lama. |
| `src/constants/commands/ts-functions.ts` | (Tidak berubah — tidak ada konstanta baru.) |
| `src/cli/index.ts` | **Tidak berubah** — `--file` tidak global. |
| `docs/id/proposals/commands/ts/functions.md` | Update §3 Interface CLI (tambah `--file`), §4 Aturan (tambah rule untuk `--file`), §5 (update `AuditFunctionsFlags`). |

## 7. Keterbatasan v1

- Hanya `zhi ts-functions` mendukung `--file` di v1. `ts-scan` tidak
  perlu (sudah ada `--folder` untuk batasi cakupan).
- `--file` hanya menerima **satu** path (bukan multiple). Use-case
  multi-file → `--folder` (subtree) atau ulangi perintah.
- Tidak ada validasi bahwa file memang extension `.ts`/`.tsx`/`.mts` —
  file dengan extension lain tetap diproses (audit tak menemukan
  function → 0 reports, exit 0).

## 8. Arah v2

- `--file` untuk subcommand lain bila muncul kebutuhan (mis.
  `zhi ai test --file src/foo.ts` untuk audit satu file).
- `--file` mendukung multiple nilai (`--file a.ts --file b.ts` atau
  `--file a.ts b.ts`) — v2.
- `--file` + glob (`--file "src/**/foo.ts"`) — v2, butuh library glob.

## 9. Definition of Done

**`--file` dengan nilai valid:**
- `zhi ts-functions --file src/functions/commands/ts-scan.ts`
  menghasilkan 1 report (bukan multiple), exit 0 (atau sesuai temuan),
  `reports.length === 1`, `summary.files === 1`.
- `zhi ts-functions --file src/constants/commands/ts-scan.ts`
  (file tanpa function) → `(no functions in ...)`, `reports.length === 0`,
  `summary.functions === 0`, exit 0.
- `zhi ts-functions --file src/functions/commands/ts-scan.ts --print`
  menghasilkan `TsFunctionsJsonOutput` dengan `root` =
  `"src/functions/commands/ts-scan.ts"`, `reports.length <= 1`.

**Validasi:**
- `zhi ts-functions --file ""` → exit 2 (`USAGE`).
- `zhi ts-functions --file src/nonexistent.ts` → exit 3 (`ENV_GUARD`),
  pesan: `[zhi ts-functions] file does not exist: src/nonexistent.ts`.
- `zhi ts-functions --file src` (directory, bukan file) → exit 3
  (`ENV_GUARD`), pesan: `[zhi ts-functions] src is not a file`.
- `zhi ts-functions --file /C:/outside/project.ts` (di luar project
  root) → exit 3 (`ENV_GUARD`), pesan:
  `[zhi ts-functions] file is outside project root: /C:/outside/project.ts`.

**Eksklusivitas:**
- `zhi ts-functions --file src/foo.ts --folder src` → exit 2 (`USAGE`),
  pesan: `[zhi ts-functions] --file and --folder are mutually exclusive`.

**Tanpa flag cakupan:**
- `zhi ts-functions` (tanpa `--file` dan tanpa `--folder`) → exit 2
  (`USAGE`), pesan mengarahkan ke `--file` atau `--folder`.

**`--save`:**
- `zhi ts-functions --file src/functions/commands/ts-scan.ts --save`
  menulis `.output/ts-functions_ts-scan.json`, exit 0, stderr:
  `[zhi ts-functions] saved .output/ts-functions_ts-scan.json`.

**Perilaku lama tidak berubah:**
- `zhi ts-functions --folder src/functions` (tanpa `--file`) → jalur
  lama (scan in-memory), hasil tidak berubah.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
