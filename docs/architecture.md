# 读一次 Agent 循环

[回到项目](../README.md) · [在终端观察](../apps/cli/src/demo.ts) · [流式输出源码](../packages/llm/llm-openai/src/stream.ts)

从一条「现在几点？」开始。第一次请求模型时，会话只有一条用户消息。模型提出 `now` 调用，循环写入工具请求和结果。第二次请求携带三条历史消息，得到最终回答，内存中一共四条消息。系统提示词按轮次单独生成。

## 代码放哪

- `apps/cli`：启动入口，负责读配置、组装工具包和提示词段落，并循环读取用户输入
- `packages/core/session`：会话消息、本地追加写入和历史恢复
- `packages/core/agent`：Agent 对外接口
- `packages/core/agent-loop`：默认循环
- `packages/core/tools`：工具注册、列出 schema、按名字执行
- `packages/tool-now`：`now` 工具
- `packages/fs/tool-fs`：`read_file` 工具
- `packages/core/system-prompt`：组装系统提示词和当前可用工具
- `packages/llm/llm`：模型接口
- `packages/llm/llm-openai`：OpenAI 兼容 HTTP 调用

一次运行的路径是：CLI 创建工具表，挂上 `now` 和 `read_file`，再登记提示词并创建一次 Agent，然后循环读取用户输入。每一轮都把用户消息写入同一个 session，再把系统提示词、会话历史和工具说明书发给模型。模型若要求调工具，循环执行后把结果写回 session，继续问模型，直到得到文本回复。

## 工具怎么拆

沿用 DSH 的工具组织方式。

- 简单工具单独成包。说明书、注册和执行放在同一个工具包里。现在的 `now` 和 `read_file` 都属于这一类。
- `packages/core/tools` 只做注册表，不写具体工具。
- CLI 只组装工具包，不内联工具实现。
- 文件系统这类能力，要等到出现写文件、换后端或沙箱，并且会被多个工具共用时，再拆成定义、本地实现和工具消费。当前只有读文件，先不拆这层。


## 恢复与中断

`Session.open` 逐行读取记录，恢复时不会重新写入旧消息。发现不完整的末行会停止，避免在损坏的数据后继续追加。已发起工具调用但缺少结果时，下一轮标记为结果未知，不自动重复执行。

SSE 输出按片段显示，工具参数收齐后才执行。流提前结束时，已经显示的文本不会当作完整消息写入。见[会话实现](../packages/core/session/src/index.ts)和[协议适配器](../packages/llm/llm-openai/src/index.ts)。
