/**
 * 面向模型的当前时间工具。这是简单工具：说明书、注册和执行放在同一个包里。
 */

import type { ToolRegistry } from "@my-harness/core-tools";

/**
 * 把 now 注册进工具表。启动时由入口调用一次。
 * @param tools 工具注册表
 */
export function registerNowTool(tools: ToolRegistry): void {
  tools.register({
    name: "now",
    description: "Get the current time as an ISO-8601 string.",
    parameters: { type: "object", properties: {} },
    execute: () => new Date().toISOString(),
  });
}
