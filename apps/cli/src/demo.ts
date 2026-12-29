import { createAgent } from "@my-harness/core-agent-loop";
import { createSystemPrompt } from "@my-harness/core-system-prompt";
import { createToolRegistry } from "@my-harness/core-tools";
import { createMockLlm, type Llm } from "@my-harness/llm";
import { registerNowTool } from "@my-harness/tool-now";

/** 演示只注册时钟。用内存会话观察真实工具循环，不加载文件工具或 API 配置。 */
export async function runDemo(): Promise<void> {
  const tools = createToolRegistry();
  registerNowTool(tools);
  const mock = createMockLlm();
  let turns = 0;
  const observed: Llm = {
    complete(...args) {
      turns++;
      return mock.complete(...args);
    },
  };
  const agent = createAgent(observed, tools, createSystemPrompt());
  await agent.followup("现在几点？");

  // 从运行后的消息生成输出，时间、调用名和数量均取自这一次会话。
  console.log("离线演示 · 模拟模型 · 本机时钟 (UTC)\n");
  for (const message of agent.session.messages) {
    if (message.role === "user") console.log("提问  " + message.content);
    else if (message.role === "tool") console.log("返回  " + message.content);
    else if (message.toolCalls) {
      for (const call of message.toolCalls) console.log("调用  " + call.name + "(" + call.args + ")");
    } else console.log("回答  " + message.content);
  }
  const calls = agent.session.messages.filter((m) => m.role === "tool").length;
  console.log(`\n模型请求 ${turns} 次 · 工具执行 ${calls} 次 · 会话仅存在内存中`);
}
