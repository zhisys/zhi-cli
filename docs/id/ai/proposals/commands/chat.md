# Proposal: `zhi-ai chat` — Sesi Percakapan dengan AI yang Sudah Di-init

> Status: **TERIMPLEMENTASI** (2026-12-25, `src/ai/functions/commands/chat.ts`).
> Migrasi render Markdown ke `dedent` + `@inkkit/ink-markdown` (port ESM resmi
> dari `ink-markdown` Cameron Hunter; paket `ink-markdown` 1.0.4 adalah CJS dan
> gagal `require("ink")` terhadap `ink@8` ESM-TLA) sudah selesai.
> Domain: `zhi-ai` (`src/ai/*`, `@zhisystem/zhi-ai`) — CLI terpisah, **bukan**
> subcommand `zhi-cli ai`.
> Bentuk CLI: `zhi-ai chat` — 1 argumen posisi (`chat`), tanpa subcommand
> nested dan tanpa flag.
> Terkait: `docs/id/ai/proposals/commands/init.md` (penyiapan config & state),
> `docs/id/ai/proposals/commands/test.md` (`llm-echo` — pola call `openai` yang
> sama), `src/cli/functions/shared/uuid.ts` (`createId`).
> Catatan: proposal flag `--text` (`docs/id/ai/proposals/flags/text.md`)
> **dihapus** — flag `text` dihapus dari domain `ai` karena `chat` kini
> berjalan sebagai sesi percakapan, bukan satu prompt lewat flag.

## 1. Konteks & Masalah

`zhi-ai init` menyiapkan repo untuk AI: `.zhi.json` blok `ai.{baseUrl,model}`,
`AI_API_KEY` di `.env`, state `.zhi/ai.json`, dan snapshot
`.output/ai-context.json`. `zhi-ai test` memvalidasi lingkungan itu, termasuk
satu call LLM `llm-echo`.

Setelah lingkungan AI siap, user belum punya cara cepat untuk **bercakap-cakap
multi-turn dengan AI memakai konfigurasi yang sudah di-init** — tanpa membuka
tool lain dan tanpa menyalin ulang `baseUrl`/`model`/`apiKey`. Versi awal
`zhi-ai chat --text "<prompt>"` hanya satu-shot dan tidak menyimpan riwayat.

`zhi-ai chat` kini menjadi **sesi percakapan**:

- user mengetik pesan berulang kali di terminal yang sama;
- setiap giliran mengirim seluruh riwayat percakapan ke LLM;
- percakapan disimpan ke `.zhi/ai-chat-sessions/<uuid>.json`;
- user keluar dengan `/quit` (dipilih lewat `MultiSelect`) atau EOF (`Ctrl+D`).

## 2. Ringkasan

`zhi-ai chat` adalah **REPL percakapan multi-turn**:

1. Validasi argumen: tidak ada flag/argumen yang diterima; argumen apa pun →
   `USAGE` (2).
2. Cek prekondisi: project root, AI sudah di-init, config + key tersedia.
3. Buat sesi baru dengan id dari `createId()` lalu buka `.zhi/ai-chat-sessions/`.
4. Saat stdin TTY, **begitu `zhi-ai chat` masuk**, langsung tampilkan
   `MultiSelect` (`@inkjs/ui`) berisi pilihan `/quit`; memilihnya mengakhiri
   sesi. Bila tidak memilih apa pun, lanjut ke `TextInput` (`@inkjs/ui`) untuk
   menulis pesan (prompt `> `). Autocomplete **tidak** tampil otomatis; ia baru
   muncul saat user mengetik `/` di awal pesan, lalu `TextInput` menampilkan
   saran inline dan daftar perintah terfilter (`/quit`).
5. Setiap input non-kosong:
   - tambahkan pesan `role: "user"` ke sesi;
   - simpan sesi ke `.zhi/ai-chat-sessions/<id>.json`;
   - jalankan `Spinner` (`@inkjs/ui`) tanpa teks label (hanya animasi) saat
     menunggu respons;
   - kirim **seluruh** `messages` sesi ke endpoint OpenAI-compatible via
     `openai` dengan `stream: true`;
   - bila request timeout, coba ulang hingga 3x (total 4 percobaan); error lain tidak di-retry;
   - `spinner` tetap berjalan sampai **seluruh** stream selesai; setelah itu
     stream ditutup dan teks lengkap dinormalisasi dengan `dedent` lalu
     dirender sebagai komponen `<Markdown>` dari `@inkkit/ink-markdown` ke stdout;
   - tambahkan respons assistant ke sesi dan simpan lagi;
   - simpan teks mentah (Markdown) ke sesi; render terminal hanya untuk tampilan.
