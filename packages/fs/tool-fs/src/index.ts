/**
 * 面向模型的 read_file 工具。这是简单工具：说明书、注册和执行放在同一个包里。
 * 当前直接读取本地文件。等以后出现写文件、换后端或沙箱时，再拆出文件系统能力缝。
 */

import { readFile } from "node:fs/promises";
import type { ToolRegistry } from "@my-harness/core-tools";

/**
 * 把 read_file 注册进工具表。启动时由入口调用一次。
 * @param tools 工具注册表
 */
export function registerFsTools(tools: ToolRegistry): void {
  tools.register({
    name: "read_file",
    description: "Read a local text file and return its contents.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path to read." },
      },
      required: ["path"],
    },
    execute: (args) => readTextFile(args),
  });
}

/**
 * 按模型给出的 JSON 参数读取本地文本文件。
 * 参数不合法或读失败时返回说明文字，让模型看到原因，而不是让进程直接退出。
 * @param args 模型给出的参数 JSON
 */
async function readTextFile(args: string): Promise<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(args);
  } catch (error) {
    // 模型参数不是合法 JSON 时，把原因交回会话。
    const message = error instanceof Error ? error.message : String(error);
    return `参数不是合法 JSON: ${message}`;
  }

  if (typeof parsed !== "object" || parsed === null || !("path" in parsed) || typeof parsed.path !== "string") {
    return "缺少 path";
  }
  const path = parsed.path.trim();
  if (path === "") return "缺少 path";

  try {
    // Node 的 readFile 在 Windows 上同样可用，这里按 UTF-8 读出文本。
    return await readFile(path, "utf8");
  } catch (error) {
    // 文件不存在或没有权限时，把失败原因交回会话。
    const message = error instanceof Error ? error.message : String(error);
    return `读取失败: ${message}`;
  }
}
