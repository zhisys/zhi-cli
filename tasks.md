# Tasks — Implementasi src-structure Proposal

**Rujukan:** `docs/id/src-structure.md`
**Prinsip kerja:** implementasi dilakukan di folder `prototype/` (bukan `src/`).
Setiap kali ada perubahan, update status task di file ini.
**Catatan:** `prototype/` harus di-gitignore selama development agar tidak
tercommit ke `src/` secara tidak sengaja.

---

## Task List

### Phase 0 — Setup prototype

- [x] **T0** — Buat folder `prototype/` & struktur subfolder
      (`functions/{core,commands,flags}`, `constants/{core,commands,flags}`,
      `types/{core,commands,flags}`, `cli/commands/`)
- [x] **T1** — Tambah `prototype/` ke `.gitignore`
- [x] **T2** — Copy seluruh isi `src/` ke `prototype/` (ke struktur flat dulu,
      baru di-move sesuai mapping)

### Phase 1 — Move files ke subfolder sesuai mapping

> **Rule refinement (2026-12-22):** `{functions|constants|types}/commands/`
> hanya untuk file yang namanya **persis** sama dengan file di `cli/commands/`
> (1:1 mapping). Saat ini tidak ada file yang memenuhi syarat, jadi semua
> masuk `core/`. Folder `commands/` tetap dibuat sebagai placeholder kosong.

#### functions/
- [x] **T3** — `functions/ensure-zhi-dir.ts` → `functions/core/ensure-zhi-dir.ts`
- [x] **T4** — `functions/output-dir.ts` → `functions/core/output-dir.ts`
- [x] **T5** — `functions/scan.ts` → `functions/core/scan.ts`
- [x] **T6** — `functions/log.ts` → `functions/core/log.ts`
- [x] **T7** — `functions/audit-rules.ts` → `functions/core/audit-rules.ts` *(dipindah dari commands/ per rule refinement)*
- [x] **T8** — `functions/audit-targets.ts` → `functions/core/audit-targets.ts` *(dipindah dari commands/ per rule refinement)*
- [x] **T9** — `functions/doctor-checks.ts` → `functions/core/doctor-checks.ts` *(dipindah dari commands/ per rule refinement)*
- [x] **T10** — `functions/parse-flags.ts` → `functions/flags/parse-flags.ts`

#### constants/
- [x] **T11** — `constants/exit-codes.ts` → `constants/core/exit-codes.ts`
- [x] **T12** — `constants/gitignore-entries.ts` → `constants/core/gitignore-entries.ts`
- [x] **T13** — `constants/log-limits.ts` → `constants/core/log-limits.ts`
- [x] **T14** — `constants/scan.ts` → `constants/core/scan.ts` *(dipindah dari commands/ per rule refinement)*

#### types/
- [x] **T15** — `types/cli.ts` → `types/core/cli.ts`
- [x] **T16** — `types/gitignore.ts` → `types/core/gitignore.ts`
- [x] **T17** — `types/log.ts` → `types/core/log.ts`
- [x] **T18** — `types/audit.ts` → `types/core/audit.ts` *(dipindah dari commands/ per rule refinement)*
- [x] **T19** — `types/doctor.ts` → `types/core/doctor.ts` *(dipindah dari commands/ per rule refinement)*
- [x] **T20** — `types/scan.ts` → `types/core/scan.ts` *(dipindah dari commands/ per rule refinement)*

### Phase 2 — Perbaiki import path di seluruh file

> Path relatif bertambah 1 level setelah move. Contoh:
> - dari `prototype/cli/commands/scan-file.ts`:
>   `../../constants/exit-codes.js` → `../../constants/core/exit-codes.js`
>   `../../functions/scan.js` → `../../functions/core/scan.js`
>   `../../functions/ensure-zhi-dir.js` → `../../functions/core/ensure-zhi-dir.js`
>   `../../functions/audit-rules.js` → `../../functions/commands/audit-rules.js`
>   `../../functions/audit-targets.js` → `../../functions/commands/audit-targets.js`
>   `../../functions/doctor-checks.js` → `../../functions/commands/doctor-checks.js`
>   `../../functions/parse-flags.js` → `../../functions/flags/parse-flags.js`
>   `../../functions/log.js` → `../../functions/core/log.js`
>   `../../functions/output-dir.js` → `../../functions/core/output-dir.js`
>   `../../types/audit.js` → `../../types/commands/audit.js`
>   `../../types/doctor.js` → `../../types/commands/doctor.js`
>   `../../types/scan.js` → `../../types/commands/scan.js`
>   `../../types/log.js` → `../../types/core/log.js`
>   `../../types/cli.js` → `../../types/core/cli.js`
>   `../../types/gitignore.js` → `../../types/core/gitignore.js`
>   `../../constants/scan.js` → `../../constants/commands/scan.js`
>   `../../constants/gitignore-entries.js` → `../../constants/core/gitignore-entries.js`
>   `../../constants/log-limits.js` → `../../constants/core/log-limits.js`
>
> - dari `prototype/functions/core/*.ts`:
>   `../types/audit.js` → `../commands/audit.js`  (tidak ada, core hanya import types/core)
>   `../constants/scan.js` → `../../constants/commands/scan.js`
>   `../constants/log-limits.js` → `../../constants/core/log-limits.js`
>   `../constants/exit-codes.js` → `../../constants/core/exit-codes.js`
>   `../types/scan.js` → `../commands/scan.js`  (jika ada, tidak ada)
>   `./ensure-zhi-dir.js` → tetap `./ensure-zhi-dir.js` (masih di folder yang sama)
>
> - dari `prototype/functions/commands/*.ts`:
>   `../types/audit.js` → `../commands/audit.js`  (tidak ada)
>   `../constants/scan.js` → `../../constants/commands/scan.js`
>   `../constants/exit-codes.js` → `../../constants/core/exit-codes.js`
>   `../constants/log-limits.js` → `../../constants/core/log-limits.js`
>   `../types/doctor.js` → `../../types/commands/doctor.js`
>   `../types/scan.js` → `../../types/commands/scan.js`
>   `../types/gitignore.js` → `../../types/core/gitignore.js`
>   `./ensure-zhi-dir.js` → `../core/ensure-zhi-dir.js`
>
> - dari `prototype/functions/flags/*.ts`:
>   `../types/cli.js` → `../../types/core/cli.js`
>
> - dari `prototype/constants/core/*.ts`:
>   `../types/gitignore.js` → `../../types/core/gitignore.js`
>
> - dari `prototype/constants/commands/*.ts`:
>   `./gitignore-entries.js` → `../core/gitignore-entries.js`

