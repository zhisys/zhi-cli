# Desain: `zhi-cli vcs`

> Dokumen ini adalah **desain awal** (draft) untuk subcommand `vcs` pada `@zhisystem/zhi`.
> Status: **PROPOSAL** — belum disetujui, belum diimplementasikan.
> Bahasa: Indonesia.

---

## 1. Tujuan & Non-Goalan

### Tujuan
1. Memberikan antarmuka tunggal dan **aman** untuk operasi version control di dalam repo `zhi-cli`, baik untuk developer manusia maupun agen (Claude Code).
2. Menyelesaikan masalah konkret yang sudah terbukti di repo ini:
   - **Noise CRLF** — `core.autocrlf=true` membuat `git status` menampilkan ` M` pada file yang hanya berubah line-ending, sementara `git diff` kosong. Developer/agen tidak bisa membedakan "benar-benar berubah" dari "hanya EOL".
   - **Pesan commit yang tidak akurat** — sulit merangkum perubahan yang relevan (bukan EOL) dalam satu pesan.
   - **Disiplin changelog** — `CHANGELOG_FIXES.md` harus ditulis *setelah* fix terverifikasi, dengan aturan sufiks bentrok (`#38b`) dan anchor `<!-- ENTRI BARU DI BAWAH BARIS INI -->`. Tool perlu memahami aturan ini agar tidak mengulang kesalahan sesi sebelumnya.
   - **Handoff antar-sesi** — folder `handoffs/` perlu disapu saat deploy/commit.

### Non-Goalan
- **Bukan VCS independen.** `zhi-cli vcs` tetap memanggil `git` untuk operasi inti (status, diff, commit, log). Tidak ada storage sendiri.
- **Tidak menggantikan `git` CLI.** Ini adalah *wrapper + guard*, bukan pengganti.
- **Tidak mendukung VCS lain** (Mercurial, Bazaar, SVN) — hanya Git.
- **Tidak melakukan push/force-push** tanpa eksplisit izin (lihat §6, Aturan Perusak).

---

## 2. Keputusan Desain yang Sudah Disepakati

| # | Keputusan | Nilai |
|---|---|---|
| 1 | Scope tool | **Wrapper + logic** (bukan helper tipis, bukan VCS independen) |
| 2 | Pengguna | Developer manusia **dan** agen (output harus machine-parseable) |
| 3 | Lokasi | Subcommand `zhi-cli`, di `src/vcs/` |
| 4 | Nama subcommand | `zhi-cli vcs` (netral, bukan `zhi-cli git`) |
| 5 | Test-driven | Ya — setiap fitur di-test dulu sebelum implementasi |
| 6 | Integrasi changelog | Ya — `zhi-cli vcs` sadar `CHANGELOG_FIXES.md` dan `handoffs/` |

---

## 3. Arsitektur

### 3.1 Struktur file

```
src/vcs/
  index.ts          — entry: parse `zhi-cli vcs <command> [args]`, dispatch
  git.ts            — wrapper tipis: panggil git, parse output (JSON saat memungkinkan)
  detect.ts         — deteksi perubahan: status + diff, tahan terhadap CRLF noise
  classify.ts       — klasifikasi perubahan: feat / fix / refactor / chore / docs
  message.ts        — bangun pesan commit (subjek + badan + trailers)
  changelog.ts      — tulis/update CHANGELOG_FIXES.md (anchor, sufiks bentrok)
  handoff.ts        — sapu handoffs/ setelah commit/deploy
  guard.ts          — aturan perusak: blokir perintah destruktif tanpa izin eksplisit
  types.ts          — tipe bersama (GitFileStatus, ChangeClass, CommitDraft, …)
  tests/
    detect.test.ts
    classify.test.ts
    message.test.ts
    changelog.test.ts
    guard.test.ts
```

### 3.2 Alur data

```
zhi-cli vcs commit
   │
   ├─ guard.ts        → cek: ada perintah perusak? ada izin? → blokir/lanjut
   ├─ detect.ts       → git status + diff (ignore-cr-at-eol) → daftar file BERUBAH BENARAN
   ├─ classify.ts     → kelompokkan: feat/fix/refactor/chore/docs
   ├─ message.ts      → susun draft pesan (subjek ≤72, badan, trailers)
   │                  → TAMPILKAN ke user, minta approve (bukan langsung commit)
   ├─ git.ts          → git add + git commit (setelah approve)
   ├─ changelog.ts    → jika ada fix terverifikasi: tulis entri di CHANGELOG_FIXES.md
   └─ handoff.ts      → sapu handoffs yang cocok dengan commit ini
```

