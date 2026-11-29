# 后端、数据库、GitHub与部署准备

当前完成本地可运行系统与部署文件；尚未采购服务、授权账户、建立GitHub远程仓库或上线。

## 架构选择

沿用Vite、React、TypeScript与原有CSS视觉系统。Node.js提供同源API、认证、私有媒体、提醒扫描和SQLite持久化，单进程部署即可。两端通过同一个服务器同步；将本机改成云主机后仍使用同一套代码。

| 方案 | 评估 | 本次状态 |
| --- | --- | --- |
| Node.js + SQLite + 私有磁盘 | 无新增商业后端依赖，适合少量主人/照护员；自己负责主机、备份、补丁与可用性 | 已实现并实测 |
| Supabase托管 | 可使用Auth、Postgres RLS、私有Storage；需要项目账户、策略与中国/马来西亚实际网络测试 | 备选，未配置 |
| Supabase自托管 | 可控制数据与域名，但完整Docker服务栈维护工作量高于本项目所需 | 暂不采用 |
| Firebase | 有Auth、数据库和消息生态；FCM网页通知依赖HTTPS、Service Worker与Push API，实际中国线路和手机环境未验证 | 暂不采用 |
| GitHub Pages | 无法运行本项目Node认证API、SQLite和后台队列，静态资产也不应承载住宅媒体 | 不用于正式托管 |

以上访问体验判断是架构取舍，不是境内网络实测结论。没有在中国真实网络或真实手机上验证，不能承诺特定供应商稳定可达。准备正式主机时应在主人境内移动网络与照护员马来西亚网络分别实测登录、图片、12段视频与反馈提交，再决定地区和供应商。没有购买任何主机、域名或收费通知服务。

