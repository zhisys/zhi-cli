# Proposal: `zhi-ai chat` — Sesi Percakapan dengan AI yang Sudah Di-init

> Status: **TERIMPLEMENTASI** (2026-12-25, `src/ai/functions/commands/chat.ts`).
> Migrasi render Markdown ke `dedent` + `@inkkit/ink-markdown` (port ESM resmi
> dari `ink-markdown` Cameron Hunter; paket `ink-markdown` 1.0.4 adalah CJS dan
> gagal `require("ink")` terhadap `ink@8` ESM-TLA) sudah selesai.
> Catatan: perubahan terbaru — input user memakai `TextInput` dan dirender
> `<Markdown>`, serta dukungan role `system`, `developer`, `tool` (slash
> command `/system`, `/developer`, `/tool`), tool-calling allowlist
> (`curl *`, `node *`), dan wizard `system` otomatis (konfirmasi → `Select`
> referensi/manual → generate `content`), serta **slash command popup** yang
> membaca keyboard di level raw mode `stdin` (`useInput` Ink: `/`,
> `upArrow`/`downArrow`, `Enter`), dan **layout layar penuh**: input selalu
> terkunci (fixed) di bagian bawah terminal sementara riwayat pesan/output
> berada di atasnya. Saat masuk, terminal dibersihkan dari riwayat perintah
> sebelumnya dan beralih ke **mode fokus/fullscreen** lewat **Alternate Screen
> Buffer** (`\x1b[?1049h` oleh Ink `alternateScreen: true`; keluar via
> `\x1b[?1049l`), lalu buffer terminal utama dipulihkan utuh saat sesi
> selesai — masih **PENDING implementasi**.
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
- percakapan dapat memuat role `system`, `developer`, `user`, `assistant`,
  `tool`;
- AI dapat meminta eksekusi tool allowlist (`curl *` untuk URL/link,
  `node *` untuk baca/tulis file) lewat OpenAI function calling, dengan
  konfirmasi user;
- bila sesi belum punya pesan `role: "system"` dan user mengirim pesan
  pertama, CLI menanyakan apakah pesan sudah sesuai (konfirmasi `Select`),
  lalu menampilkan `Select` daftar referensi + opsi manual untuk menghasilkan
  `content` role `system`;
- saat user mengetik `/` di awal pesan, muncul slash command popup yang
  dapat dinavigasi dengan `upArrow`/`downArrow` dan dipilih dengan `Enter`;
- saat TTY, input tetap terkunci (fixed) di bagian bawah terminal, sedangkan
  riwayat pesan/output bergulir di atasnya;
- saat TTY, terminal masuk ke mode fokus/fullscreen **Alternate Screen Buffer**
  sehingga layar bersih dari riwayat perintah sebelumnya (riwayat shell tetap
  utuh dan muncul lagi setelah `/quit`); terminal utama tidak menampilkan
  output `chat` selama sesi;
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
   menulis pesan (prompt `> `). Pada TTY, seluruh sesi dirender dalam satu
   aplikasi Ink layar penuh (`alternateScreen: true`): region riwayat
   pesan/output berada di atas dan region input selalu terkunci (fixed) di
   bagian bawah terminal. `alternateScreen: true` membuat Ink menulis
   `\x1b[?1049h` (enter alternate screen) sehingga **layar bersih dari riwayat
   perintah sebelumnya**; saat sesi selesai Ink menulis `\x1b[?1049l` dan
   terminal utama dipulihkan. **Slash command popup tidak tampil otomatis**; ia
   baru muncul saat user mengetik `/` di awal pesan. Input keyboard dibaca di
   level raw mode `stdin` (`setRawMode(true)` via `useInput` Ink): popup
   menampilkan daftar perintah terfilter (`/system`, `/developer`, `/tool`,
   `/quit`), `upArrow`/`downArrow` memindahkan highlight, dan `Enter` memilih
   command.
5. Setiap input:
   - `/quit` (case-insensitive) → akhiri sesi;
   - `/system <teks>` → tambah pesan `role: "system"`, simpan sesi, **tidak**
     memanggil LLM;
   - `/developer <teks>` → tambah pesan `role: "developer"`, simpan sesi,
     **tidak** memanggil LLM;
   - `/tool <tool_call_id> <teks>` → tambah pesan `role: "tool"` dengan
     `toolCallId`, simpan sesi, **tidak** memanggil LLM;
   - command role tanpa argumen yang cukup → stderr usage, sesi tidak berubah;
   - input kosong → diabaikan;
   - input non-kosong yang bukan command dikenal → diproses sebagai pesan
     `user`.
6. **Wizard `system`** (hanya bila `session.messages` belum memuat
   `role: "system"` dan user mengirim pesan `user` pertama):
   - tampilkan konfirmasi (`Select`, `@inkjs/ui`) apakah pesan/konteks user
     sudah sesuai — mis. user mengetik `frontend`, tanya
     `"Apakah pesan ini sudah sesuai? (frontend)"` dengan pilihan `Ya` /
     `Belum`;
   - bila `Ya` → lewati wizard, pesan `user` langsung diproses;
   - bila `Belum` → tampilkan `Select` (`@inkjs/ui`) berisi daftar referensi
     (mis. `frontend`, `backend`, `fullstack`, `devops`, `data`, `mobile`)
     ditambah opsi `Manual…` untuk mengetik sendiri;
   - memilih referensi → susun `content` system dari template referensi
     + pesan user (mis. `"Kamu adalah asisten frontend. Fokus pada ..."`);
   - memilih `Manual…` → buka `TextInput` (`@inkjs/ui`) untuk menulis
     `content` system bebas; hasilnya dikirim balik sebagai
     `role: "system"` dan **tidak** memicu call LLM;
   - `content` system yang dihasilkan ditampilkan ulang (`<Markdown>`) lalu
     ditambahkan ke sesi sebagai `{ role: "system", content, ts }` sebelum
     pesan `user` diproses;
   - non-TTY: wizard dilewati (tidak ada prompt interaktif).
