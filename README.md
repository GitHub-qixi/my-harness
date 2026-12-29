# my-harness

一个能在终端里观察工具调用的 TypeScript Agent。问一句「现在几点？」，看看为什么只读一次时钟，却要请求两次模型。

[循环源码](packages/core/agent-loop/src/index.ts) · [会话恢复](packages/core/session/src/index.ts) · [架构说明](docs/architecture.md) · [实验笔记](https://github.com/GitHub-qixi/GitHub-qixi/blob/main/notes/agent-loop.md)

## 先跑一次，无需密钥

用 Node.js 26.13.1+ 和 pnpm 11.28.5，在仓库根目录运行。

```sh
pnpm install --frozen-lockfile
pnpm demo
```

```text
提问  现在几点？
调用  now({})
返回  2026-12-29T02:05:38.784Z
回答  现在是 2026-12-29T02:05:38.784Z

模型请求 2 次 · 工具执行 1 次 · 会话仅存在内存中
```

演示用[模拟模型](packages/llm/llm/src/index.ts)请求[本机时钟](packages/tool-now/src/index.ts)，每次得到实际 UTC 时间。会话只在内存中，演示不读取 `.env` 或历史文件。

## 连接模型

在根目录创建 `.env`，设置 `OPENAI_API_KEY` 和 `OPENAI_MODEL`。可用 `OPENAI_BASE_URL` 指定受信任的服务地址。服务需要支持 Chat Completions 流式响应和工具调用。

```sh
pnpm dev
```

输入 `/status` 查看消息和工具结果计数，`exit` 或 `quit` 退出。再次启动会自动续聊。同一目录同时只运行一个 CLI。

**注意文件权限。** 联网模式注册了 `read_file`。模型可请求读取当前进程有权访问的文本文件，结果会写入 `.my-harness/session.jsonl` 并传给所选模型。请使用隔离的测试环境。退出后可移走会话文件以重新开始。

## 当前进度

参考 DeepSeek Harness 的架构，已实现 [SSE 流式输出](packages/llm/llm-openai/src/index.ts)、[工具注册](packages/core/tools/src/index.ts)和 [JSONL 会话恢复](tests/session-cli.test.mjs)。实现和拆包原则见[架构说明](docs/architecture.md)。

## 下一步

用 `pnpm typecheck` 和 `pnpm test` 复现 [#5 流式输出](https://github.com/GitHub-qixi/my-harness/issues/5) 的断流、分块和重启场景。测试无需密钥。