6. Input `/quit` (dipilih lewat `MultiSelect` atau diketik) atau EOF (`Ctrl+D`)
   mengakhiri loop.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Bentuk CLI? | `zhi-ai chat` — 1 argumen posisi (`chat`), tanpa subcommand nested. Konsisten dengan `zhi-ai <init\|test\|chat> [flags]`. |
| 2 | Apakah `--text` masih ada? | **Tidak** — flag `text` dihapus dari domain `ai` (registry, resolver, matrix, modul, proposal). Input berasal dari stdin sesi. |
| 3 | Mode interaksi? | **Sesi percakapan (REPL)** — input berulang sampai `/quit`/EOF. Bukan satu-shot. |
| 4 | Apakah memanggil LLM? | **Ya** — tiap giliran memanggil `chat.completions.create` via package `openai`. |
| 5 | Apa yang dikirim ke LLM? | **Seluruh riwayat sesi** (`messages` berurutan `user`/`assistant`) — sehingga percakapan benar-benar multi-turn. |
| 6 | Memakai konfigurasi apa? | Yang di-init: `ai.baseUrl` + `ai.model` dari `.zhi.json`, `AI_API_KEY` dari `.env` (via `dotenv`). Sama persis dengan `zhi-ai test`. |
| 7 | Apakah AI harus sudah di-init? | **Ya** — cek `.zhi/ai.json` (marker state init) + `ai.{baseUrl,model}` di `.zhi.json` + `AI_API_KEY` di `.env`. Belum siap → `ENV_GUARD` (3) dengan arahan `zhi-ai init`. |
| 8 | Apakah menyimpan percakapan? | **Ya** — setiap giliran ditulis atomik ke `.zhi/ai-chat-sessions/<uuid>.json`. `.zhi/` sudah gitignored (`GITIGNORE_MANDATORY`), jadi sesi bersifat privat per-project. |
| 9 | Bagaimana id sesi dibuat? | `createId()` di `src/cli/functions/shared/uuid.ts` — UUID v4 via `randomUUID()` (`node:crypto`), lowercase. Satu sesi per pemanggilan `zhi-ai chat`. |
| 10 | Kapan sesi ditulis? | Setiap giliran: setelah pesan user ditambahkan, lalu setelah respons assistant ditambahkan. Tulis via file `.tmp` + `rename` (atomik). |
| 11 | Bagaimana mengakhiri sesi? | Saat stdin TTY, `MultiSelect` (`@inkjs/ui`) langsung tampil begitu command masuk, berisi pilihan `/quit` (Enter tanpa memilih = lanjut menulis pesan); memilih `/quit` mengakhiri sesi. Input `/quit` lewat `TextInput`/`suggestions` dan EOF (`Ctrl+D`) juga mengakhiri. Input kosong diabaikan. Perintah lama `exit`/`quit`/`/exit` tidak lagi dikenali. |
| 12 | Apakah menyuntikkan `.output/ai-context.json` ke prompt? | **Tidak** — sesi murni percakapan. Context injection adalah arah v2. |
| 13 | Flag selain tidak ada? | **Tidak ada flag di v1** — matrix `chat` kosong (`flags: {}`). Argumen/flag apa pun → `USAGE` (2). |
| 14 | Bentuk output? | Respons assistant dirender Markdown → Ink via `@inkkit/ink-markdown` (`<Markdown>{dedent(content)}</Markdown>`) ke stdout per giliran. Prompt interaktif `> ` (Ink `TextInput`) hanya saat stdin TTY. `Spinner` tanpa label ditampilkan saat menunggu respons. Ringkasan `session saved: ...` ke stderr saat sesi berakhir. |
| 15 | Exit code? | `0` sesi selesai tanpa kegagalan LLM · `1` ada call LLM gagal / respons kosong · `2` argumen/flag tak dikenal · `3` env belum siap (no project root, AI belum di-init, config/key hilang). |
| 16 | Tercatat di log? | Ya — auto-append `.zhi/log.json` (mekanisme global). Nilai `AI_API_KEY` tidak pernah dicetak/di-log. |
| 17 | Dependensi baru? | **Ya** — `@inkjs/ui` (`MultiSelect` + `TextInput` + `Spinner`), `ink` (renderer), `react` (runtime komponen; `@types/react` di devDependencies), `dedent` (normalisasi string multi-baris) + `@inkkit/ink-markdown` (komponen `<Markdown>` untuk render Markdown di Ink). `openai`, `dotenv`, `node:readline` (non-TTY), `node:crypto` tetap dipakai. |
| 18 | Indikator saat memuat respons? | **Ya** — `Spinner` dari `@inkjs/ui` tanpa teks label, hanya saat stdin TTY. Spinner berhenti (di-unmount) hanya setelah **seluruh** stream response selesai (atau error). |
| 19 | Bila request timeout? | **Retry hingga 3x** (total 4 percobaan, tiap percobaan dibatasi `AI_CHAT_TIMEOUT_MS`). Hanya timeout yang di-retry; error lain langsung `FAIL` (1). Indikator loading tetap tampil selama retry. |
| 20 | Mengapa `@inkjs/ui`? | Komponen React/Ink memberi UI terminal interaktif tanpa menulis ulang loop input/render: `MultiSelect` tampil di awal masuk sebagai pilihan `/quit`; `TextInput` menangani input dengan `suggestions` untuk autocomplete; `Spinner` menggantikan tulis/hapus indikator manual. `node:readline` tetap dipakai untuk mode non-TTY. |
| 21 | Bagaimana respons ditampilkan? | **Dirender Markdown** dengan komponen `<Markdown>` dari `@inkkit/ink-markdown` setelah `dedent(content)`, dicetak ke stdout setelah stream selesai. Sesi menyimpan teks mentah Markdown, bukan hasil render. |
| 22 | Apakah respons di-stream? | **Ya** — `chat.completions.create({ stream: true })`; chunk dikumpulkan sampai selesai, baru dirender & dicetak. Streaming token-per-token ke terminal belum dilakukan di v1. |
| 23 | Autocomplete perintah? | **Ya** — hanya saat user mengetik `/` di awal pesan (TTY), `TextInput` (`@inkjs/ui`) menampilkan saran inline (`suggestions: ["/quit"]`) dan daftar perintah terfilter di bawah input. Tidak tampil saat command baru masuk — yang tampil lebih dulu adalah `MultiSelect`. Menekan Enter menerima saran/submit; Escape menutup saran dan mengirim teks apa adanya (mis. `/` menjadi teks biasa). Non-TTY: tidak ada autocomplete. |

