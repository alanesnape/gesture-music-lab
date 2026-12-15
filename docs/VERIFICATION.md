# 2026-12-15 开发验证

开发分支 `dev/consumer-lab-phase-0-1`。本次只改开发分支。正式版本与回退点均保持 [07c6026](https://github.com/alanesnape/gesture-music-lab/commit/07c6026fa07ca730c027055b36fad456cd73456f)。详细限制见[原站审查](AUDIT.md)与[分阶段验收](ROADMAP.md)。

## Phase 0 · 基础

[可运行的独立提交 ef0ecd1](https://github.com/alanesnape/gesture-music-lab/commit/ef0ecd1c6012da3cce9e86fb2ce92707caf65a29) 提供桌面侧栏、移动底栏、Free Play、原版音源和舞台生命周期接口。启动后点 C 可试听，完整舞台可切换音色、背景和全屏。

| 检查 | 实际结果 |
| --- | --- |
| 正式版本 | Chrome 返回 200，24 个不同的已加载文件和基线一致，试听正常结束 |
| 原始资产 | 对比原版，music.js、visuals.js、fullscreen.js 内容不变。instrument.js 增加挂载、释放、点按试听及手势反馈接口 |
| 数据库 | 两次迁移在隔离 PGlite 实例执行，23 张表，65 项断言通过。含跨用户拒绝、私有媒体元数据、会话访问、屏蔽、配额与删除 |
| 设备 | Chrome 实测真实音频非零后恢复静音、更换音色、拒绝摄像头后重试试听、重新挂载和 AudioContext 关闭 |
| 跟踪 | MediaPipe 双手 VIDEO 识别器在浏览器加载并成功关闭。未开启实体摄像头 |

**仍待完成**　真人不同光照和惯用手验证，Safari、iOS、Android 真机测试。托管 Auth、Storage 和 Realtime 的验证需独立开发项目，内存角色测试不等同于云端验收。

## Phase 1 · 模板与演奏

入口默认打开 Explore，让访客直接听音乐。在 Remember Me 选择 Use Template，调整 Higher / Lower、Sound 和伴奏音区，点选任意和弦查看双手，再选择 Start Playing。通过 Save Version 保存的是编配。My Studio 可重新打开、重命名、删除并导出和弦文本。Create 支持自填和弦及 Free Play。Home 当前使用本机最近打开记录与音色偏好，Messages 仅支持本机草稿、复制或调用系统分享。没有假人、假会话、假互动或已上线的 AI 提示。

| 检查 | 实际结果 |
| --- | --- |
| Node 测试 | 17/17 通过，包含 8 项音乐引擎、6 项模板校验、3 项自定速度和频率检查 |
| 模板 | 9 份素材，9 套编配，71 个和弦步骤通过开发检查。Remember Me 为 F 手势映射、4 乐句、11 个和弦、右手只伸食指、无原曲时标 |
| 变调 | 测试 −12 至 +12 半音、低中高三个伴奏音区和完整手势解码。Chrome 实测 C 升至 D♭、Fm 升至 G♭m，降低伴奏八度后根频减半 |
| 浏览器实测 | Chrome 搜索、风格和难度组合筛选、收藏、实际播放和停止、切页无串音、五音色波形与音高、编辑、舞台交接、刷新恢复、导出文件字节、手输校验与简化、无效深链和损坏记录恢复均通过 |
| 布局 | Chrome 的 9 种页面或状态各测 14 种宽度，从 320 到 1536 CSS 像素，共 126 组。复测未发现横向溢出。浅深色 27 组纯色文字与背景配对的最低对比为 5.30:1，图片背景另做目视检查 |
| 试听留样 | 另存的 48 kHz 单声道 WAV 从浏览器试听合成器的限幅器输出采集。Remember Me 约 13.0 秒，Blue Hour 约 15.5 秒，含尾部静音。两份均为模板试听，不是用户真人演奏或录制功能验收 |
| 正式发布检查 | 命令返回 1，唯一阻断项是 Remember Me 的音乐授权尚未核实。检查是手动发布前置步骤，未配置自动部署 |

**仍待完成**　真人验证手势提示与和弦切换的舒适性，扩充经审核的原创及可授权曲库。离线校验器并未接入 LLM。后续按路线做实时虚影、独立音视频录制和媒体草稿、账户与云端、AI 编配、社区私聊、平台授权。完整 MVP 的双人端到端流程尚未通过。

## 如何重跑

应用运行不依赖 Node。测试使用 Node 24、Chrome、Playwright 1.62.1。浏览器用例会新建隔离浏览器上下文，不操作个人数据。除模型加载检查外均可在本地执行。PGlite 安装与命令见[数据库说明](DATABASE.md)。

```sh
node --test tests/music-engine.mjs tests/factory-cli.mjs tests/stage.mjs
node tools/validate-templates.mjs
node tools/validate-templates.mjs --release
# 仅为测试安装 Playwright，不会随网页加载
npm install --ignore-scripts --no-save --package-lock=false playwright@1.62.1
STAGE_CHECK_TRACKER=1 node tests/stage-browser.mjs
# 另一个终端先启动 python3 -m http.server 4178 --bind 127.0.0.1
node tests/library-browser.mjs 4178
```

用户授权之前，不得改变 Pages 正式发布设置、合并主分支、公开社区、代购服务或发布尚未授权的素材。
