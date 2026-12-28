/**
 * Agent 接口包：只定义对外能力，不包含循环实现。
 * 具体怎么调模型、怎么跑工具，由 agent-loop 实现。
 */

import type { Session } from "@my-harness/core-session";

/** 调用方拿到的 Agent 把手。传入用户文本，返回最终助手回复。 */
export interface Agent {
  /** 这个 Agent 自己的会话日志。 */
  readonly session: Session;
  /**
   * 提交一句用户输入，并等待本轮结束。
   * @param text 用户问题
   * @param onText 立即显示新增文字；不影响最终回复和会话记录
   * @returns 最终助手文本
   */
  followup(text: string, onText?: (part: string) => void): Promise<string>;
}
