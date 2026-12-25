import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const CHAT_CLI = path.resolve("dist/ai/index.js");

function startMockServer() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "mock",
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: "pong" },
              finish_reason: "stop",
            },
          ],
        }),
      );
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, requests, port: address.port });
    });
  });
}

function runChat(cwd, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CHAT_CLI, "chat"], {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

test("chat: loop percakapan menyimpan sesi UUID dan mengirim riwayat", async () => {
  const { server, requests, port } = await startMockServer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zhi-chat-"));
  try {
    fs.writeFileSync(path.join(dir, "package.json"), '{"name":"tmp"}');
    fs.writeFileSync(
      path.join(dir, ".zhi.json"),
      JSON.stringify({
        ai: { baseUrl: `http://127.0.0.1:${port}/v1`, model: "mock-model" },
      }),
    );
    fs.writeFileSync(path.join(dir, ".env"), "AI_API_KEY=test-key\n");
    fs.mkdirSync(path.join(dir, ".zhi"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".zhi", "ai.json"), "{}\n");

    const result = await runChat(dir, "halo\nlagi\nexit\n");
    assert.equal(result.code, 0, result.stderr);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].messages.length, 1);
    assert.equal(requests[1].messages.length, 3);

    const sessionsDir = path.join(dir, ".zhi", "ai-chat-sessions");
    const files = fs.readdirSync(sessionsDir);
    assert.equal(files.length, 1);
    assert.match(files[0], /^[0-9a-f-]{36}\.json$/i);

    const session = JSON.parse(
      fs.readFileSync(path.join(sessionsDir, files[0]), "utf8"),
    );
    assert.equal(session.id, files[0].replace(/\.json$/, ""));
    assert.deepEqual(
      session.messages.map((m) => m.role),
      ["user", "assistant", "user", "assistant"],
    );

    const rejected = spawnSync(
      process.execPath,
      [CHAT_CLI, "chat", "--text", "halo"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(rejected.status, 2);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
