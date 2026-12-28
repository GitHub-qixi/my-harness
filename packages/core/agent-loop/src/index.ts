/**
 * 默认 Agent 循环：写入用户消息，询问模型；若模型要求调工具，就交给注册表执行后再问，直到得到文本回复。
 */

import type { Agent } from "@my-harness/core-agent";
import { Session } from "@my-harness/core-session";
import type { SystemPrompt } from "@my-harness/core-system-prompt";
import type { ToolRegistry } from "@my-harness/core-tools";
import type { Llm } from "@my-harness/llm";

/**
 * 创建一个绑定了指定模型、工具注册表和系统提示词的 Agent。
 * @param llm 模型适配器，循环只通过它发请求
 * @param tools 工具注册表。循环用它列出说明书并执行模型点名的工具
 * @param systemPrompt 系统提示词组装器。每次请求前按当前工具重新组装
 * @param session 本次对话使用的历史；不传时使用空的内存会话
 */
export function createAgent(llm: Llm, tools: ToolRegistry, systemPrompt: SystemPrompt, session = new Session()): Agent {
  return {
    session,
    async followup(text, onText) {
      // 进程可能在工具调用和结果之间退出。标明结果未知，不擅自重跑工具。
      const last = session.messages.at(-1);
      if (last?.role === "assistant" && last.toolCalls) {
        for (const call of last.toolCalls) {
          session.append({ role: "tool", name: call.name, toolCallId: call.id, content: "工具调用中断，结果未知。" });
        }
      }
      session.append({ role: "user", content: text });
      for (;;) {
        // 个人注释：这个循环其实就是一件事。第一，它是无限循环；第二，它判断模型返回结果。
        // 先看有没有工具：有工具就执行工具，并继续下一轮；没工具就把最后结果返回。
        // 同时每一轮的对话内容都通过 session.append 存进会话，然后再进入下一轮或结束。
        // 每次询问模型时带上注册表里的工具说明书，模型才知道当前能调用哪些工具。
        const schemas = tools.schemas();
        // 系统提示词不写入 session，每次请求现组装，避免循环多轮后在历史里重复堆积。
        const system = systemPrompt.assemble(schemas);
        const result = await llm.complete(system, session.messages, schemas, onText);
        if ("toolCall" in result) {
          const call = result.toolCall;
          // 先记下助手发起的调用，再记下工具结果，下一轮模型才能看到完整上下文。
          session.append({ role: "assistant", content: result.text ?? "", toolCalls: [call] });
          session.append({
            role: "tool",
            name: call.name,
            toolCallId: call.id,
            content: await tools.execute(call.name, call.args),
          });
          continue;
        }
        session.append({ role: "assistant", content: result.text });
        return result.text;
      }
    },
  };
}
