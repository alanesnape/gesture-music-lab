# Gesture Music Lab — Technical Architecture & Implementation

这是第2/3条开发指令，与上一条完整产品需求共同使用。

## 1. 保留现有技术资产

首先审查真实 GitHub 仓库及正式部署。

复用已经稳定的：

- MediaPipe 双手识别。
- Web Audio 声音合成。
- 五种音色。
- 左右手和弦映射。
- I–V–vi–IV 自动和弦进行。
- Live Camera。
- Starfield。
- Fullscreen。
- 无摄像头试听。

不要为了重构前端而无故修改音乐合成内核。

## 2. 建议技术架构

Frontend：
评估现有 HTML、CSS、JavaScript 是否足以支持完整应用。如果需要迁移至 React / TypeScript 等框架，说明原因并保留稳定乐器模块。

Supabase：
优先评估用于 Auth、PostgreSQL、Storage、Realtime、个人数据、社区及消息。

Railway：
优先评估用于音乐分析、LLM 接口及后端服务。

LLM API：
使用 Structured Outputs 和 Function Calling 实现个性化编配与模板生产。

Browser：
实时手势检测、Ghost Gesture、Web Audio、Canvas、录音录像。

上述服务是建议选型，需根据实际需求验证，不要引入不必要的依赖。

保留现有正式网站 URL。

## 3. Music Engine & Gesture Engine

建立统一的音乐模板数据结构。

包含歌曲、段落、和弦、音高、手势、可选时间数据、模板版本、音色、风格、难度及来源。

实现：

- 准确移调。
- 支持和弦验证。
- 和声简化。
- 手势映射调性搜索。
- 手势切换难度优化。
- 伴奏音区调整。
- 模板版本管理。

可研究动态规划或最短路径算法，优化相邻手势之间的切换成本。

所有 LLM 生成结果必须经过确定性验证。

没有可靠旋律和时间数据时，不得虚构精准音域推荐或音乐时间轴。

## 4. Audio Analysis

评估 librosa、Essentia 或其他适合的音频分析工具。

研究：

- Chroma。
- Key detection。
- Chord recognition。
- Beat tracking。
- Melody extraction。
- Vocal pitch detection。

LLM 不能直接替代可靠的音频分析与音乐计算。

只输入歌名时，如没有可信音乐数据，应明确标注为建议编配。

## 5. Recording Pipeline

构建独立录制输出层，不采用简单的全网页录屏。

使用浏览器支持的 Canvas、Web Audio 和 MediaRecorder 等接口实现音视频组合。

确保 Ghost Gesture 只存在于用户操作层，不进入最终视频。

验证录制同步、浏览器兼容性、停止录制、文件保存和导出。

## 6. 数据库

设计完整且可扩展的数据结构：

- Profiles
- Music Preferences
- Songs
- Templates
- Arrangements
- Arrangement Versions
- Practice Sessions
- Recordings
- Drafts
- Posts
- Likes
- Comments
- Bookmarks
- Follows
- Conversations
- Conversation Members
- Messages
- Notifications
- Connected Music Services

使用真实数据持久化。

实施身份验证、Row-Level Security、资源所有权和消息访问权限。

私人媒体默认使用私密存储。

LLM API Key、数据库管理密钥及第三方服务密钥不能出现在公开前端或 GitHub 仓库中。

实现基本请求验证、速率限制及使用额度管理。

## 7. 初始音乐模板

使用 Remember Me 作为第一个人工整理的音乐模板。

Instrument mapping key：F。

Phrase 1：C → Fm

Phrase 2：C → B♭ → E

Phrase 3：Am → B♭ → C

Phrase 4：F → G → C

右手保持食指竖起，左手负责变化。

所有姿势需与实际源代码核对。

这是简化伴奏，不应声称为原曲的准确转录。

没有准确的时间信息时，先支持自定速度演奏。

## 8. 分阶段开发

Phase 0 — Foundation

代码审查、稳定版本备份、应用架构、数据库设计、Apple-inspired Design System。

Phase 1 — Template Library

可用的模板库、Remember Me、真实试听、搜索、移调、手势映射。

Phase 2 — Assisted Creation

Ghost Gesture、直接辅助演奏、辅助录制、无教学层的视频导出、私人保存。

Phase 3 — Personalization & Accounts

LLM、Music Profile、登录、My Studio、云端同步及编配历史。

Phase 4 — Community

Home、Explore、公开主页、动态发布、点赞、评论、关注、收藏、模板复用、通知及私聊。

Phase 5 — Connected Music

MP3 分析、自动音域匹配、音乐平台授权接入、扩大官方模板库、高级导出及音乐合作。

每个阶段都要形成实际可用的产品，而非静态原型。

不要一次性实现所有模块而忽视底层依赖。

## 9. MVP 验收目标

一个完全不懂乐理的用户能够：

1. 从模板库或社区发现一首歌曲。
2. 使用模板。
3. 调整适合自己的演唱高度和音色。
4. 跟随实时虚线手势直接演奏并录制。
5. 获得没有教学辅助层的真实音视频。
6. 私密保存至 My Studio。
7. 下载或公开发布作品。
8. 让另一位用户使用该共享模板，制作自己的版本。

同时建立基础真实账号、社交互动及私聊能力。

必须以真实端到端测试验证这些功能。

不允许使用虚假用户、假音乐、假 AI 结果或无实际功能的按钮冒充已经完成的产品。
