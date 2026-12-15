# Phase 3 · 自然语言编配接口

这部分在 Node.js 24 的独立进程中运行，静态网页不能执行后端。应用通过登录态调用一次模型，获取一组有界的编配意图。界面保留本地调节、手动试听和版本比较，未连接服务时不返回替代的 AI 结果。

## 数据流

1. 浏览器经指定的 HTTP 来源发送 `POST /v1/arrange`。请求必须含 Supabase 登录令牌。服务只接受精确匹配的 Origin 和 JSON。最大正文 16 KiB，提示最多 600 个 JavaScript 字符单元。固定上游地址，拒绝重定向。
2. 对官方模板逐字核对目录里的和弦，对自定义乐句调用现有解析器。通过 [Supabase Auth 的用户端点](https://supabase.com/docs/guides/auth/jwts)验证令牌。只有已登录的非匿名用户可用。不信任浏览器提供的用户 ID 或角色，无需服务管理密钥。
3. SQLite 为请求预扣额度。网关仅将用户文字、六项当前设置、可选的音色、风格、手势、速度、音区偏好，以及可简化和可固定食指等能力标记传给模型。不会另行发送歌名、和弦文本、音域上下限、邮箱、登录令牌、录音或用户 ID。用户写进提示的文字会完整发给模型，避免输入私密资料。
4. [OpenAI Responses API](https://developers.openai.com/api/docs/quickstart) 使用单个强制[函数调用](https://developers.openai.com/api/docs/guides/function-calling)。打开严格的[结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs)，禁用并行工具，设置 `store=false`，限制输出为 1,024 个 token。此选项不会替代供应商的数据保留政策。网关不重试，也不把模型返回的自由文本直接显示在页面上。
5. [共享规则](../assets/lab/intent.js)只接受规定字段和枚举。移调是相对半音数，伴奏音区另算。用 `arrange`、`readPose` 和 `chordNotes` 逐步验证编配、双手形状与实际音高映射，防止意外触发自动和弦。没有可核实的旋律时不做精确人声音域匹配。无效、无变化、相互冲突或无法固定右手的结果均会被拒绝。浏览器必须以请求时的原始编配重新执行 `verifyProposal(song, settings, response)`，结果一致后才允许试听和采用。

## 配置和启动

先确认项目所有者已允许模型用量。核对模型账号可用范围、账单和预算上限。这里不自动选用计费模型。将 [变量示例](.env.example) 的值放到后端进程的环境或仅本人可读、位于网站目录之外的本地配置文件。**不要在静态站、Git、前端配置、测试日志或聊天中放入私密 API Key。** 即使 Git 忽略某文件，开发静态服务器仍可能把它提供给访客。

| 变量 | 值 |
| --- | --- |
| `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY` | 与网页相同的开发项目原点和可公开的 `sb_publishable_` 密钥。也认前缀为 `GML_` 的同名变量。托管地址要求 HTTPS，隔离本地 Auth 可用回环地址。 |
| `OPENAI_API_KEY`、`OPENAI_MODEL` | 仅在网关配置。选择该项目有权使用、支持 Responses 严格函数调用的模型。 |
| `ALLOWED_ORIGINS` | 逗号分隔的前端来源，含协议及非默认端口。开发用 `http://127.0.0.1:4178`。不含路径或通配符。 |
| `USAGE_DB_PATH` | 必填，位于网站目录之外的持久化 SQLite 绝对路径。父目录必须存在、可写、仅服务可访问。 |
| `REQUESTS_PER_MINUTE`、`REQUESTS_PER_DAY`、`TOTAL_REQUESTS_PER_DAY` | 默认每个账号每分钟 4 次、每天 20 次，全服务每天 100 次。固定 UTC 窗口，失败的上游请求也会计数。 |
| `PORT` | 未设置时监听 127.0.0.1 的 8787 端口。托管时使用平台指定的端口并监听所有 IPv4 接口。 |

仓库根目录运行以下命令。若授权变量由宿主提供，省略 `--env-file` 选项。网页的本机配置只使用公开的 Supabase 参数及网关地址。

```sh
node --env-file=/absolute/private/path/gateway.env server/main.mjs
# 在另一个终端按工具要求提供两项公开的 GML_SUPABASE_* 参数
GML_AI_URL=http://127.0.0.1:8787 node tools/configure-auth.mjs
```

`GET /healthz` 返回是否已提供必填配置。200 只说明服务已启动并打开额度库，不会向收费接口发出探测请求。缺少配置返回 503。前端在 `GML_AI_URL` 后追加 `/v1/arrange`。身份错误返回 401，无法接受的意图为 422，超限为带 Retry-After 的 429，上游故障为 502。响应只会给出受控的错误说明或可复算的 `{intent,settings}`。

## 持久化和可选部署

- 额度库只保存账号 UUID 的 SHA-256 摘要、UTC 窗口、计数和作用域。每次扣减在同一事务中核对三项额度，下一天首次成功记录时清理旧窗口。限额按请求次数计算，不能替代供应商的费用管理。应用不记录提示、结果、身份令牌或原始上游错误。部署时同样要在代理及监控中关闭请求正文与敏感头日志。
- 当前按单实例、单持久卷使用。多副本必须先更换为共享的原子计数器。请在网关前设置受信代理的容量限制，默认还有每进程每分钟 180 次、最多同时处理 8 次的保护。
- 如选择 Railway，在单独的非生产服务中将构建上下文设为仓库根目录，按[自定义 Dockerfile 文档](https://docs.railway.com/builds/dockerfiles)设置 `RAILWAY_DOCKERFILE_PATH=server/Dockerfile`。使用挂载到 `/data` 的[持久卷](https://docs.railway.com/volumes)，数据库路径设为 `/data/usage.sqlite`。镜像只复制运行必需的模块，启动时设置挂载目录权限后以非特权用户运行 Node。将[健康检查](https://docs.railway.com/deployments/healthchecks)设为 `/healthz`，使用独立的 HTTPS 测试域名。不要在未经确认时创建计费资源或连接正式站。

## 验证范围

```sh
node --test tests/intent.mjs tests/intent-gateway.mjs
```

单元测试及本机 HTTP 测试覆盖 71 个模板步骤、右手约束、缺少旋律、非法参数、客户端重放、拒绝授权、来源、请求大小、上游拒绝、并发额度、重启和跨日恢复。上游 HTTP 仅在隔离测试中注入响应，应用没有模拟账号或替代推理路径。尚需使用独立开发账号验证真实登录、合规授权的模型请求、费用表现和部署容器。请特别测试中英文请求、手动拒绝建议、失效登录态与跨设备版本恢复。