7. Setiap input `user` non-kosong:
   - saat TTY, input diterima lewat komponen `TextInput` (`@inkjs/ui`) dengan
     prompt `> ` (slash command popup `/quit` mengikuti aturan di atas);
   - hasil input user dinormalisasi dengan `dedent` lalu dirender sebagai
     komponen `<Markdown>` dari `@inkkit/ink-markdown` ke region riwayat di
     atas region input;
   - tambahkan pesan `role: "user"` ke sesi;
   - simpan sesi ke `.zhi/ai-chat-sessions/<id>.json`;
   - jalankan `Spinner` (`@inkjs/ui`) tanpa teks label (hanya animasi) saat
     menunggu respons;
   - kirim **seluruh** `messages` sesi ke endpoint OpenAI-compatible via
     `openai` dengan `stream: true`, `tools` = `AI_CHAT_TOOLS`, dan
     `tool_choice: "auto"`;
   - bila request timeout, coba ulang hingga 3x (total 4 percobaan); error lain tidak di-retry;
   - `spinner` tetap berjalan sampai **seluruh** stream selesai; setelah itu
     stream ditutup dan teks lengkap dinormalisasi dengan `dedent` lalu
     dirender sebagai komponen `<Markdown>` dari `@inkkit/ink-markdown` ke
     region riwayat di atas region input;
   - bila respons memuat `tool_calls`: simpan `assistant` (dengan `toolCalls`),
     untuk tiap call validasi allowlist → minta konfirmasi (TTY; non-TTY tolak)
     → eksekusi via `spawn` tanpa shell (timeout `AI_CHAT_TOOL_TIMEOUT_MS`,
     output dipotong `AI_CHAT_TOOL_MAX_OUTPUT`) → append `role: "tool"` dengan
     `toolCallId` + output → simpan sesi → ulangi call LLM (maks
     `AI_CHAT_TOOL_MAX_ROUNDS` putaran);
   - bila tool ditolak/tidak dikenal, append `role: "tool"` berisi pesan error
     agar LLM dapat menyesuaikan jawaban;
   - tambahkan respons assistant ke sesi dan simpan lagi;
   - simpan teks mentah (Markdown) ke sesi; render terminal hanya untuk tampilan.
8. Input `/quit` (dipilih lewat `MultiSelect` atau diketik) atau EOF (`Ctrl+D`)
   mengakhiri loop.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Bentuk CLI? | `zhi-ai chat` — 1 argumen posisi (`chat`), tanpa subcommand nested. Konsisten dengan `zhi-ai <init\|test\|chat> [flags]`. |