## 4. Alur Eksekusi

```
zhi-ai chat
        │
        ├─ parse argumen
        │    └─ ada argumen/flag apa pun       → USAGE (2)
        │
        ├─ findProjectRoot(cwd)
        │    └─ tidak ditemukan                → ENV_GUARD (3)
        │
        ├─ cek marker init .zhi/ai.json
        │    └─ tidak ada                      → ENV_GUARD (3)
        │         arahan: jalankan `zhi-ai init`
        │
        ├─ load .env (dotenv, quiet)
        │    └─ AI_API_KEY absen/kosong        → ENV_GUARD (3)
        │
        ├─ baca .zhi.json → ai.{baseUrl,model}
        │    └─ blok/field kosong              → ENV_GUARD (3)
        │
        ├─ ensureZhiDir → .zhi/
        ├─ session = { id: createId(), model, createdAt, updatedAt, messages: [] }
        ├─ new OpenAI({ baseURL, apiKey, timeout, maxRetries: 0 })
        │
        └─ loop sesi:
             ├─ TTY: langsung MultiSelect([{ value: "/quit" }]) di awal masuk → dipilih → break
             ├─ baca input dari stdin (readline saat non-TTY; TextInput + prompt `> ` saat TTY)
             │    └─ input diawali "/" (TTY) → saran inline + daftar perintah terfilter (mis. /quit)
             ├─ input kosong                   → skip
             ├─ "/quit" (case-insensitive)     → break
             │
             ├─ append { role: "user", content, ts }
             ├─ tulis .zhi/ai-chat-sessions/<id>.json (atomic)
             │
             ├─ Spinner @inkjs/ui (TTY, tanpa label)
             │
             ├─ attempt = 0; maxAttempts = 1 + AI_CHAT_TIMEOUT_RETRIES (4)
             ├─ loop selama attempt < maxAttempts:
             │    ├─ attempt += 1
             │    ├─ stream = chat.completions.create({
             │    │      model,
             │    │      messages: seluruh riwayat sesi,
             │    │      stream: true,
             │    │  })
             │    ├─ for await (chunk of stream) → kumpulkan delta.content
             │    ├─ sukses (stream selesai)          → break
             │    ├─ timeout & attempt < maxAttempts   → lanjut (retry)
             │    └─ timeout habis / error lain        → stderr + exit FAIL (1), lanjut loop
             │
             ├─ unmount Spinner (setelah seluruh stream selesai)
             │
             ├─ content = gabungan delta.content
             │    ├─ kosong                     → stderr + exit FAIL (1), lanjut loop
             │
             ├─ append { role: "assistant", content, ts }
             ├─ tulis .zhi/ai-chat-sessions/<id>.json (atomic)
             └─ cetak `<Markdown>{dedent(content)}</Markdown>` via Ink ke stdout

        └─ selesai → stderr `session saved: ...` → exit code (0 / 1)
```