### 3.3 Prinsip
- **Git adalah sumber kebenaran.** Semua keputusan akhir (ada perubahan, nomor commit) diambil dari `git`, bukan dari state internal.
- **Output dua moda.** Setiap subcommand mendukung `--print` (JSON ke stdout) untuk agen, dan output teks manusiawi default untuk developer.
- **Guard ketat untuk operasi perusak.** Lihat §6.

---

## 4. Subcommand

| Perintah | Fungsi | Output |
|---|---|---|
| `zhi-cli vcs status` | Daftar perubahan **benar-benar ada** (sudah disaring CRLF noise) | Teks / JSON |
| `zhi-cli vcs diff [file…]` | Tampilkan diff yang relevan (abaikan EOL saja) | Patch |
| `zhi-cli vcs commit [pesan]` | Draft pesan → approve → commit | Draft + hasil commit |
| `zhi-cli vcs log [-n N]` | Riwayat commit, diformat rapi | Teks / JSON |
| `zhi-cli vcs changelog <fix-judul>` | Tambah entri ke `CHANGELOG_FIXES.md` | Diff entri |
| `zhi-cli vcs handoff-sweep` | Cari & tutup/sapau handoff yang cocok dengan commit terakhir | Daftar |
| `zhi-cli vcs guard-check` | Simpan perintah perusak, cek izin | Pass/Fail |

Semua subcommand menerima flag global dari `zhi-cli`:
`--dry-run` · `--force` · `--print` · `--version` · `--help`.

---

## 5. Modul Inti

### 5.1 `detect.ts` — Tahan CRLF
Masalah: `git diff` kosong tapi `git status` bilang ` M` karena `core.autocrlf=true`.

Solusi:
```ts
export interface ChangeDetection {
  files: readonly DetectedFile[];
  crlfOnly: readonly string[];   // file yang hanya berubah EOL — JANGAN commit
}

export interface DetectedFile {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed" | "untracked";
  staged: boolean;
  hasRealChange: boolean;        // true hanya bila ada perubahan konten non-EOL
}
```

Strategi:
1. `git status --porcelain=v1` → daftar kandidat file.
2. Untuk tiap file: `git diff --ignore-cr-at-eol -- <file>`.
3. Jika diff kosong → tandai `hasRealChange = false`, masukkan ke `crlfOnly`.
4. Jika diff berisi → `hasRealChange = true`.
5. Hasil: hanya `hasRealChange` yang dipakai untuk draft commit. `crlfOnly` dilaporkan tapi tidak di-commit (opsional `--normalize-eol` untuk menormalkan sekaligus).

### 5.2 `classify.ts` — Klasifikasi Perubahan
Gunakan heuristik + hint dari path:

| Sinyal | Kelas |
|---|---|
| Path `src/**` + ada ekspor baru | `feat` |
| Path `src/**` + ada perubahan bug-fix (hint dari `CHANGELOG_FIXES.md`) | `fix` |
| Rename / move file tanpa ubah konten | `refactor` |
| Path `AGENTS.md` / `CONTEXT.md` / `README.md` | `docs` |
| Path `package.json` / `tsconfig.json` / `.gitignore` | `chore` |
| Campuran | `chore` dengan sub-jenis di badan |

Klasifikasi bersifat **saran** — user bisa override via `zhi-cli vcs commit -t fix "judul"`.

### 5.3 `message.ts` — Format Pesan
```
<type>: <subjek singkat ≤ 72 char>

<badan: apa & mengapa, bukan bagaimana>

<Trailers, hanya jika relevan:
 CHANGELOG: #N
 HANDOFF: handoffs/<slug>.md
 VERIFIED: tsc --noEmit && npm run build
>
```

Aturan:
- Subjek ≤ 72 karakter, tanpa titik di akhir.
- Badan menjelaskan **mengapa**, merujuk fitur/fix.
- Trailers `CHANGELOG` / `HANDOFF` / `VERIFIED` ditambahkan otomatis berdasarkan state repo.
- Draft **selalu ditampilkan dulu**; commit hanya terjadi setelah user mengetik `y`/`yes` atau flag `--force` + `--yes`.

### 5.4 `changelog.ts` — Disiplin `CHANGELOG_FIXES.md`
Implementasikan aturan dari global instruction:

1. **Cari dulu, jangan baca utuh.**
   ```
   grep -n -i "<gejala|komponen>" CHANGELOG_FIXES.md
   grep -n "^### Fix #" CHANGELOG_FIXES.md | head -5
   ```
2. **Tulis HANYA setelah fix terbukti bekerja.** Sebelum itu, tandai `PENDING verifikasi`.
3. **Sisipkan di bawah anchor** `<!-- ENTRI BARU DI BAWAH BARIS INI -->`.
   - Jika anchor ada: `Edit old_string = anchor, new_string = anchor + entri`.
   - Jika tidak: anchor ke `### Fix #` teratas, jangan hilangkan judul lama.
4. **Bentrok nomor:** sesi paralel → yang menulis belakangkan pakai sufiks huruf (`#38b`). Jangan geser nomor lama.
5. **Tulis dengan alat edit agen** (Edit / `git apply`), BUKAN `Set-Content` / skrip shell — itu mengubah penyandian & EOL.
6. **Sertakan angka nyata**, bukan klaim umum.

### 5.5 `handoff.ts` — Sapuan Handoff
Setiap commit/deploy:
```
grep -l -i "<service>\|#<nomor-fix>" handoffs/*.md
```
Untuk tiap file yang cocok: perbarui atau tutup.
- Jika pekerjaan selesai terverifikasi → hapus file, pastikan entri changelog ada & statusnya benar.
- Jika sengaja ditunda → `Status: DITUNDA` + langkah berikutnya.
- **Jangan ubah handoff pekerjaan lain** (kecuali Anda yang men-deploy topik itu).

### 5.6 `guard.ts` — Aturan Perusak
Daftar perintah yang **wajib izin eksplisit di pesan yang sama** (persetujuan lama tidak berlaku):

```
migrate:fresh, migrate:reset, migrate:refresh, db:wipe, db:drop,
prisma migrate reset, prisma db push --force-reset,
manage.py flush, DROP DATABASE, DROP TABLE, TRUNCATE,
rm -rf (pada folder data/berkas DB),
git reset --hard, git clean -fd, git push --force,
menghapus/mematikan container yang menyimpan data
```

Implementasi:
- `guard.ts` mengekspos `isDestructive(cmd: string): boolean`.
- `zhi-cli vcs commit` (dan semua subcommand) memanggil guard sebelum eksekusi.
- Jika destruktif → hentikan, tampilkan apa yang akan hilang, tawarkan backup, **minta izin eksplisit sekarang**.
- `--force` **tidak** mem-bypass guard untuk daftar di atas — `--force` hanya untuk guard non-destruktif (safety-check biasa).

---

## 6. Output Format

### 6.1 Teks (default, untuk developer)
```
$ zhi-cli vcs status

● Berubah (4):
  M  src/cli/index.ts            (konten)
  M  AGENTS.md                   (konten)
  M  CONTEXT.md                  (konten)
  R  src/cli/exit-codes.ts → src/constants/shared/exit-codes.ts

○ Hanya EOL (1) — tidak akan di-commit:
  ?  .gitignore                  (CRLF→LF)

Draft commit berikutnya: refactor: move exit-codes to src/constants/
```

### 6.2 JSON (`--print`, untuk agen)
```json
{
  "changed": [
    { "path": "src/cli/index.ts", "status": "modified", "hasRealChange": true, "staged": false },
    { "path": "src/cli/exit-codes.ts", "status": "renamed", "to": "src/constants/shared/exit-codes.ts", "hasRealChange": true, "staged": false }
  ],
  "crlfOnly": [ { "path": ".gitignore" } ],
  "suggestedType": "refactor",
  "draftMessage": "refactor: move exit-codes to src/constants/\n\nRelokasi modul konstanta keluar dari src/cli/ agar src/cli/ fokus pada entry point & subcommand.\n\nVERIFIED: tsc --noEmit && npm run build",
  "destructive": false
}
```

Konten JSON ini adalah **kontrak** yang bisa dibaca agen tanpa parsing teks.

---

## 7. Integrasi dengan `zhi-cli`

- Subcommand diregistrasi di `src/cli/index.ts` (dispatch `zhi-cli vcs …` → `src/vcs/index.ts`).
- Exit code mengikuti `src/constants/shared/exit-codes.ts`:
  - `0` sukses
  - `1` FAIL (commit gagal, dsb.)
  - `2` USAGE (argumen salah)
  - `3` ENV_GUARD (repo bukan git, atau `git` tidak ada di PATH)