| 2 | Apakah `--text` masih ada? | **Tidak** — flag `text` dihapus dari domain `ai` (registry, resolver, matrix, modul, proposal). Input berasal dari stdin sesi. |
| 3 | Mode interaksi? | **Sesi percakapan (REPL)** — input berulang sampai `/quit`/EOF. Bukan satu-shot. Input dapat berupa pesan `user` biasa atau slash command role (`/system`, `/developer`, `/tool`, `/quit`). |
| 4 | Apakah memanggil LLM? | **Ya** — tiap giliran memanggil `chat.completions.create` via package `openai`. |
| 5 | Apa yang dikirim ke LLM? | **Seluruh riwayat sesi** (`messages` berurutan `system`/`developer`/`user`/`assistant`/`tool`) — sehingga percakapan benar-benar multi-turn. Pesan role `tool` dikirim dengan `tool_call_id` dari `toolCallId`. |
| 6 | Memakai konfigurasi apa? | Yang di-init: `ai.baseUrl` + `ai.model` dari `.zhi.json`, `AI_API_KEY` dari `.env` (via `dotenv`). Sama persis dengan `zhi-ai test`. |
| 7 | Apakah AI harus sudah di-init? | **Ya** — cek `.zhi/ai.json` (marker state init) + `ai.{baseUrl,model}` di `.zhi.json` + `AI_API_KEY` di `.env`. Belum siap → `ENV_GUARD` (3) dengan arahan `zhi-ai init`. |
| 8 | Apakah menyimpan percakapan? | **Ya** — setiap giliran ditulis atomik ke `.zhi/ai-chat-sessions/<uuid>.json`. `.zhi/` sudah gitignored (`GITIGNORE_MANDATORY`), jadi sesi bersifat privat per-project. |
| 9 | Bagaimana id sesi dibuat? | `createId()` di `src/cli/functions/shared/uuid.ts` — UUID v4 via `randomUUID()` (`node:crypto`), lowercase. Satu sesi per pemanggilan `zhi-ai chat`. |
| 10 | Kapan sesi ditulis? | Setiap giliran: setelah pesan user ditambahkan, lalu setelah respons assistant ditambahkan. Tulis via file `.tmp` + `rename` (atomik). |
| 11 | Bagaimana mengakhiri sesi? | Saat stdin TTY, `MultiSelect` (`@inkjs/ui`) langsung tampil begitu command masuk, berisi pilihan `/quit` (Enter tanpa memilih = lanjut menulis pesan); memilih `/quit` mengakhiri sesi. Input `/quit` lewat `TextInput` atau slash command popup dan EOF (`Ctrl+D`) juga mengakhiri. Input kosong diabaikan. Perintah lama `exit`/`quit`/`/exit` tidak lagi dikenali. |
| 12 | Apakah menyuntikkan `.output/ai-context.json` ke prompt? | **Tidak** — sesi murni percakapan. Context injection adalah arah v2. |
| 13 | Flag selain tidak ada? | **Tidak ada flag di v1** — matrix `chat` kosong (`flags: {}`). Argumen/flag apa pun → `USAGE` (2). |
| 14 | Bentuk output? | Saat stdin TTY, sesi dirender dalam **satu aplikasi Ink layar penuh** (`alternateScreen: true`, `interactive: true`): `Box` vertikal dengan region riwayat (pesan user + respons assistant, `flexGrow: 1`, `overflow: "hidden"`) di atas dan region input/footer yang **fixed di bagian bawah terminal** (`flexShrink: 0`). `alternateScreen` (Alternate Screen Buffer, `\x1b[?1049h`) membersihkan layar dari riwayat perintah sebelumnya dan memberi mode fokus/fullscreen; `\x1b[?1049l` saat selesai memulihkan buffer terminal utama. Input user dan respons assistant dirender `<Markdown>{dedent(content)}</Markdown>` dari `@inkkit/ink-markdown` di region riwayat. `TextInput` (`@inkjs/ui`) dengan prompt `> ` terkunci di footer saat TTY. `Spinner` tanpa label tampil di footer saat menunggu respons. Ringkasan `session saved: ...` tetap ke stderr setelah aplikasi Ink di-unmount. |
| 15 | Exit code? | `0` sesi selesai tanpa kegagalan LLM · `1` ada call LLM gagal / respons kosong · `2` argumen/flag tak dikenal · `3` env belum siap (no project root, AI belum di-init, config/key hilang). |
| 16 | Tercatat di log? | Ya — auto-append `.zhi/log.json` (mekanisme global). Nilai `AI_API_KEY` tidak pernah dicetak/di-log. |
| 17 | Dependensi baru? | **Ya** — `@inkjs/ui` (`MultiSelect` + `Select` + `TextInput` + `Spinner`), `ink` (renderer + `useInput` untuk raw mode `stdin` dan slash command popup + `useWindowSize` untuk layout layar penuh), `react` (runtime komponen; `@types/react` di devDependencies), `dedent` (normalisasi string multi-baris) + `@inkkit/ink-markdown` (komponen `<Markdown>` untuk render Markdown di Ink). `openai`, `dotenv`, `node:readline` (non-TTY), `node:crypto` tetap dipakai. |
| 18 | Indikator saat memuat respons? | **Ya** — `Spinner` dari `@inkjs/ui` tanpa teks label, hanya saat stdin TTY, dirender di region footer (di atas input) sehingga input tetap di bawah. Spinner berhenti hanya setelah **seluruh** stream response selesai (atau error). |
| 19 | Bila request timeout? | **Retry hingga 3x** (total 4 percobaan, tiap percobaan dibatasi `AI_CHAT_TIMEOUT_MS`). Hanya timeout yang di-retry; error lain langsung `FAIL` (1). Indikator loading tetap tampil selama retry. |
| 20 | Mengapa `@inkjs/ui`? | Komponen React/Ink memberi UI terminal interaktif: `MultiSelect` tampil di awal masuk sebagai pilihan `/quit` dan konfirmasi tool; `Select` dipakai untuk konfirmasi wizard `system` + daftar referensi; `TextInput` menangani input teks pesan; `Spinner` menggantikan tulis/hapus indikator manual. Semua dirender dalam satu aplikasi Ink layar penuh (`useWindowSize` + `Box flexGrow: 1` untuk riwayat, `flexShrink: 0` untuk footer input). Navigasi slash command popup memakai key handler raw mode (`useInput` dari `ink`) agar fokus input tetap di `TextInput`. `node:readline` tetap dipakai untuk mode non-TTY. |
| 21 | Bagaimana respons ditampilkan? | **Dirender Markdown** dengan komponen `<Markdown>` dari `@inkkit/ink-markdown` setelah `dedent(content)` di region riwayat (di atas footer input). Sesi menyimpan teks mentah Markdown, bukan hasil render. |
| 22 | Apakah respons di-stream? | **Ya** — `chat.completions.create({ stream: true })`; chunk dikumpulkan sampai selesai, baru dirender di region riwayat. Streaming token-per-token ke terminal belum dilakukan di v1. |
| 23 | Slash command popup? | **Ya** — hanya saat stdin TTY dan input diawali `/`. Input keyboard dibaca di level **raw mode `stdin`** (`useInput` dari `ink` / `setRawMode(true)`), bukan lewat prop bawaan `TextInput`. Setelah `/` terdeteksi, popup muncul di footer **di atas input** (agar baris input tetap di bawah) berisi perintah terfilter (`/system`, `/developer`, `/tool`, `/quit`); `upArrow`/`downArrow` memindahkan highlight (wrap-around), `Enter` memilih command ter-highlight (`/quit` mengakhiri sesi; `/system`/`/developer`/`/tool` diisikan `<command> ` ke input lalu popup tutup agar user mengetik argumen). Karakter setelah `/` memfilter daftar; spasi setelah command menutup popup; `Escape` menutup popup tanpa mengubah teks. Tidak tampil saat command baru masuk — yang tampil lebih dulu adalah `MultiSelect` (`/quit`). Non-TTY: tidak ada popup; command tetap dikenali dari teks baris. |
| 24 | Bagaimana input user ditampilkan? | **Dirender Markdown** seperti respons assistant: `TextInput` (`@inkjs/ui`) hanya alat baca input di footer fixed; setelah submit, teks user dinormalisasi dengan `dedent` lalu dirender `<Markdown>` dari `@inkkit/ink-markdown` di region riwayat sebelum call LLM. Mode non-TTY mencetak teks mentah. |
| 25 | Role apa saja yang didukung sesi? | `system`, `developer`, `user`, `assistant`, `tool`. Tipe `AiChatRole` diperluas; `AiChatMessage` mendapat `toolCallId?: string` (wajib untuk role `tool`, dipakai sebagai `tool_call_id` di API OpenAI-compatible). Pesan `system`/`developer`/`tool` ditambahkan lewat slash command, disimpan di sesi, dan ikut dikirim ke LLM pada giliran berikutnya. Slash command role **tidak** memicu call LLM. |
| 26 | Apakah role non-user/assistant otomatis dibuat? | **Hanya `system`** — lewat wizard otomatis saat pesan user pertama bila belum ada `role: "system"` (konfirmasi → `Select` referensi/manual, lihat #30). `developer`/`tool` tetap masuk sesi hanya lewat slash command eksplisit (atau edit manual file sesi). Tidak ada context injection otomatis dari `.output/ai-context.json`. |
| 27 | Apakah AI boleh mengeksekusi perintah/tool? | **Ya — tool allowlist** (`curl *`, `node *`). Call LLM mengirim `tools: AI_CHAT_TOOLS` + `tool_choice: "auto"`; bila model membalas `tool_calls`, CLI memvalidasi allowlist, meminta konfirmasi user (TTY), mengeksekusi via `node:child_process` (`spawn` tanpa shell, `argv` array), lalu mengirim hasil sebagai `role: "tool"`. Perintah di luar allowlist ditolak (`tool` error), tidak dieksekusi. Maks `AI_CHAT_TOOL_MAX_ROUNDS` putaran per giliran. |
| 28 | Bagaimana konfirmasi tool? | Di TTY, tampilkan `MultiSelect` (`@inkjs/ui`) berisi perintah + args dengan pilihan `Allow`/`Deny` (Enter memilih); non-TTY (pipe) **menolak by default** (tidak ada eksekusi tanpa persetujuan). Ada timeout per eksekusi (`AI_CHAT_TOOL_TIMEOUT_MS`) dan output dipotong (`AI_CHAT_TOOL_MAX_OUTPUT`) agar konteks tidak meledak. |
| 29 | Kenapa `curl *` dan `node *`? | `curl` mencakup akses URL/link (GET/POST) dari prompt user; `node` mencakup baca/tulis file dan skrip (`node -e "..."`, `node script.js`). Yang di-allowlist adalah **nama tool** (`curl`/`node`); args berupa `argv` array dan dijalankan tanpa shell (`shell: false`). |
| 30 | Apa yang terjadi bila sesi belum punya `role: "system"`? | Saat user mengirim pesan pertama (TTY), CLI menampilkan konfirmasi (`Select` `Ya`/`Belum`) apakah pesan/konteks user sudah sesuai. Bila `Belum`, tampil `Select` daftar referensi (`frontend`, `backend`, `fullstack`, `devops`, `data`, `mobile`) + opsi `Manual…`; pilihan referensi atau input manual diubah menjadi `content` role `system` (template + pesan user) lalu disimpan ke sesi sebelum pesan `user` dikirim ke LLM. Wizard hanya sekali per sesi dan dilewati di non-TTY. |
| 31 | Di mana daftar referensi disimpan? | Konstanta `AI_CHAT_SYSTEM_REFERENCES` di `src/ai/constants/commands/chat.ts` — array `{ value, label, content }` berisi template system per domain. `Manual…` membuka `TextInput` bebas. Tidak ada call LLM tambahan untuk membuat `content` system. |
| 32 | Bagaimana layout input fixed? | Saat TTY, satu aplikasi Ink persisten (`render(..., { alternateScreen: true, interactive: true })`) memakai `Box` vertikal setinggi viewport (`useWindowSize().rows`, fallback `process.stdout.rows ?? 24`): region riwayat (`flexGrow: 1`, `overflow: "hidden"`, scroll ke bawah saat item baru masuk) di atas, region footer (`flexShrink: 0`) berisi popup, spinner, dan `TextInput` + prompt `> ` di bawah. Riwayat baru ditambahkan ke state React sehingga tidak mendorong footer keluar layar. Saat resize, tinggi dihitung ulang; saat sesi selesai, Ink di-unmount sehingga layar utama terminal kembali utuh (alternate screen). Non-TTY tetap memakai `readline` + stdout polos. |
| 33 | Bagaimana terminal bersih & mode fokus/fullscreen? | `alternateScreen: true` pada `render()` = Alternate Screen Buffer (`\x1b[?1049h`): layar `chat` dimulai kosong dari riwayat perintah sebelumnya, tanpa scrollback shell, dan hanya berisi region riwayat + footer input. Saat selesai (`/quit`, EOF, Ctrl+C), Ink menulis `\x1b[?1049l` sehingga layar terminal utama **kembali utuh** beserta riwayat perintah sebelumnya. Riwayat percakapan tetap disimpan di `.zhi/ai-chat-sessions/<id>.json` (bukan di scrollback); tidak ada `console.log`/stdout langsung selama sesi agar frame tidak rusak. Hanya aktif saat `stdout.isTTY` + interactive; non-TTY tetap `readline` + output polos. |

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
             ├─ TTY: render Ink dengan alternateScreen (Alternate Screen Buffer, \x1b[?1049h)
             │    ├─ layar bersih dari riwayat perintah sebelumnya (mode fokus/fullscreen)
             │    ├─ useWindowSize untuk tinggi viewport
             │    ├─ region riwayat (flexGrow: 1, overflow: hidden) di atas
             │    ├─ region footer fixed (flexShrink: 0): popup, spinner, TextInput + `> `
             │    └─ MultiSelect([{ value: "/quit" }]) di awal masuk → dipilih → break
             ├─ baca input dari stdin (readline saat non-TTY; TextInput di footer saat TTY)
             │    └─ input diawali "/" (TTY) → raw mode stdin (`useInput`) mendeteksi "/" →
             │         popup perintah terfilter (/system, /developer, /tool, /quit)
             │         ├─ upArrow / downArrow  → pindah highlight (wrap-around)
             │         ├─ Enter               → pilih command (/quit → break; role → isi "<command> ")
             │         └─ Escape              → tutup popup, teks dipertahankan
             ├─ "/quit" (case-insensitive)     → break
             ├─ "/system <teks>"               → append role "system", simpan sesi, lanjut loop
             ├─ "/developer <teks>"            → append role "developer", simpan sesi, lanjut loop
             ├─ "/tool <tool_call_id> <teks>"  → append role "tool" (+ toolCallId), simpan sesi, lanjut loop
             ├─ command role tanpa argumen cukup → stderr usage, lanjut loop
             ├─ input kosong                   → skip
             │
             ├─ belum ada role "system" & input "user" pertama (TTY):
             │    ├─ Select konfirmasi: "Apakah pesan ini sudah sesuai? (<input>)" → Ya | Belum
             │    ├─ Ya   → lewati wizard
             │    └─ Belum → Select referensi (frontend/backend/fullstack/devops/data/mobile) + Manual…
             │           ├─ referensi → content = template referensi + pesan user
             │           └─ Manual…   → TextInput content system bebas
             │           └─ append { role: "system", content, ts } + tulis sesi
             │
             ├─ TTY: tambah input user ke region riwayat sebagai `<Markdown>{dedent(input)}</Markdown>`
             ├─ append { role: "user", content, ts }
             ├─ tulis .zhi/ai-chat-sessions/<id>.json (atomic)
             │
             ├─ Spinner @inkjs/ui (TTY, tanpa label) di footer di atas input
             │
             ├─ attempt = 0; maxAttempts = 1 + AI_CHAT_TIMEOUT_RETRIES (4)
             ├─ loop selama attempt < maxAttempts:
             │    ├─ attempt += 1
             │    ├─ stream = chat.completions.create({
             │    │      model,
             │    │      messages: seluruh riwayat sesi,
             │    │      tools: AI_CHAT_TOOLS,          // curl *, node *
             │    │      tool_choice: "auto",
             │    │      stream: true,
             │    │  })
             │    ├─ for await (chunk of stream) → kumpulkan delta.content + delta.tool_calls
             │    ├─ sukses (stream selesai)          → break
             │    ├─ timeout & attempt < maxAttempts   → lanjut (retry)
             │    └─ timeout habis / error lain        → stderr + exit FAIL (1), lanjut loop
             │
             ├─ hentikan Spinner (setelah seluruh stream selesai)
             │
             ├─ bila toolCalls tidak kosong:
             │    ├─ append { role: "assistant", content, toolCalls, ts }
             │    ├─ untuk tiap call:
             │    │    ├─ validasi allowlist (curl * | node *) → di luar allowlist → tool error
             │    │    ├─ TTY: MultiSelect Allow/Deny (Enter memilih); non-TTY: tolak
             │    │    ├─ eksekusi spawn(name, args) tanpa shell, timeout AI_CHAT_TOOL_TIMEOUT_MS
             │    │    ├─ output dipotong AI_CHAT_TOOL_MAX_OUTPUT
             │    │    └─ append { role: "tool", toolCallId, content: output, ts }
             │    ├─ tulis sesi (atomic)
             │    ├─ bila putaran < AI_CHAT_TOOL_MAX_ROUNDS → ulangi call LLM
             │    └─ bila putaran habis → stderr + exit FAIL (1), lanjut loop
             │
             ├─ content = gabungan delta.content
             │    ├─ kosong                     → stderr + exit FAIL (1), lanjut loop
             │
             ├─ append { role: "assistant", content, ts }
             ├─ tulis .zhi/ai-chat-sessions/<id>.json (atomic)
             └─ tambah respons ke region riwayat sebagai `<Markdown>{dedent(content)}</Markdown>`

        └─ unmount Ink (\x1b[?1049l → buffer terminal utama pulih) → stderr `session saved: ...` → exit code (0 / 1)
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
| Command role tanpa argumen cukup | `[zhi-ai chat] usage: /<role> <content>` / `/tool <tool_call_id> <content>` | 0 (lanjut loop) |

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
    },
    {
      "role": "assistant",
      "content": "",
      "toolCalls": [
        {
          "id": "call_abc123",
          "name": "node",
          "arguments": "{\"argv\":[\"-e\",\"console.log(1+1)\"]}"
        }
      ],
      "ts": "2026-12-25T04:00:02.000Z"
    },
    {
      "role": "tool",
      "toolCallId": "call_abc123",
      "content": "2\n",
      "ts": "2026-12-25T04:00:03.000Z"
    }
  ]
}
```

```ts
export type AiChatRole =
  | "system"
  | "developer"
  | "user"
  | "assistant"
  | "tool";

