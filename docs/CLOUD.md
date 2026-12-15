# Phase 3 · 私有 Studio 同步

浏览器用当前已验证账号的访问令牌访问 Supabase。没有配置时保留游客工作室。登录本身不会上传、删除或合并游客数据。账号与游客的本地库、IndexedDB 和同步基准分别存放。登录后的同步是显式操作，另一台设备也要登录同一账号并点击 **Sync Now**。

## 用户操作

1. 打开 **Sync Studio**。如需把本机游客内容复制到当前账号，选 **Copy Guest Music**，按需勾选音乐资料、录制或偏好，再确认。游客原件保留。没有勾选的内容不迁入。
2. 点 **Sync Now** 发送和接收变更。每次同步包括 Music Profile、自由演奏音色、收藏模板、最近练习、编配版本、编配历史、录制和已完成的录制草稿。未收尾的片段和 Messages 草稿保留在当前设备。
3. 在另一设备登录同一账号再同步。双方独立新增的内容会合并。两边都改过的同一条记录，或一边改名另一边删除的记录，会列在冲突对话框。用户可取消、保留本机冲突项或采用云端冲突项。其他记录照常合并。确认前云端已有新版本时会中止，须重新查看。
4. 从任一设备删除之前已同步的内容，重新同步，其他设备之后同步时也会移除未改动的副本。首次使用的空库不会清空云端。导出重要原件后再进行删除。当前浏览器的本机副本没有额外加密，公用设备不适合保存私人录制。

## 部署边界

在已确认的独立 Supabase 开发项目，核对迁移历史与已有数据后，按 [001](../db/001_foundation.sql)、[002](../db/002_storage.sql)、[003](../db/003_studio_sync.sql) 顺序各应用一次。应用后续安全迁移时也需按文件编号顺序。保持 `lab_private` 不对 Data API 开放。确认 `lab-private` 桶没有公开，未启用匿名用户登录，账号登录的回调地址仅指向预期站点。此流程不需要公开个人主页，私有快照直接归属于 `auth.users.id`。前端只能包含项目 URL 和 publishable key。服务密钥、数据库密码或管理令牌不得放入网页、配置样例、日志或仓库。

- [cloud.js](../assets/lab/cloud.js) 用平台公开项目标识和当前用户的短期 JWT 请求 Data API、存储 API。只允许 HTTPS 或本机回环地址，不跟随跨域重定向，不向 URL 写入令牌，不生成公开链接。前端校验账号一致性，真正的鉴权由平台验证签名、数据库 RLS 和 RPC 实施。参考 [Supabase 密钥说明](https://supabase.com/docs/guides/api/api-keys)、[数据库 RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)、[私有文件权限](https://supabase.com/docs/guides/storage/security/access-control)。
- [sync.js](../assets/lab/sync.js) 只接受账号专属存储键。以本设备上次成功同步的快照为共同基准，比较浏览器和云端的增删改。按 UUID 或收藏模板 ID 合并，最近练习按歌曲与和弦组合去重并保留最近八项。校验编配与本地曲库版本兼容性。同步前后检查并发修改，媒体变化在 IndexedDB 同一事务核对后写入。
- 每位账号一行 `public.studio_snapshots`。当前结构为 `{schema:1,updatedAt,library,takes}`，只保存音乐资料和媒体元数据。它是跨设备同步的私有数据源。现有规范化的编配、偏好、录制与社区表不会因此自动写入，也不能从快照直接公开作品。后续社区发布需要明确用户确认、来源核实及单独的服务端写入流程。
- 仅能读取本人的快照。公开写入口是 security invoker 函数 `save_studio_snapshot`。私有函数验证当前账号、非匿名身份、预期版本、快照格式以及每个录制的归属、字节数和 MIME。使用事务锁与条件写入，每次成功才递增版本，从 1 开始。错误 PT409 表示已有更新，PT422 表示录制缺失或不一致，PT429 表示一分钟内已成功写入 60 次。浏览器限制一次快照请求为 2 MiB，数据库按 jsonb 展开后的文本限制 3 MiB，最多 2000 条录制元数据。媒体字节另存。
- 私有文件名固定为 `<owner UUID>/<take UUID>.media`。上传使用 [Storage 标准上传](https://supabase.com/docs/guides/storage/uploads/standard-uploads)，禁用覆盖。相同路径的重试会下载已有文件并比较大小、类型和 SHA-256。只有相同内容才会继续。其他设备通过[鉴权下载](https://supabase.com/docs/guides/storage/serving/downloads)接收文件并验证摘要。先写文件，再提交快照。删除按相反顺序，数据库策略阻止删除快照仍引用的文件，删除失败保留待重试 ID。通过 [Storage 删除 API](https://supabase.com/docs/guides/storage/management/delete-objects) 处理文件，禁止用 SQL 直接修改存储元数据。
- 在账号删除流程中，先用认证的服务端任务清理该账号所有私有 Storage 对象，再删除 Auth 用户。外键会级联清理快照，不能清理外部文件字节。后续对已发布作品和授权的撤销需单独处理。

## 验证与限制

```sh
node --test tests/cloud.mjs tests/sync.mjs
PGLITE_MODULE=/path/to/pglite/dist/index.js node db/test.mjs
```

- [数据库测试](../db/test.mjs) 在隔离 PostgreSQL 兼容内存库执行迁移和权限检查，包括陌生账号、匿名 JWT、错误版本、大小与 MIME、媒体引用保护、并发冲突、配额与账号删除。Auth、Storage 表和 JWT 身份使用隔离夹具。
- [传输测试](../tests/cloud.mjs) 通过回环 HTTP 检查请求方法、认证头、写入与删除、重复上传校验、重定向、身份过期和错误映射。[同步测试](../tests/sync.mjs) 使用两个测试设备和内存云端，检查合并、冲突选择、草稿排除、摘要、删除重试、登录切换与本地变动。这些检查不代表托管的 Google 登录、邮件投递或真实双人验收。
- 托管验收需使用授权测试账号，在两台设备确认真实登录、首次迁入、选择不迁入、同步后重新打开、播放并核对导出字节、离线冲突和删除。第三个未授权账号应无法取得快照或文件。令牌过期、网络中断或磁盘空间不足时，保留本机副本并重试。
- 当前为手动整库同步。大文件受项目上传限制、网络和浏览器内存制约。单次上传超时或取消后需重试，不支持断点续传。Storage、PostgreSQL、IndexedDB 和 localStorage 无法组成单个原子事务。上传后未提交的对象可能成为孤立文件，未改变录制 ID 时可重试；生产启用前需要按保留期与最新引用清单清理孤立文件，且应建立服务端存储配额与监控。仅凭客户端不能保证云端存储预算。
