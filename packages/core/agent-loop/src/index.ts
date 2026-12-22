/**
 * 默认 Agent 循环：写入用户消息，询问模型；若模型要求调工具，就执行后再问，直到得到文本回复。
 */

import type { Agent } from "@my-harness/core-agent";
import { Session } from "@my-harness/core-session";
import type { Llm } from "@my-harness/llm";

/** 当前内置工具表。现在只有 now，返回当前 ISO 时间。 */
const tools: Record<string, () => string> = {
  now: () => new Date().toISOString(),
};

/**
 * 创建一个绑定了指定模型的 Agent。
 * @param llm 模型适配器，循环只通过它发请求
 */
export function createAgent(llm: Llm): Agent {
  const session = new Session();
  return {
    session,
    async followup(text) {
      session.append({ role: "user", content: text });
      for (;;) {
        // 个人注释：这个循环其实就是一件事。第一，它是无限循环；第二，它判断模型返回结果。
        // 先看有没有工具：有工具就执行工具，并继续下一轮；没工具就把最后结果返回。
        // 同时每一轮的对话内容都通过 session.append 存进会话，然后再进入下一轮或结束。
        const result = await llm.complete(session.messages);
        if ("toolCall" in result) {
          const call = result.toolCall;
          // 先记下助手发起的调用，再记下工具结果，下一轮模型才能看到完整上下文。
          session.append({ role: "assistant", content: "", toolCalls: [call] });
          session.append({
            role: "tool",
            name: call.name,
            toolCallId: call.id,
            content: tools[call.name]?.() ?? `unknown tool: ${call.name}`,
          });
          continue;
        }
        session.append({ role: "assistant", content: result.text });
        return result.text;
      }
    },
  };
}