export interface AiChatMessage {
  readonly role: AiChatRole;
  readonly content: string;
  readonly ts: string;
  /** Present for `role: "tool"`; mapped to `tool_call_id` in the LLM request. */
  readonly toolCallId?: string;
  /** Present on an assistant message that requested tool calls. */
  readonly toolCalls?: readonly AiChatToolCall[];
}

export interface AiChatToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: string;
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

### 5.4 Role & mapping ke LLM

| Role | Sumber | Dikirim ke LLM sebagai |
|---|---|---|
| `system` | slash command `/system <teks>` | `{ role: "system", content }` |
| `developer` | slash command `/developer <teks>` | `{ role: "developer", content }` |
| `user` | input biasa (non-command) | `{ role: "user", content }` |
| `assistant` | respons stream LLM (atau `toolCalls` bila model minta tool) | `{ role: "assistant", content, tool_calls }` bila ada `toolCalls` |
| `tool` | slash command `/tool <tool_call_id> <teks>` | `{ role: "tool", content, tool_call_id }` |

`toolCallId` wajib untuk role `tool`; bila kosong/absen, command ditolak
dengan usage (sesi tidak berubah). Mapping dilakukan di `chatLlmMessages`
sebelum `chat.completions.create`.

### 5.5 Tool allowlist

