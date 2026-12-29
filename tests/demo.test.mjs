import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../apps/cli/src/index.ts", import.meta.url));

// 从空目录启动，不继承真实服务的凭据。访问网络或读取 .env 会直接令测试失败。
function start(t, args) {
  const cwd = mkdtempSync(join(tmpdir(), "harness-demo-"));
  t.after(() => rmdirSync(cwd));
  const guard = `globalThis.fetch = () => { throw Error("禁止联网") };
    process.loadEnvFile = () => { throw Error("不应读取 .env") };`;
  const run = spawnSync(process.execPath, [
    "--import", import.meta.resolve("tsx"),
    "--import", "data:text/javascript," + encodeURIComponent(guard),
    cli, ...args,
  ], { cwd, env: { ...process.env, OPENAI_API_KEY: "", OPENAI_MODEL: "" },
    input: "", encoding: "utf8", timeout: 10000 });
  assert.deepEqual(readdirSync(cwd), []);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, "");
  return run.stdout;
}

test("无需密钥即可查看帮助，不创建会话", (t) => {
  const help = start(t, ["--help"]);
  assert.match(help, /pnpm demo/);
  assert.match(help, /\/status/);
});

test("离线演示真实调用时钟一次，把同一时间带回模拟模型", (t) => {
  const output = start(t, ["--demo"]);
  const time = output.match(/返回  (\d{4}-\S+Z)/)?.[1];
  assert.ok(time && Number.isFinite(Date.parse(time)));
  assert.ok(output.includes("现在是 " + time));
  assert.match(output, /调用  now\(\{\}\)/);
  assert.match(output, /模型请求 2 次 · 工具执行 1 次/);
});