**Prekondisi "AI sudah di-init"** dicek berlapis agar pesannya jelas:

| Kondisi | Pesan (stderr) | Exit |
|---|---|---|
| No project root | `[zhi-ai] no project root found` | 3 |
| `.zhi/ai.json` tidak ada | `[zhi-ai chat] AI not initialized — run \`zhi-ai init\` first` | 3 |
| `AI_API_KEY` absen/kosong | `[zhi-ai chat] AI_API_KEY missing in .env — run \`zhi-ai init\`` | 3 |
| `ai.baseUrl`/`ai.model` kosong | `[zhi-ai chat] ai config missing in .zhi.json — run \`zhi-ai init\` first` | 3 |
| Argumen/flag tak dikenal | `[zhi-ai chat] Unknown option(s): <args>` + usage | 2 |
| Call LLM error / stream error (setelah retry timeout habis) | `[zhi-ai chat] LLM request failed: <reason>` (tanpa key) | 1 |
| Respons kosong | `[zhi-ai chat] empty response from <model>` | 1 |

Urutan cek: argumen → project root → marker `.zhi/ai.json` →
`.env`/`AI_API_KEY` → `.zhi.json` `ai.{baseUrl,model}`.

## 5. Format Sesi

### 5.1 Lokasi & penamaan

```
.zhi/ai-chat-sessions/<uuid>.json
```

- `<uuid>` = hasil `createId()` (`src/cli/functions/shared/uuid.ts`).
- Satu file per sesi; tidak ada file sesi yang ditimpa sesi lain.
- `.zhi/` sudah masuk `GITIGNORE_MANDATORY` → sesi tidak ikut commit.

### 5.2 Struktur dokumen

```json
{
  "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "model": "gpt-4o-mini",
  "createdAt": "2026-12-25T04:00:00.000Z",
  "updatedAt": "2026-12-25T04:00:12.000Z",
  "messages": [
    {
      "role": "user",
      "content": "Apa itu ESM di Node.js?",
      "ts": "2026-12-25T04:00:00.000Z"
    },
    {
      "role": "assistant",
      "content": "ESM adalah format modul standar JavaScript...",
      "ts": "2026-12-25T04:00:02.000Z"
    }
  ]
}
```

```ts
export type AiChatRole = "user" | "assistant";

export interface AiChatMessage {
  readonly role: AiChatRole;
  readonly content: string;
  readonly ts: string;
}

export interface AiChatSession {
  readonly id: string;
  readonly model: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly AiChatMessage[];
}
```

### 5.3 Penulisan atomik