| Tool | Bentuk args | Contoh | Batasan |
|---|---|---|---|
| `curl` | `argv: string[]` (tanpa `curl`) | `{"argv":["-s","https://example.com"]}` | hanya `curl`; tanpa shell; timeout per eksekusi |
| `node` | `argv: string[]` (tanpa `node`) | `{"argv":["-e","console.log(1)"]}` atau `{"argv":["script.js"]}` | hanya `node`; tanpa shell; timeout per eksekusi |

Eksekusi memakai `spawn("curl"|"node", argv, { shell: false })`, jadi argumen
tidak dipecah oleh shell dan tidak ada metacharacter injection. Perintah di
luar `curl`/`node` ditolak sebelum `spawn`. Output (stdout+stderr) dipotong ke
`AI_CHAT_TOOL_MAX_OUTPUT` karakter; exit code != 0 dikirim sebagai `tool`
message dengan pesan error yang jelas (bukan crash sesi).

## 6. Bentuk Output

### 6.1 stdout (sukses, TTY)

```
$ zhi-ai chat
┌─ region riwayat (flexGrow: 1, overflow: hidden) ──────────────┐
│ Session — space selects /quit, Enter continues to write       │
│ ❯ /quit                                                       │
│ > Apa itu ESM di Node.js?                                     │
│ Apa itu ESM di Node.js?                                       │
│ ESM (ECMAScript Modules) adalah format modul standar ...      │
│ > Berikan contoh singkat.                                     │
│ Contoh: import fs from "node:fs";                             │
└───────────────────────────────────────────────────────────────┘
┌─ footer fixed di bawah terminal (flexShrink: 0) ──────────────┐
│ ❯ /system                                                     │
│   /developer                                                  │
│   /tool                                                       │
│   /quit                                                       │
│   ↑/↓ navigate · Enter select · Esc close                     │
│ > /                                                           │
└───────────────────────────────────────────────────────────────┘

# alur input sebelumnya (riwayat, dari atas ke bawah):
Session — space selects /quit, Enter continues to write a message
❯ /quit
> /
❯ /system
  /developer
  /tool
  /quit
  ↑/↓ navigate · Enter select · Esc close
❯ /system
> /system Kamu adalah asisten ringkas.
> /developer Ikuti gaya jawaban formal.
> /tool call_abc123 {"ok":true}
> Apa itu ESM di Node.js?
Apa itu ESM di Node.js?
⠋
ESM (ECMAScript Modules) adalah format modul standar JavaScript...
> Berikan contoh singkat.
Berikan contoh singkat.
⠙
Contoh: import fs from "node:fs";
> Cek https://example.com lalu ringkas.
Cek https://example.com lalu ringkas.
⠋
Tool request: curl -s https://example.com
❯ Allow
  Deny
→ ringkasan: Example Domain adalah domain contoh...
> /quit
[zhi-ai chat] session saved: .zhi/ai-chat-sessions/0f8fad5b-d9cb-469f-a165-70867728950e.json
```

Wizard `system` (saat pesan user pertama dan belum ada `role: "system"`):

```
> frontend
Apakah pesan ini sudah sesuai? frontend
❯ Ya
  Belum

# bila Belum:
Pilih referensi system:
❯ frontend
  backend
  fullstack
  devops
  data
  mobile
  Manual…

# hasil (ditampilkan ulang sebagai Markdown, lalu disimpan):
Kamu adalah asisten frontend. Fokus pada UI/UX, aksesibilitas, dan performa web.
```

