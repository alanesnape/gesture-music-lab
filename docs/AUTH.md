# 账户与登录

此开发分支提供 Supabase 邮件登录与 Google OAuth。未配置的副本仍可本地创作。当前仓库不含项目连接参数、第三方密钥或示例用户。账户和访客的浏览器数据分开存放。登录成功后可选择复制游客数据，录制需要单独勾选，随后点 Sync Now 才会上传。详见[私人同步设计](CLOUD.md)。

## 开发环境

1. 只使用独立的 Supabase 开发项目。先执行[数据库迁移](DATABASE.md)，再核对[私人 Studio 的策略](CLOUD.md)。在项目的 Connect 面板或 API Keys 页面找到项目根地址和 `sb_publishable_` 开头的 [publishable key](https://supabase.com/docs/guides/api/api-keys)。此标识可由浏览器使用。不要填数据库连接字符串、`sb_secret_`、`service_role`、Google 客户端密钥或模型密钥。
2. 在 [Supabase URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration) 登记本机开发地址，例如 `http://127.0.0.1:4178/`。需要 localhost 时另外登记 `http://localhost:4178/`。使用不同端口要重新登记。客户端会传递精确的返回地址，Site URL 只作默认回退。不要在未获批准的情况下将回调指向正式网站。两种主机名属于不同的浏览器存储范围，登录链接必须用发起登录的同一站点和浏览器配置打开。
3. 在仓库根目录以 Node 24 执行下列命令。只传递浏览器可公开的值。可选的 `GML_AI_URL` 是独立编配网关的根地址，留空时不提供在线编配。

```sh
GML_SUPABASE_URL='https://<project-ref>.supabase.co' \
GML_SUPABASE_PUBLISHABLE_KEY='<publishable-key>' \
node tools/configure-auth.mjs
python3 tools/serve.py --open
```

脚本只写入已忽略的 `assets/lab/config.local.json`。仅 loopback 开发页加载这个文件。运行 `node tools/configure-auth.mjs --clear` 可移除。首次运行不带配置的静态副本时，通用静态服务器可能报告这个可选文件不存在。访客功能照常工作。用户另行批准托管部署后，再在构建副本的 `config.js` 中设置公开默认值，使用新域名的精确 HTTPS 回调地址。该操作不会随开发提交自动发生。

## 本机邮件登录排查

- 本机预览只监听电脑的回环地址。请在启动预览的电脑上用同一浏览器配置申请、收取和打开登录链接。在手机打开 `127.0.0.1` 会访问手机自己。Mac 上 Chrome、Safari、内嵌浏览器以及无痕窗口之间也不共享登录所需的数据。
- 若邮箱已验证但工作室仍未登录，先确认链接是否在原浏览器完成了跳转。新标签页可以使用。已打开的邮件链接不能用来重复登录。[PKCE 返回码](https://supabase.com/docs/guides/auth/sessions/pkce-flow)只可交换一次，有效期为 5 分钟。过期后在原电脑申请一封新邮件，仅打开最新一封。请勿把登录链接或回调地址发给其他人。
- 网页在发信后以及收到 429 时跨标签页限制连续点击 60 秒。该间隔只用于避免重复请求。[Supabase 内置邮件配额](https://supabase.com/docs/guides/auth/rate-limits)为每个项目每小时两封。若已用完，请等额度恢复后只发送一次，期间可继续用游客工作室。换邮箱、反复刷新或换标签页不能重置项目额度。

## 邮箱验证码及链接

当前独立开发项目已登记上述两个精确的本地地址，保持原 Site URL 不变。开发项目内置发件服务只允许团队邮箱，默认两份邮件模板都使用链接。控制台要求先配置自定义 SMTP 才可修改这两份模板。当前不应期待收到数字码。

在 Supabase 的 [Auth 设置](https://supabase.com/docs/guides/auth/auth-email-passwordless) 启用 Email。若允许自助注册，新邮箱首次验证时会创建账户。需要纯验证码体验时，分别编辑 **Confirm sign up** 和 **Magic link or OTP** 的邮件模板，两个正文中都加入 `{{ .Token }}`。例如可写 `<p>Your Gesture Music Lab code is {{ .Token }}</p>`。保留默认链接模板时，使用邮件内的确认链接在原浏览器完成 PKCE 验证。网页兼容这两条路径。不要把收到的验证码或链接提交到仓库、日志或聊天中。

[Supabase 内置邮件服务](https://supabase.com/docs/guides/auth/auth-smtp)的收件对象和发送速率有限。测试时先确认接收人是项目团队中获准使用该邮件服务的成员。面向其他用户开放时，由项目所有者配置获准使用的发件域名及 SMTP。页面提供重发倒计时，真实限额仍由 Auth 服务执行。

## Google 登录

应用仅在项目的公开认证设置确认 Google 已启用时显示入口。按 [Google 接入文档](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) 在 Google Cloud 配置同意屏幕和 Web OAuth Client，登记开发站的 JavaScript Origin 以及 **Supabase 控制台显示的** authorized redirect URI，通常为 `https://<project-ref>.supabase.co/auth/v1/callback`。在测试状态中加入获准测试的账号。将客户端 ID 与 Secret 填入 Supabase 的 Google Provider 设置并启用。Google 返回 Supabase 的地址与 Supabase 返回应用的地址需要分别配置。Google Secret 永远不要进入前端或 GitHub。登录按钮中的标准标志取自 [Google Identity 官方按钮素材](https://developers.google.com/identity/branding-guidelines) 的 Android + Web 浅色版本，仅用于 Google 登录。

## 会话与退出

- 浏览器使用官方 [supabase-js](https://supabase.com/docs/reference/javascript/installing) 2.120.1，以版本和 SHA-384 子资源完整性固定。首次仅查看登录选项不加载 SDK。发起登录、恢复会话或验证回调时按需加载 CDN 脚本，验证失败会拒绝启动。部署的内容安全策略应允许所用 CDN、已批准的 Supabase 和编配服务地址。
- [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) 仅在具有 Web Crypto 的安全上下文启用。回调只向原站根路径发起，去掉查询参数和 hash。应用不接受隐式登录令牌或无近期登录请求的回调。只使用一个待验证的邮件或 Google 流程，重新请求时请使用最新的邮件。
- SDK 维护和刷新浏览器会话。应用取得新令牌后调用服务端 `getUser` 核对身份，才进入相应的私人存储范围。退出通过 [local scope](https://supabase.com/docs/reference/javascript/auth-signout) 撤销当前会话，无需退出其他设备。离线时请确认退出确实成功。退出不等于清除同一浏览器中的账号缓存或已下载文件，共用设备应使用独立的系统或浏览器配置。
- 验证码、登录链接、OAuth 凭据和访问令牌都不进入音乐快照。只有账号所有者可访问云数据，这一边界由数据库 RLS 和 Storage 策略执行。浏览器前端不能替代这些策略。

## 可复现的验证

```sh
node tests/auth-browser.mjs
# 另一个终端先在仓库根目录启动本机服务
node tests/account-browser.mjs 4178
```

需要本机 Chrome 和 Playwright。两个测试只允许在独立上下文中加载固定 SDK，使用隔离的 HTTP 响应，不联系真实邮箱、登录服务、Google 或数据库。离线时可设置 `AUTH_SDK_FILE` 为上述 SDK 的原始 `dist/umd/supabase.js` 文件，全程仍执行浏览器的完整性检查。

认证测试覆盖不配置时的访客路径、真实 SDK 发出的请求、错误验证码、会话校验与刷新、退出、链接与 Google 登录的 S256 PKCE、异常回调清理、原浏览器新标签页登录、跨标签页退出及限流反馈。整站测试通过两个独立浏览器上下文从和弦垫录到真实音频，核对用户主动复制、同步、刷新后的音轨、文件 SHA-256、不同账号隔离和访客原件保留。开发项目的公开提供商发现另行实测，邮箱启用，Google 未启用。上述隔离测试不证明真实登录、邮件送达、Google 授权或两台真实设备的云端传输成功。这些项目要使用本人授权的账号另行验收。