Setiap giliran menulis ke file sementara `${id}.json.tmp` lalu `rename` ke
`${id}.json`. Rename atomik di NTFS/ext4 mencegah file setengah-tulis bila
proses berhenti di tengah.

## 6. Bentuk Output

### 6.1 stdout (sukses, TTY)

```
$ zhi-ai chat
Session — space selects /quit, Enter continues to write a message
❯ /quit
> Apa itu ESM di Node.js?
⠋
ESM (ECMAScript Modules) adalah format modul standar JavaScript...
> Berikan contoh singkat.
⠙
Contoh: import fs from "node:fs";
> /quit
[zhi-ai chat] session saved: .zhi/ai-chat-sessions/0f8fad5b-d9cb-469f-a165-70867728950e.json
```

Prompt `> ` hanya ditampilkan saat `stdin` TTY. Saat input dipipe (non-TTY),
prompt tidak ditulis ke stdout agar output tetap bersih — hanya respons
assistant yang dicetak.

Spinner tidak menampilkan label teks; respons baru dicetak setelah seluruh
stream selesai dan dirender Markdown lewat komponen Ink.

### 6.2 stderr (error)

```
$ zhi-ai chat --text "halo"
[zhi-ai chat] Unknown option(s): --text
  Usage: zhi-ai chat
```

### 6.3 Ringkasan sesi

Di akhir loop, bila setidaknya satu giliran tersimpan, stderr menampilkan:

```
[zhi-ai chat] session saved: .zhi/ai-chat-sessions/<uuid>.json
```

### 6.4 Spinner loading

Selama menunggu respons LLM, `zhi-ai chat` merender komponen `Spinner` dari
`@inkjs/ui` **tanpa teks label** — hanya animasi. Spinner hanya dijalankan saat
`stdin` TTY dan dihentikan dengan `unmount()` **hanya setelah seluruh stream
response selesai** (atau gagal) — bukan saat chunk pertama datang. Saat input
dipipe (non-TTY), spinner tidak dijalankan agar stderr bersih.

### 6.5 Retry saat timeout

Bila satu request ke LLM melewati `AI_CHAT_TIMEOUT_MS` (30s), `zhi-ai chat`
mencoba ulang hingga **3x** (`AI_CHAT_TIMEOUT_RETRIES = 3`) — total maksimal
4 percobaan. Retry terjadi langsung tanpa jeda (backoff belum ada), dan
`spinner` tetap berjalan selama seluruh percobaan.

Hanya error timeout yang di-retry. Error lain (mis. HTTP 4xx/5xx, koneksi
ditolak, stream putus di tengah) langsung gagal tanpa retry. Bila seluruh
percobaan timeout, stderr menampilkan
`[zhi-ai chat] LLM request failed: <reason>` dan sesi lanjut ke input
berikutnya. Bila stream gagal di tengah, chunk yang sudah terkumpul tidak
disimpan sebagai jawaban assistant.

### 6.6 Streaming & render Markdown

Request memakai `stream: true`; handler membaca event stream `openai` dengan
`for await` dan menggabungkan `delta.content` menjadi teks Markdown lengkap.
Setelah stream selesai:

- teks mentah (Markdown) disimpan ke sesi sebagai `content` assistant;
- teks dinormalisasi dengan `dedent(content)` agar indentasi multi-baris rapi;
- teks dirender sebagai komponen `<Markdown>` dari `@inkkit/ink-markdown` (di atas
  renderer Ink via `renderToString`) lalu dicetak ke stdout;
- `spinner` dihentikan tepat sebelum hasil render dicetak.

Di v1 output tetap muncul utuh per giliran (bukan token-per-token); render
per-chunk dinunda karena Markdown harus utuh agar tabel/heading tidak rusak.
Mode non-TTY menulis teks mentah tanpa warna/format terminal.

## 7. Integrasi & Dependensi

- **Konfigurasi** — sama dengan `zhi-ai test` (`test.md` §4.2):
  - `.zhi.json` → `ai.baseUrl`, `ai.model` (metadata, committed).
  - `.env` → `AI_API_KEY` (rahasia, gitignored, dibaca via `dotenv`).
  - `.zhi/ai.json` → marker state yang ditulis `zhi-ai init`.