Prompt `> ` hanya ditampilkan saat `stdin` TTY. Saat input dipipe (non-TTY),
prompt tidak ditulis ke stdout agar output tetap bersih — hanya respons
assistant yang dicetak (tanpa render Markdown). Pada mode TTY, input user
ditambahkan ke region riwayat sebagai hasil render `<Markdown>` (format
tebal/kode/heading mengikuti Markdown, tanpa menampilkan sintaks mentah);
footer input tidak ikut bergeser.

Spinner tidak menampilkan label teks dan dirender di footer di atas input;
respons baru ditambahkan ke region riwayat setelah seluruh stream selesai.
Pada mode TTY, input user juga dirender Markdown (setelah `TextInput` submit)
sebelum call LLM.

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
`stdin` TTY dan dirender di region footer (di atas `TextInput`, bukan di region
riwayat). Spinner dihentikan **hanya setelah seluruh stream response selesai**
(atau gagal) — bukan saat chunk pertama datang. Saat input dipipe (non-TTY),
spinner tidak dijalankan agar stderr bersih.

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
Input user (TTY) dan respons assistant melewati jalur render yang sama:
`dedent` lalu komponen `<Markdown>` dari `@inkkit/ink-markdown` di region
riwayat. Untuk input user, item riwayat ditambahkan tepat setelah `TextInput`
submit dan sebelum call LLM. Untuk respons assistant, setelah stream selesai:

- teks mentah (Markdown) disimpan ke sesi sebagai `content` assistant;
- teks dinormalisasi dengan `dedent(content)` agar indentasi multi-baris rapi;
- teks dirender sebagai komponen `<Markdown>` dari `@inkkit/ink-markdown` di
  region riwayat (di atas footer input);
- `spinner` dihentikan tepat sebelum item respons ditambahkan ke riwayat.

Di v1 output tetap muncul utuh per giliran (bukan token-per-token); render
per-chunk dinunda karena Markdown harus utuh agar tabel/heading tidak rusak.
Mode non-TTY menulis teks mentah tanpa warna/format terminal.

### 6.7 Tool calling & konfirmasi

Bila model membalas `tool_calls`:

1. CLI menampilkan `MultiSelect` (`@inkjs/ui`) berisi `Allow`/`Deny` plus
   nama tool + args; non-TTY langsung menolak (tidak ada eksekusi).
2. `Allow` → eksekusi `spawn(name, argv, { shell: false })` dengan timeout
   `AI_CHAT_TOOL_TIMEOUT_MS`; `Deny` → `role: "tool"` berisi `"tool call denied"`.
3. Hasil (stdout+stderr, dipotong `AI_CHAT_TOOL_MAX_OUTPUT`) dikirim sebagai
   `role: "tool"` dengan `tool_call_id`, lalu call LLM diulang.
4. Maks `AI_CHAT_TOOL_MAX_ROUNDS` putaran; bila habis → stderr + exit 1.

### 6.8 Wizard `system` otomatis

Bila `session.messages` belum memiliki `role: "system"` dan user mengirim pesan
`user` pertama (TTY):

1. Tampilkan `Select` (`@inkjs/ui`) konfirmasi: mis. user mengetik `frontend`,
   tanya `"Apakah pesan ini sudah sesuai? frontend"` dengan pilihan `Ya` /
   `Belum`.
2. `Ya` → lanjut normal (pesan user langsung dikirim ke LLM).
3. `Belum` → tampilkan `Select` (`@inkjs/ui`) berisi referensi
   `AI_CHAT_SYSTEM_REFERENCES` + opsi `Manual…`.
4. Referensi dipilih → `content` system disusun dari template referensi +
   pesan user. `Manual…` → `TextInput` (`@inkjs/ui`) bebas; hasilnya menjadi
   `content`.
5. `content` ditambahkan ke region riwayat (Markdown) lalu disimpan sebagai
   `{ role: "system", content, ts }` sebelum pesan `user` diproses.
6. Wizard hanya berjalan sekali per sesi (tidak muncul lagi setelah ada
   `role: "system"`); non-TTY melewati wizard.

### 6.9 Slash command popup

Saat TTY, popup perintah muncul hanya bila teks input diawali `/`:

1. Input keyboard dibaca langsung di level raw mode `stdin` (`setRawMode(true)`
   via `useInput` dari `ink`); raw mode dilepas kembali saat prompt selesai.
2. Saat `/` terdeteksi di awal input, tampilkan popup di footer **di atas**
   input dengan daftar perintah terfilter (`/system`, `/developer`, `/tool`,
   `/quit`), sehingga baris input tetap terkunci di paling bawah.
3. `upArrow`/`downArrow` memindahkan highlight; `Enter` memilih command
   ter-highlight. `/quit` mengakhiri sesi; command role mengisi `<command> `
   ke input dan menutup popup agar argumen dapat diketik.
4. `Escape` menutup popup tanpa mengubah teks input; ketik karakter setelah
   `/` untuk memfilter daftar dan `Backspace` untuk memperbarui filter.
5. Popup dirender sendiri dengan `Box`/`Text` Ink (bukan `Select`), sementara
   fokus input tetap di `TextInput`; handler raw mode menangani `Enter` lebih
   dulu saat popup terbuka sehingga tidak terjadi double-submit.
6. Non-TTY tidak menampilkan popup; command dikenali dari teks baris.

### 6.10 Layout layar penuh & input fixed

Saat TTY, `zhi-ai chat` memakai **satu aplikasi Ink persisten** untuk seluruh
sesi, bukan `mount`/`unmount` Ink per prompt. Terminal masuk ke **mode
fokus/fullscreen** lewat **Alternate Screen Buffer** sehingga layar bersih dari
riwayat perintah sebelumnya:

1. `render(<ChatApp />, { stdin, stdout, stderr, interactive: true, alternateScreen: true, exitOnCtrlC: true, patchConsole: false })`.
2. `alternateScreen: true` membuat Ink menulis `\x1b[?1049h` (enter alternate
   screen) saat mulai, jadi layar `chat` dimulai dari buffer kosong — riwayat
   perintah shell sebelumnya tidak tampil dan scrollback shell tidak tersedia
   selama sesi (mode fokus/fullscreen). Tidak ada `console.log`/tulis stdout
   langsung selama sesi agar buffer tetap bersih.
3. Root `Box` berarah kolom dengan tinggi viewport dari `useWindowSize().rows`
   (fallback `process.stdout.rows ?? 24`).