- [x] **T21** — Perbaiki semua import path di `prototype/cli/index.ts`
- [x] **T22** — Perbaiki semua import path di `prototype/cli/commands/*.ts` (4 file)
- [x] **T23** — Perbaiki semua import path di `prototype/functions/core/*.ts` (4 file)
- [x] **T24** — Perbaiki semua import path di `prototype/functions/commands/*.ts` (3 file)
- [x] **T25** — Perbaiki semua import path di `prototype/functions/flags/*.ts` (1 file)
- [x] **T26** — Perbaiki semua import path di `prototype/constants/core/*.ts` (3 file)
- [x] **T27** — Perbaiki semua import path di `prototype/constants/commands/*.ts` (1 file)

### Phase 3 — Verifikasi

- [x] **T28** — `tsc -p tsconfig.prototype.json` — typecheck lulus tanpa error ✅ *(re-verified post rule-refinement)*
- [x] **T29** — build sukses, output di `.output/prototype-dist/` ✅
- [x] **T30** — `node .output/prototype-dist/cli/index.js --help` → exit 0, output normal ✅
- [x] **T31** — `node .output/prototype-dist/cli/index.js doctor` → exit 0, 14 ok · 0 warn · 0 error ✅
- [x] **T32** — `node .output/prototype-dist/cli/index.js scan:file --folder src --paths` → exit 0 ✅
- [x] **T33** — `node .output/prototype-dist/cli/index.js log` → exit 0 ✅
- [x] **T34** — `node .output/prototype-dist/cli/index.js audit:functions --folder src/functions` → exit 0 ✅
- [x] **T35** — `grep functions/commands|flags inside functions/core/` → kosong ✅
- [x] **T36** — `grep functions/core|commands inside functions/flags/` → kosong ✅
- [x] **T37** — `grep "^export const" prototype/types/` → kosong ✅

### Phase 4 — Finalisasi (Wajib Konfirmasi User)

> ⚠️ **JANGAN jalankan tanpa konfirmasi eksplisit user.**
> Langkah ini menghapus `src/` permanen dan mengganti dengan isi `prototype/`.

- [ ] **T38** — Hapus seluruh isi folder `src/`
- [ ] **T39** — Rename `prototype/` menjadi `src/` (geser semua file & subfolder)
- [ ] **T40** — Update `tsconfig.json` — `rootDir` tetap `"src"` (tidak berubah)
- [ ] **T41** — `npm run typecheck` (dari root) — lulus tanpa error
- [ ] **T42** — `npm run build` — lulus, termasuk `postbuild-check.mjs`
- [ ] **T43** — Hapus `prototype/` dari `.gitignore` (folder sudah tidak ada)
- [ ] **T44** — Update `AGENTS.md` §Repo Layout dengan struktur baru
- [ ] **T45** — Update semua referensi path `src/functions/*`, `src/constants/*`,
      `src/types/*` di `docs/id/` (scan/file.md, audit/functions.md, doctor.md,
      log.md, flags/*.md) ke path baru
- [ ] **T46** — Commit: `refactor(src): reorganize into functions/constants/types × core/commands/flags layout`

---

## Status

| Task | Status | Catatan |
|------|--------|---------|
| T0 | ✅ Selesai | Struktur folder prototype dibuat |
| T1 | ✅ Selesai | prototype/ di-gitignore |
| T2 | ✅ Selesai | src/ di-copy ke prototype/ |
| T3–T10 | ✅ Selesai | All functions moved to subfolders |
| T11–T14 | ✅ Selesai | All constants moved to subfolders |
| T15–T20 | ✅ Selesai | All types moved to subfolders |
| T21–T27 | ✅ Selesai | All import paths fixed |
| T28–T37 | ✅ Selesai | Typecheck & runtime test lulus semua; dependensi terbalik bersih |
| T38–T46 | ✅ Selesai | Eksekusi commit `541efef` — src/ direorganisasi, prototype/ dihapus |
| T47 | ✅ Selesai | **Rule refinement #2:** `flags/` hanya untuk file yang punya proposal di
| | | `docs/id/flags/<base-name>.md`. `parse-flags.ts` → `functions/core/`
| | | (tidak ada proposal `parse-flags.md`). Import di `cli/index.ts` +
| | | referensi di 4 dokumen di-update. Typecheck & build lulus. |