- **SDK** — `openai` (`new OpenAI({ baseURL: ai.baseUrl, apiKey, timeout, maxRetries: 0 })`),
  kompatibel dengan endpoint OpenAI-compatible apa pun via `baseURL`; call
  memakai `stream: true`.
- **UI terminal** — `@inkjs/ui` (`Spinner` + `MultiSelect` + `TextInput`) di
  atas `ink` + `react` untuk indikator loading, pilihan `/quit`, dan daftar
  perintah (`suggestions` + daftar terfilter) saat user mengetik `/` di awal
  pesan. Ketiganya aktif hanya saat `stdin` TTY; mode non-TTY memakai
  `node:readline`.
- **Render Markdown** — komponen `<Markdown>` dari `@inkkit/ink-markdown` merender
  respons Markdown di Ink untuk stdout; `dedent` menormalkan string
  multi-baris sebelum dirender; sesi tetap menyimpan Markdown mentah.
- **Modul bersama** — memakai `ExitCode`, `findProjectRoot`, `ensureZhiDir`,
  `createId` dari `src/cli/*`; tidak menduplikasi.
- **UUID** — `createId()` di `src/cli/functions/shared/uuid.ts` membungkus
  `randomUUID()` dari `node:crypto`.
- **Timeout & retry** — `AI_CHAT_TIMEOUT_MS` (30s) per percobaan; timeout
  di-retry hingga `AI_CHAT_TIMEOUT_RETRIES` (3x, total 4 percobaan) di
  handler `chat`, SDK tetap `maxRetries: 0` agar retry hanya terjadi di satu
  tempat dan tidak berlipat dengan retry bawaan SDK.
- **Keamanan** — `AI_API_KEY` tidak pernah muncul di stdout, stderr, pesan
  error, `.zhi/log.json`, `.output/*`, atau file sesi; pesan error hanya
  menyertakan alasan singkat (mis. status HTTP) dari SDK.