4. **Region riwayat** (`flexGrow: 1`, `overflow: "hidden"`, `justifyContent: "flex-end"`)
   menampilkan pesan user + respons assistant (`<Markdown>`). Bila isi melebihi
   tinggi region, tampilan mengikuti item terbaru dengan `contentOffsetY` /
   posisi terbawah; `useWindowSize` menghitung ulang saat terminal di-resize.
5. **Region footer** (`flexShrink: 0`, `flexDirection: "column"`) selalu berada
   di bagian bawah terminal dan berisi popup slash command (bila terbuka),
   spinner (bila menunggu respons), lalu prompt `> ` + `TextInput`. Karena
   root setinggi viewport dan hanya region riwayat yang fleksibel, footer tidak
   ikut terdorong ke atas saat riwayat bertambah.
6. Wizard `Select`, `Manual…`, konfirmasi tool `MultiSelect`, dan pilihan
   `/quit` awal dirender sebagai state/modal di dalam aplikasi Ink yang sama
   (di footer/overlay), sehingga region riwayat tetap tampil di atasnya dan
   footer tidak berubah posisi.
7. Selama menunggu stream, `TextInput` dinonaktifkan (`isDisabled`) dan spinner
   tampil di footer; input kembali aktif setelah stream selesai/gagal.
8. Saat sesi selesai (`/quit`, EOF, atau Ctrl+C), aplikasi Ink di-unmount: Ink
   menulis `\x1b[?1049l` (exit alternate screen) sehingga buffer terminal utama
   **kembali utuh** — prompt shell dan riwayat perintah sebelumnya muncul lagi;
   lalu ringkasan `session saved: ...` ditulis ke stderr sesudah restore.
9. Non-TTY (atau `stdout` bukan TTY / CI) tidak memakai alternate screen: tetap
   `node:readline` + stdout polos tanpa layout Ink (Ink mengabaikan
   `alternateScreen` bila non-interactive).

## 7. Integrasi & Dependensi

- **Konfigurasi** — sama dengan `zhi-ai test` (`test.md` §4.2):
  - `.zhi.json` → `ai.baseUrl`, `ai.model` (metadata, committed).
  - `.env` → `AI_API_KEY` (rahasia, gitignored, dibaca via `dotenv`).
  - `.zhi/ai.json` → marker state yang ditulis `zhi-ai init`.
- **SDK** — `openai` (`new OpenAI({ baseURL: ai.baseUrl, apiKey, timeout, maxRetries: 0 })`),
  kompatibel dengan endpoint OpenAI-compatible apa pun via `baseURL`; call
  memakai `stream: true`, `tools: AI_CHAT_TOOLS` (`curl *`, `node *`), dan
  `tool_choice: "auto"`.
- **UI terminal** — `@inkjs/ui` (`Spinner` + `MultiSelect` + `Select` +
  `TextInput`) di atas `ink` + `react` untuk indikator loading, pilihan
  `/quit`, dan input pesan. Satu aplikasi Ink persisten layar penuh
  (`alternateScreen: true`, `useWindowSize`) menyusun region riwayat di atas
  dan footer input fixed di bawah (`flexGrow: 1` vs `flexShrink: 0`). Slash
  command popup dirender dengan `Box`/`Text` Ink dan membaca key lewat
  `useInput` (raw mode `stdin`: `upArrow`/`downArrow`, `Enter`, `Escape`) saat
  user mengetik `/` di awal pesan. Wizard `system` dan konfirmasi tool memakai
  `Select`/`MultiSelect` (`@inkjs/ui`) sebagai modal di aplikasi yang sama +
  `TextInput` untuk opsi `Manual…`. Semua aktif hanya saat `stdin` TTY; mode
  non-TTY memakai `node:readline`.
- **Render Markdown** — komponen `<Markdown>` dari `@inkkit/ink-markdown` merender
  input user (TTY) dan respons assistant Markdown di region riwayat Ink;
  `dedent` menormalkan string multi-baris sebelum dirender; sesi tetap
  menyimpan Markdown mentah.
- **Modul bersama** — memakai `ExitCode`, `findProjectRoot`, `ensureZhiDir`,
  `createId` dari `src/cli/*`; tidak menduplikasi.
- **Referensi system** — `AI_CHAT_SYSTEM_REFERENCES` di
  `src/ai/constants/commands/chat.ts` berisi `{ value, label, content }` per
  domain (`frontend`, `backend`, `fullstack`, `devops`, `data`, `mobile`);
  tanpa call LLM tambahan.
- **UUID** — `createId()` di `src/cli/functions/shared/uuid.ts` membungkus
  `randomUUID()` dari `node:crypto`.
- **Timeout & retry** — `AI_CHAT_TIMEOUT_MS` (30s) per percobaan; timeout
  di-retry hingga `AI_CHAT_TIMEOUT_RETRIES` (3x, total 4 percobaan) di
  handler `chat`, SDK tetap `maxRetries: 0` agar retry hanya terjadi di satu
  tempat dan tidak berlipat dengan retry bawaan SDK.