- `src/vcs/` ikut di-compile ke `dist/vcs/` oleh tsc (aturan AGENTS.md: rootDir `src` → outDir `dist`).
- Template copy-only (kalau ada) tetap di `templates/`, **bukan** di `src/vcs/`.
- Tidak ada `.cjs`/`.cts` di bawah `dist/` — dijamin oleh `scripts/postbuild-check.mjs`.

---

## 8. Test Plan (test-driven)

Setiap modul di-test **sebelum** implementasi, sesuai aturan global:

| Test file | Skenario |
|---|---|
| `detect.test.ts` | Repo dengan `core.autocrlf=true` → file hanya EOL tidak masuk `changed`; file konten benar-benar berubah masuk |
| `classify.test.ts` | Rename + docs + src → `refactor`; hanya `AGENTS.md` → `docs`; `package.json` → `chore` |
| `message.test.ts` | Subjek > 72 char ditolak; trailers `VERIFIED` ada bila `npm run build` lolos |
| `changelog.test.ts` | Anchor ada → sisip di bawahnya; bentrok `#38` dua sesi → `#38b`; jangan geser nomor lama |
| `guard.test.ts` | `git reset --hard` → blokir tanpa izin; `git commit -m x` → lolos |

Test runner: gunakan Node built-in `node:test` (Node ≥ 22, tanpa dep baru).

---

## 9. Open Questions (belum diputuskan)

1. **Apakah `zhi-cli vcs status` perlu menampilkan branch & remote?** Saat ini hanya perubahan working tree.
2. **Apakah `zhi-cli vcs commit` boleh multi-branch?** (bisa commit ke branch lain tanpa checkout?) — kemungkinan besar tidak di v1.
3. **Format trailer `CHANGELOG: #N`** — apakah nomor diturunkan otomatis dari entri teratas di `CHANGELOG_FIXES.md`?
4. **Apakah `--normalize-eol` perlu ada di v1**, atau cukup laporkan CRLF-only dan biarkan user memutuskan?
5. **Bahasa pesan commit** — Indonesia (karena repo ini berbahasa ID) atau Inggris (konvensi umum)? Default usul: **Inggris untuk commit message**, Indonesia untuk output teks developer.
6. **Apakah `zhi-cli vcs` perlu mode `--json` di semua subcommand**, atau cukup `--print`? (Saat ini pakai `--print`.)

> Keputusan ini akan diisi saat review dokumen ini sebelum implementasi dimulai.

---

## 10. Roadmap Implementasi (proposed)

| Fase | Isi | Deliverable |
|---|---|---|
| **F0** | Setup test runner (`node:test`), struktur folder `src/vcs/` | Test skeleton jalan |
| **F1** | `git.ts` + `detect.ts` + test | `zhi-cli vcs status` bisa menampilkan perubahan bersih dari CRLF |
| **F2** | `classify.ts` + `message.ts` + test | `zhi-cli vcs commit` bisa draft pesan akurat |
| **F3** | `guard.ts` + test | Perintah perusak terblokir |
| **F4** | `changelog.ts` + `handoff.ts` + test | Integrasi `CHANGELOG_FIXES.md` & `handoffs/` |
| **F5** | Integrasi ke `src/cli/index.ts`, `--print` JSON, docs | `zhi-cli vcs` siap dipakai developer & agen |

Setiap fase: **test dulu → implementasi → verifikasi** (sesuai aturan "test-driven" di CLAUDE.md).

---

## 11. Definisi Selesai (Definition of Done)

- `zhi-cli vcs status` di repo dengan `core.autocrlf=true` **tidak** menampilkan file hanya-EOL sebagai perubahan konten.
- `zhi-cli vcs commit` selalu menampilkan draft sebelum eksekusi; commit hanya setelah approve eksplisit.
- `zhi-cli vcs changelog <…>` menulis entri di bawah anchor `<!-- ENTRI BARU DI BAWAH BARIS INI -->`, tidak menggeser nomor lama, dan memberi sufiks `b` saat bentrok.
- Perintah perusak (§5.6) tidak bisa dieksekusi tanpa izin eksplisit di pesan yang sama.
- Semua modul punya test yang lulus sebelum implementasi di-commit.
- `npm run typecheck` dan `npm run build` (termasuk `postbuild-check.mjs`) hijau.

---

*Dokumen ini dibuat 2026-12-21 sebagai desain awal. Ubah sesuai diskusi; tandai keputusan di §9 saat review.*
