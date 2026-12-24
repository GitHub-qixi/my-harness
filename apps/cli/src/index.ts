/**
 * CLI 入口：读取配置和用户问题，创建真实模型、注册工具与提示词、创建 Agent，打印最终回复。
 * 这里保持很薄，不实现会话、循环或模型协议。具体工具和提示词段落在这里注册。
 */

import { createAgent } from "@my-harness/core-agent-loop";
import { createSystemPrompt } from "@my-harness/core-system-prompt";
import { createToolRegistry } from "@my-harness/core-tools";
import { createOpenAILlm } from "@my-harness/llm-openai";

loadEnvFile();

// 真实调用必须同时有密钥和模型名；缺一项就立刻失败，避免带着空配置去请求。
const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL;
if (apiKey === undefined || apiKey === "") throw new Error("缺少 OPENAI_API_KEY");
if (model === undefined || model === "") throw new Error("缺少 OPENAI_MODEL");

// 命令行参数拼成一句用户问题；没传参数时用默认问题，方便直接跑通。
const prompt = process.argv.slice(2).join(" ") || "现在几点了？";
const llm = createOpenAILlm({
  apiKey,
  model,
  // 未设置 OPENAI_BASE_URL 时，交给适配器使用默认的 OpenAI 地址。
  ...(process.env.OPENAI_BASE_URL ? { baseURL: process.env.OPENAI_BASE_URL } : {}),
});

// 工具只在这里定义一次：说明书给模型，execute 给循环执行。
const tools = createToolRegistry();
tools.register({
  name: "now",
  description: "Get the current time as an ISO-8601 string.",
  parameters: { type: "object", properties: {} },
  execute: () => new Date().toISOString(),
});

// 系统提示词段落在这里登记。可用工具列表由组装器按当前注册表自动补上。
const systemPrompt = createSystemPrompt();
systemPrompt.add({
  name: "identity",
  text: "你是 my-harness 的助手。回答要准确、简洁。需要当前时间或其他工具能力时，先调用工具，再根据工具结果作答。",
});

const reply = await createAgent(llm, tools, systemPrompt).followup(prompt);
console.log(reply);

/** 读取项目根目录的 .env。文件不存在时忽略，其它读取错误继续抛出。 */
function loadEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch (error) {
    // ENOENT 表示没有 .env，这时允许改用系统环境变量。
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
  }
}
