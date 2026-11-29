# 猫咪私人照护工作台

在用户提供的 Antigravity Vite/React 前端基础上接管开发，保留原有米白/深绿视觉、任务阶段与手机底部导航。本次 Codex 完成真实后端、认证权限、私有媒体、维护逻辑、协作消息与部署准备。

## 运行

已带 `dist/` 的私人交付包不需要先安装前端依赖：

```powershell
node server/manage.mjs bootstrap private-data/local-access.txt
node server/app.mjs
```

仅首次无账号时执行 bootstrap，生成的密码只写入指定私人文件。入口为 `http://127.0.0.1:8787/`。也可运行 `启动本地预览.ps1`。保持进程运行才能访问网页和执行提醒扫描。

代码仓库不含住宅资料。私人交付包包含 `private-data/household-seed.json` 与 `private-media/`，首次建库读取正式种子；以后修改由主人管理页保存到数据库。无种子的新克隆只得到空排班通用模板。不要把完整私人交付包上传到GitHub。

## 开发与验证

```text
npm ci
npm test
npm run build
npm start
# 前端开发另开终端：npm run dev（API代理到8787，仅本机）
```

复用现有可用依赖，不必重复安装。Node.js 24的内置SQLite/TypeScript能力为后端运行基础，前端依赖使用锁文件。

- [管理员与照护员说明](docs/ADMIN.md)
- [后端、数据库、权限和部署](docs/DEPLOYMENT.md)
- [数据库结构](docs/schema.sql)

站内通知、SSE和服务端保存是真实实现；手机日历需手动导入；真正手机后台推送未配置。设备动作由人通过原厂APP/现场实际操作，本网站记录协作过程。

正式托管需主人批准主机/域名与账户授权、配置HTTPS及私有数据卷，再做真实手机和双方网络验收。Docker与Compose文件已准备，本次未在本机运行Docker，也没有公开发布。
