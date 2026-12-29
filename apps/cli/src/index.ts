/**
 * CLI 入口：读取配置，组装模型、工具包与提示词，并在同一个 Agent 会话里循环对话。
 * 这里保持很薄，不实现会话、循环、模型协议或具体工具。工具由各自的包定义，这里只负责注册。
 */

import { stdin as input, stdout as output } from "node:process";
import { resolve } from "node:path";
import { createInterface, type Interface } from "node:readline/promises";
import { createAgent } from "@my-harness/core-agent-loop";
import { Session } from "@my-harness/core-session";
import { createSystemPrompt } from "@my-harness/core-system-prompt";
import { createToolRegistry } from "@my-harness/core-tools";
import { registerFsTools } from "@my-harness/tool-fs";
import { registerNowTool } from "@my-harness/tool-now";
import { createOpenAILlm } from "@my-harness/llm-openai";
import { runDemo } from "./demo.ts";

await main(process.argv.slice(2));

async function main(args: string[]): Promise<void> {
  // 两个本地入口都在读取配置、打开历史文件、创建网络客户端之前返回。
  if (args[0] === "--help" || args[0] === "-h") {
    console.log([
      "my-harness   在终端运行一个 Agent",
      "",
      "  pnpm demo          模拟模型请求，调用本机时钟，不写入会话",
      "  pnpm dev           使用 .env 配置的模型，恢复本地会话",
      "  pnpm dev \"你好\"    先提问，再继续对话",
      "",
      "对话中输入 /status 查看统计，exit 或 quit 退出。",
    ].join("\n"));
    return;
  }
  if (args[0] === "--demo") {
    await runDemo();
    return;
  }

  loadEnvFile();

  // 真实调用必须同时有密钥和模型名；缺一项就立刻失败，避免带着空配置去请求。
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  if (!apiKey || !model) {
    const missing = [!apiKey && "OPENAI_API_KEY", !model && "OPENAI_MODEL"].filter(Boolean).join("、");
    console.error(`缺少 ${missing}。请在项目根目录的 .env 中配置，或用 pnpm demo 离线试跑。`);
    process.exitCode = 1;
    return;
  }

  const llm = createOpenAILlm({
    apiKey,
    model,
    // 未设置 OPENAI_BASE_URL 时，交给适配器使用默认的 OpenAI 地址。
    ...(process.env.OPENAI_BASE_URL ? { baseURL: process.env.OPENAI_BASE_URL } : {}),
  });

  // 入口只组装工具包。简单工具的说明书、注册和执行留在各自的包里。
  const tools = createToolRegistry();
  registerNowTool(tools);
  registerFsTools(tools);

  // 系统提示词段落在这里登记。可用工具列表由组装器按当前注册表自动补上。
  const systemPrompt = createSystemPrompt();
  systemPrompt.add({
    name: "identity",
    text: "你是 my-harness 的助手。回答要准确、简洁。需要当前时间、读取文件或其他工具能力时，先调用工具，再根据工具结果作答。",
  });

  // Agent 只创建一次，后面每一轮都复用同一个 Session，后一轮才能看到前一轮历史。
  const session = Session.open(resolve(".my-harness", "session.jsonl"));
  const agent = createAgent(llm, tools, systemPrompt, session);

  /** 每段新增文字直接接在上一段后面，整轮只补一次换行。 */
  async function ask(text: string): Promise<void> {
    try {
      await agent.followup(text, (part) => output.write(part));
    } finally {
      output.write("\n");
    }
  }

  if (input.isTTY) {
    console.log("输入 /status 查看本地会话，exit 或 quit 结束。");
    console.log("可用工具包括 read_file。读取的内容会写入会话并交给模型。");
  }

  // 启动时如果带了一句话，先当作第一轮，再进入后面的连续输入。
  const firstPrompt = args.join(" ").trim();
  if (firstPrompt !== "") await ask(firstPrompt);

  const rl = createInterface({ input, output });
  // 先把输入行收进队列。模型请求期间如果 stdin 结束，后续行也不会丢。
  const lines = createLineQueue(rl);
  rl.setPrompt("你 › ");
  if (input.isTTY) rl.prompt();
  try {
    for (;;) {
      const raw = await lines.next();
      // stdin 结束且队列已空，按正常退出处理。
      if (raw === undefined) break;
      const line = raw.trim();
      if (line === "") {
        promptIfOpen(rl, lines.isClosed());
        continue;
      }
      if (isExitCommand(line)) break;
      // 本地状态不进入消息历史，也不触发模型请求。
      if (line === "/status") {
        const calls = session.messages.filter((message) => message.role === "tool").length;
        console.log(`本地会话  ${session.messages.length} 条消息 · ${calls} 条工具结果`);
        console.log("保存在 .my-harness/session.jsonl");
      } else {
        await ask(line);
      }
      promptIfOpen(rl, lines.isClosed());
    }
  } finally {
    rl.close();
  }
}

/** readline 还开着时才重新显示输入提示，避免关闭后再 prompt。 */
function promptIfOpen(rl: Interface, closed: boolean): void {
  if (input.isTTY && !closed) rl.prompt();
}

/**
 * 把 readline 收到的行放进队列。
 * 这样即使模型还在回答，后面已经到达的输入也会留下来。
 */
function createLineQueue(rl: Interface): {
  next(): Promise<string | undefined>;
  isClosed(): boolean;
} {
  const pending: string[] = [];
  let closed = false;
  let wake: (() => void) | undefined;

  const notify = (): void => {
    wake?.();
    wake = undefined;
  };

  rl.on("line", (line) => {
    pending.push(line);
    notify();
  });
  rl.on("close", () => {
    closed = true;
    notify();
  });

  return {
    async next() {
      while (pending.length === 0 && !closed) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      return pending.shift();
    },
    isClosed() {
      return closed;
    },
  };
}

/** 判断用户是否要求结束当前对话。 */
function isExitCommand(line: string): boolean {
  const command = line.toLowerCase();
  return command === "exit" || command === "quit";
}

/** 读取项目根目录的 .env。文件不存在时忽略，其它读取错误继续抛出。 */
function loadEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch (error) {
    // ENOENT 表示没有 .env，这时允许改用系统环境变量。
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
  }
}
