# Phase 3 正式站发布

正式地址为 [GitHub Pages](https://alanesnape.github.io/gesture-music-lab/)。源代码和验收文件保留在 `dev/phase-3-personalization`，`main` 用于静态发布。首次切换前的 [备份](https://github.com/alanesnape/gesture-music-lab/tree/archive/pre-consumer-lab-07c6026) 对应 `07c6026fa07ca730c027055b36fad456cd73456f`。不需要改仓库名、DNS 或付费方案。

## 范围

- 8 首原创练习，共 60 个和弦目标。首页使用 Sunroom。未经公开授权的作品留在开发目录中。沿用原项目的作者署名及非商业许可。
- 模板试听、调高、音色、辅助演奏、录音录像、Music Profile、版本比较和本机保存对游客开放。Mac 本地预览和正式站的浏览器存储彼此独立。
- 邮箱登录限项目团队测试。在发起请求的浏览器打开最新一封邮件。使用确切的 HTTPS 返回地址，保留两个本地开发地址。项目默认发信服务有发送限制。对外注册需要配置和验证发件域名及 SMTP。Google 和在线模型尚未启用。
- 私人同步由用户主动发起。使用本人授权的测试账号验证收信、登录、两台设备同步及登出后，才能确认云端流程可用。不要公开会话链接或令牌。数据访问规则、存储生命周期及大规模开放前的检查参见 [账户](AUTH.md) 和 [云同步](CLOUD.md)。

## 生成与检查

使用 Node 24、Chrome 及 Playwright。团队测试模式只从已忽略的本地配置中取项目 URL 和 publishable key。构建会拒绝私有密钥格式。无登录版使用 `--guest`。构建器只接受尚未创建的输出目录，不向线上写入数据。

```sh
mkdir -p ../preview
node tools/build-pages.mjs ../preview/gesture-music-lab --team-email
python3 -m http.server 4387 --bind 127.0.0.1 --directory ../preview
```

另开终端测试。页面测试会拦截写请求，不会向真实邮箱发送邮件或创建用户。桌面录音使用真实 Web Audio 和手动和弦垫。手机采用 Chrome 视口模拟。

```sh
REQUIRE_EMAIL=1 node tests/pages-smoke.cjs http://127.0.0.1:4387/gesture-music-lab/ ../preview-results
```

发布只提交构建输出，不提交本机配置、服务器、数据库脚本或测试产物。先检查新提交的父提交及整个目录，再在获准的版本上快进 main。确认 GitHub Pages 任务成功，检查正式站文件摘要并运行下列测试。

```sh
REQUIRE_EMAIL=1 node tests/pages-smoke.cjs https://alanesnape.github.io/gesture-music-lab/ ../live-results
```

## 回退

记录发布前 main 的完整提交号及发布提交号。若异常，基于当前 main 新建修复分支，对该次静态发布提交执行 git revert，确认内容与预期基线一致后再快进发布。不要强推、重置开发分支、修改备份或删除用户数据。网页回退不改变远端数据库。初始回退基线和浏览器校验见 [AUDIT.md](AUDIT.md)。