- **Eksekusi tool** — `node:child_process.spawn(name, argv, { shell: false })`
  untuk `curl` dan `node`; allowlist dicek sebelum spawn; konfirmasi user di
  TTY, tolak by default di non-TTY; timeout `AI_CHAT_TOOL_TIMEOUT_MS`, output
  dipotong `AI_CHAT_TOOL_MAX_OUTPUT`, maks `AI_CHAT_TOOL_MAX_ROUNDS` putaran
  tool per giliran.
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
| 18 | Saat TTY baru masuk, `MultiSelect` langsung tampil; slash command popup baru muncul saat user mengetik `/` di awal pesan | masuk `zhi-ai chat` → `MultiSelect` tampil tanpa popup; ketik `/` → popup daftar perintah tampil (raw mode `stdin`); `upArrow`/`downArrow` pindah highlight; `Enter` memilih command (`/quit` → sesi berakhir); ketik filter `/sy` → daftar tersaring; `Escape` → popup tutup dan teks dipertahankan |
| 19 | Input user dibaca lewat `TextInput` (`@inkjs/ui`) dan hasil input dirender `<Markdown>` (TTY); non-TTY tetap teks mentah | ketik Markdown (mis. `**tebal**`) → output TTY tidak menampilkan `**` mentah; sesi menyimpan teks asli |
| 20 | Role `system`, `developer`, `tool` didukung: ditambah lewat slash command, disimpan di sesi, ikut dikirim ke LLM | `/system`, `/developer`, `/tool <id> <teks>` → `messages[]` memuat role terkait; call LLM berikutnya memuat `role` + `tool_call_id` yang benar; command role tanpa argumen cukup → usage tanpa mengubah sesi |
| 21 | AI dapat meminta tool `curl *` (link/URL) dan `node *` (baca/tulis file); allowlist ditegakkan, user dikonfirmasi, hasil dikirim balik sebagai role `tool` | mock LLM membalas `tool_calls` `curl -s https://…` → pilih `Allow` di MultiSelect → output masuk `role: "tool"`, call LLM berikutnya memuat `tool_call_id`; perintah di luar allowlist ditolak tanpa `spawn`; non-TTY menolak by default |
| 22 | Loop tool-calling berhenti setelah `AI_CHAT_TOOL_MAX_ROUNDS` putaran | mock selalu membalas `tool_calls` → berhenti di batas putaran + exit 1, sesi tidak menggantung |
| 23 | Bila belum ada `role: "system"`, pesan user pertama memicu wizard konfirmasi → `Select` referensi/manual → `role: "system"` tersimpan | ketik `frontend` → `Select` konfirmasi `Ya`/`Belum`; pilih `Belum` → `Select` referensi; pilih `frontend` → `messages[0].role === "system"` dengan `content` template; pilih `Manual…` → `TextInput` → `content` sesuai input; sesi berikutnya tidak menampilkan wizard lagi |
| 24 | Input keyboard dibaca di level raw mode `stdin` saat TTY, sehingga tombol panah dan `Enter` bekerja di popup tanpa tercetak sebagai escape sequence | tekan `upArrow`/`downArrow` pada popup → highlight berpindah dan tidak ada `\x1b[A` di output; `Enter` → command terpilih; raw mode dilepas saat prompt selesai |
| 25 | Saat TTY, input/footer selalu terkunci di bagian bawah terminal dan riwayat pesan/output tampil di atasnya | buka `zhi-ai chat` di terminal TTY → ketik beberapa giliran sampai riwayat melebihi tinggi layar; footer `> ` + `TextInput` tetap di baris bawah, riwayat bergulir di atas; resize terminal → footer tetap di bawah; `/quit` → alternate screen ditutup dan buffer terminal utama kembali |
| 26 | Saat masuk, terminal bersih dari riwayat perintah sebelumnya dan memakai mode fokus/fullscreen Alternate Screen Buffer | jalankan `zhi-ai chat` di TTY setelah beberapa perintah shell → layar langsung kosong tanpa riwayat perintah lama (hanya region riwayat `chat` + footer input); raw capture menunjukkan `\x1b[?1049h`; `/quit` → layar terminal utama kembali utuh dengan riwayat perintah sebelumnya; non-TTY/tidak ada escape alternate screen |

## 9. Keterbatasan v1

- **Satu sesi per pemanggilan** — belum ada flag untuk melanjutkan sesi lama
  (`--session <id>` / `--resume`) atau menampilkan daftar sesi.
- **Tidak ada context repo** — `.output/ai-context.json` tidak disuntikkan;
  hanya riwayat percakapan yang dikirim.
- **Riwayat tumbuh tanpa batas** — seluruh `messages` dikirim ke LLM; belum
  ada pemangkasan otomatis / ringkasan.
- **Tool allowlist terbatas** — hanya `curl` dan `node`; belum ada tool
  baca/tulis file native (mis. `read_file`/`write_file`) atau MCP.
- **Konfirmasi per call** — belum ada mode "izinkan semua di sesi"; tiap call
  dikonfirmasi ulang di TTY.
- **Wizard `system` sekali per sesi** — setelah ada `role: "system"`, wizard
  tidak muncul lagi; belum ada cara mengubah system di tengah sesi selain
  `/system` (slash command) atau edit file sesi.
- **Tidak ada override** — model/baseUrl selalu dari `.zhi.json`; tidak ada
  `--model`/`--provider`/`--base-url`.
- **Satu baris satu pesan** — input multi-baris belum didukung.
- **Popup slash command hanya TTY** — mode non-TTY tidak menampilkan popup;
  command tetap dikenali dari teks baris.
- **Layout layar penuh hanya TTY** — mode non-TTY memakai `readline` + stdout
  polos tanpa region riwayat/footer Ink; scrollback terminal utama tidak
  tersedia selama alternate screen aktif. Saat sesi selesai, buffer terminal
  utama (beserta riwayat perintah sebelumnya) dipulihkan; riwayat percakapan
  `chat` tidak masuk scrollback shell, melainkan file sesi.
- **Render input user hanya saat TTY** — mode non-TTY mencetak teks mentah
  agar output piped tetap bersih (sama seperti respons assistant).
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
| `src/ai/functions/commands/chat.ts` | Handler `chatHandle(argv)` — satu aplikasi Ink layar penuh (`alternateScreen`, `useWindowSize`, region riwayat + footer fixed), raw mode `stdin` (`useInput`) untuk slash command popup, panggil LLM, simpan sesi. |
| `src/ai/constants/commands/chat.ts` | Konstanta `chat` (timeout, jumlah retry timeout, nama folder sesi, prompt, `AI_CHAT_COMMANDS` untuk slash command popup `/system` `/developer` `/tool` `/quit`, pilihan `MultiSelect`, `AI_CHAT_TOOLS`, `AI_CHAT_TOOL_TIMEOUT_MS`, `AI_CHAT_TOOL_MAX_OUTPUT`, `AI_CHAT_TOOL_MAX_ROUNDS`, `AI_CHAT_SYSTEM_REFERENCES`). |
| `src/ai/types/commands/chat.ts` | `AiChatRole` (`system`/`developer`/`user`/`assistant`/`tool`), `AiChatMessage` (+ `toolCallId?`, `toolCalls?`), `AiChatToolCall`, `AiChatSession`. |
| `src/ai/constants/shared/command-flag-matrix.ts` | Entry `chat`: deskripsi sesi interaktif, `flags: {}` (tanpa flag). |
| `src/cli/functions/shared/uuid.ts` | `createId()` — UUID v4 via `node:crypto`. |
| `src/ai/constants/shared/flags.ts` | `text` dihapus dari `AI_IMPLEMENTED_FLAGS` / `AI_VALUE_FLAGS`. |
| `src/cli/constants/shared/flags.ts`, `src/cli/functions/shared/resolvers.ts` | `text` dihapus dari registry & default resolver. |
| `src/ai/{constants,functions,types}/flags/text.ts`, `docs/id/ai/proposals/flags/text.md` | **Dihapus** — flag `text` tidak lagi dipakai. |