## 8. Definition of Done

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-ai chat` membuka sesi dan menerima input berulang dari stdin | input 2 giliran → 2 respons assistant, exit 0 |
| 2 | Setiap giliran ditulis ke `.zhi/ai-chat-sessions/<uuid>.json` | file sesi ada, `messages[]` berisi pasangan `user`/`assistant` |
| 3 | Giliran berikutnya mengirim **seluruh** riwayat sesi ke LLM | `messages` call ke-2 memuat pesan user/assistant giliran ke-1 |
| 4 | File sesi memakai id dari `createId()` (UUID v4) | nama file cocok pola UUID; `id` di dalam JSON sama dengan nama file |
| 5 | `MultiSelect` pilihan `/quit` atau input `/quit` mengakhiri sesi | memilih `/quit` → proses berhenti + `session saved: ...`, exit 0 |
| 6 | Input kosong diabaikan, tidak menghasilkan call LLM atau pesan sesi | `messages[]` tidak bertambah |
| 7 | `zhi-ai chat --text "halo"` atau flag lain → exit 2 (`USAGE`) | exit 2 + usage |
| 8 | AI belum di-init (`.zhi/ai.json` tak ada) → exit 3 (`ENV_GUARD`) | exit 3 |
| 9 | `AI_API_KEY` tidak ada / kosong → exit 3 (`ENV_GUARD`) | exit 3 |
| 10 | `ai.baseUrl`/`ai.model` kosong/tak ada di `.zhi.json` → exit 3 (`ENV_GUARD`) | exit 3 |
| 11 | Error API atau respons kosong → stderr + exit 1 (`FAIL`); `AI_API_KEY` tidak pernah dicetak | exit 1, grep key di output → kosong |
| 12 | Flag `text` tidak lagi ada di registry domain `ai` maupun `cli` | `AI_IMPLEMENTED_FLAGS`/`AI_VALUE_FLAGS` tanpa `text`; modul `*/flags/text.ts` & proposal `flags/text.md` sudah dihapus |
| 13 | Dependensi AI: `openai` + `dotenv` + `@inkjs/ui` + `ink` + `react` + `dedent` + `@inkkit/ink-markdown` (UI/render, bukan LLM SDK; `@types/react` dev) | `zhi-ai test` check `no-llm-dep` pass |
| 14 | `tsc --noEmit` + `npm run build` hijau | build output |
| 15 | Saat menunggu respons LLM, `spinner` tanpa label berjalan (TTY) dan baru berhenti setelah seluruh stream selesai | indikator spinner tampil selama stream; tidak ada di output final / non-TTY |
| 16 | Request yang timeout di-retry hingga 3x (total 4 percobaan); error non-timeout tidak di-retry | endpoint lambat/timeout → 4 call tercatat; HTTP 500 → 1 call lalu exit 1 |
| 17 | Respons di-stream (`stream: true`) dan dirender Markdown → Ink via `dedent` + `@inkkit/ink-markdown` | mock SSE stream → teks utuh tersimpan di sesi + output Ink; non-TTY tanpa ANSI |
| 18 | Saat TTY baru masuk, `MultiSelect` langsung tampil; autocomplete (`TextInput` `suggestions` + daftar terfilter) baru muncul saat user mengetik `/` di awal pesan | masuk `zhi-ai chat` → `MultiSelect` tampil tanpa autocomplete; ketik `/` → saran inline + daftar perintah tampil; ketik filter → daftar tersaring; pilih `/quit` → sesi berakhir; Esc → saran tutup dan teks dikirim apa adanya |

## 9. Keterbatasan v1

- **Satu sesi per pemanggilan** — belum ada flag untuk melanjutkan sesi lama
  (`--session <id>` / `--resume`) atau menampilkan daftar sesi.
- **Tidak ada context repo** — `.output/ai-context.json` tidak disuntikkan;
  hanya riwayat percakapan yang dikirim.
- **Riwayat tumbuh tanpa batas** — seluruh `messages` dikirim ke LLM; belum
  ada pemangkasan otomatis / ringkasan.
- **Tidak ada override** — model/baseUrl selalu dari `.zhi.json`; tidak ada
  `--model`/`--provider`/`--base-url`.
- **Satu baris satu pesan** — input multi-baris belum didukung.
- **Streaming belum token-per-token** — request `stream: true`, tetapi respons
  dirender & dicetak utuh setelah stream selesai (render per-chunk menunggu v2).

## 10. Arah v2

- **Resume sesi** — `--session <id>` / `--continue` untuk melanjutkan file
  `.zhi/ai-chat-sessions/<id>.json` yang sudah ada.
- **Daftar sesi** — perintah untuk melihat riwayat sesi yang tersimpan.
- **Context injection** — sertakan ringkasan `.output/ai-context.json`
  sebagai system prompt atau pesan tambahan.
- **Streaming token-per-token** — render Markdown inkremental selama stream.
- **Override config** — `--model`, `--base-url`, `--temperature`, `--max-tokens`.
- **Manajemen riwayat** — batas token/ringkasan agar percakapan panjang tetap
  dalam context window.

## 11. File & Modul

| File | Peran |
|---|---|
| `src/ai/functions/commands/chat.ts` | Handler `chatHandle(argv)` — loop sesi, panggil LLM, simpan sesi. |
| `src/ai/constants/commands/chat.ts` | Konstanta `chat` (timeout, jumlah retry timeout, nama folder sesi, prompt, perintah keluar `/quit`, pilihan `MultiSelect` & `suggestions` `TextInput`). |
| `src/ai/types/commands/chat.ts` | `AiChatRole`, `AiChatMessage`, `AiChatSession`. |
| `src/ai/constants/shared/command-flag-matrix.ts` | Entry `chat`: deskripsi sesi interaktif, `flags: {}` (tanpa flag). |
| `src/cli/functions/shared/uuid.ts` | `createId()` — UUID v4 via `node:crypto`. |
| `src/ai/constants/shared/flags.ts` | `text` dihapus dari `AI_IMPLEMENTED_FLAGS` / `AI_VALUE_FLAGS`. |
| `src/cli/constants/shared/flags.ts`, `src/cli/functions/shared/resolvers.ts` | `text` dihapus dari registry & default resolver. |
| `src/ai/{constants,functions,types}/flags/text.ts`, `docs/id/ai/proposals/flags/text.md` | **Dihapus** — flag `text` tidak lagi dipakai. |