资料依据：[Supabase私有桶](https://supabase.com/docs/guides/storage/buckets/fundamentals)、[Storage访问策略](https://supabase.com/docs/guides/storage/security/access-control)、[Supabase自托管](https://supabase.com/docs/guides/self-hosting)、[Firebase网页消息](https://firebase.google.com/docs/cloud-messaging/web/get-started)。

## 数据库与权限

实际表结构在 `docs/schema.sql`，核心表：

- `portal`：业务文档与全局修订号，包含排班、内容配置、单场进度。低流量单家庭采用JSON文档，便于备份和迁移。
- `users`：主人/照护员角色、独立随机盐和scrypt密码哈希、启用状态。
- `sessions`：仅保存会话令牌的SHA-256哈希、CSRF令牌和12小时到期时间；浏览器只持有HttpOnly、SameSite=Strict会话Cookie。生产额外设置Secure。
- `uploads`：文件元数据、类别和所属上门记录；文件保存在非公开目录。
- `notifications`：持久消息、去重键、处理状态、发送尝试与重试时间。
- `audit`：实际登录、配置更新、进度、媒体与远程确认操作记录；不记录明文密码。

SQLite没有Web客户端直连入口，也没有Postgres式RLS；权限由API在服务端逐路由实施。主人可修改配置、媒体库、导出数据、处理异常和确认远程动作；照护员仅能读取家庭资料、写现场记录和发配合请求。两角色都不能绕过强制安全条件。所有SQL参数化。

媒体及前端构建资产均通过同一认证服务读取，视频支持鉴权后的HTTP Range。禁止把 `private-media/` 配置成Caddy/Nginx静态目录，也不要设置公开CDN。原有住宅文件未上传到任何云服务。通过登录后下载的用户仍可自行保存文件，本系统不提供DRM。

数据盘目前没有应用层加密，应使用受保护的系统账户和私有备份。SQLite已启用WAL与外键；单实例适用，不可把同一个SQLite文件挂载给多副本节点。当前本机Node为24.14.0，其 `node:sqlite` 会显示实验特性提示，已通过本次测试；部署使用其他24.x版本时须重新执行测试。[Node版本对应SQLite说明](https://nodejs.org/download/release/v24.14.0/docs/api/sqlite.html)。

## API

| 路由 | 权限 / 用途 |
| --- | --- |
| `POST /api/login`、`GET /api/session`、`POST /api/logout` | 登录、CSRF与登出 |
| `GET /api/state`、`GET /api/events` | 双角色读取、SSE变更通知 |
| `PUT /api/config` | 主人；全局修订号冲突检测 |
| `PATCH /api/visits/:id/progress` | 双角色；单场时间戳冲突检测与安全检查 |
| `POST /api/remote` | 双角色请求；只有主人能确认真实处理结果 |
| `POST /api/issues/resolve` | 主人处理异常 |
| `POST /api/upload` | 私有附件；素材库替换仅主人 |
| `GET /api/media/:file` | 登录后读取、视频Range |
| `GET /api/calendar.ics` | 登录后下载私人日历 |
| `GET /api/export` | 主人业务数据导出 |

POST/PATCH/PUT需要会话、CSRF头及同源校验。服务默认只监听127.0.0.1；开发Vite仅供本机使用，不作为正式托管。生产必须设置HTTPS的 `PUBLIC_ORIGIN`。登录有失败次数限制，文件请求有类型/体积限制。错误不泄露数据库或秘密内容。

## GitHub版本管理

本地Git版本管理与隐私扫描用于保存代码。实际住宅种子放在 `private-data/household-seed.json`，照片视频在 `private-media/`；数据库、会话、凭据、旧交接资料、QA截图均被忽略。Git中的默认种子是无住宅资料模板；自动测试用2036年的虚构日期。不能只克隆代码就自动取得住宅资料。

本机存在GitHub CLI，但未登录。本次没有创建仓库或推送。主人授权登录后，推荐创建私有仓库并推送代码：

```text
gh auth login
node scripts/privacy-check.mjs
gh repo create cat-care-portal --private --source=. --remote=origin --push
```

账户授权必须由主人完成；现有仓库时使用实际远程地址，不重复创建。推送前确认仓库私有，检查 `git diff --cached`。不要运行 `git add -f private-data` 或上传本次私人交付ZIP。`.gitignore`是防误操作措施，不是安全认证；公开发布前仍需人工隐私检查与主人确认。

## 正式部署步骤（尚未执行）

1. 主人选择并批准主机地区、费用、域名及保存住宅资料的服务；完成账户授权。远程入口保持真实登录控制，不能以难猜网址代替权限。
2. 在服务器放入代码；私下传输正式种子和处理后的私有素材。新环境先只复制 `household-seed.json` 与媒体，不带本机演示账号、会话或测试数据库。数据目录只对服务账户可读写。
3. 准备Node.js 24，先运行 `npm ci`、`npm test`、`npm run build`；源码使用Node内置TypeScript擦除，运行时无需另一个后端依赖栈。
4. 创建正式独立账号。数据目录包含正式种子时第一次初始化会读取种子；以后数据库为事实来源，修改种子不会覆盖已存在数据库。通过管理页更新内容。
5. 若采用Docker，项目提供 `Dockerfile`、`compose.yaml` 和 `deploy/Caddyfile`。复制 `.env.example` 为未跟踪的 `.env`，填写真实 `CARE_DOMAIN`；Linux绑定目录需让容器用户UID1000可读写。配置域名解析、80/443端口与HTTPS后运行Compose。Caddy只反向代理API，不直接暴露文件目录。
6. 配置每日SQLite一致性备份与私有媒体备份，保留多个版本，测试恢复。设置主机重启后服务自动恢复。公网关闭开发端口、数据库端口及文件分享。
7. 上线前检查主人/照护员账号、匿名拒绝、URL越权、上传、Range、SSE、并发冲突、日期提醒和真实手机网络；完成隐私审查并取得主人确认，再对外启用正式入口。

本机没有可用Docker命令，本次未构建镜像或运行Compose；这些文件是部署准备材料，不代表部署测试通过。[Caddy请求体限制文档](https://caddyserver.com/docs/caddyfile/directives/request_body)。

## 真正后台提醒配置

当前实际启用：服务端每分钟扫描并持久化站内提醒，任务变更即时生成消息；进程停止时不运行。重新启动后会按当前日期补记未完成提醒。默认暂定提醒时间09:00，可在管理页更改。

当前实际未配置：手机后台Push、短信、微信通知、外部Webhook接收方。浏览器不请求系统通知权限，不注册虚假推送开关。

已有的通用Webhook出口配置：

```text
NOTIFICATION_WEBHOOK=https://你的已授权HTTPS接收端
WEBHOOK_TOKEN=仅服务端保存的接收端令牌（可选）
```

请求为JSON：`{eventId,event,title,message}`，可选Bearer令牌；只发送“工作台有新消息”的通用内容，不包含住宅图片、位置、日程、异常详情或密码。接收端需要再对接主人选择的手机消息渠道；不能把任意微信/钉钉Webhook直接填入并假定格式兼容。外部服务需返回2xx才记录“已接受”，最多重试8次并指数退避。2xx仅证明接收服务接受，不等于手机已收到。

具体配置需主人确认渠道及接收人，取得该服务HTTPS地址和授权，配置转发规则，再做“手机锁屏、网页关闭、双方实际网络”的端到端测试。本次没有发送任何真实外部通知，也没有开通收费服务。
