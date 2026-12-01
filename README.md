# 拾链 LinkHarbor

拾链把网页保存为 Obsidian 笔记，把视频与文档下载到 NAS。下载使用 `yt-dlp` 与 `gallery-dl` 等公开工具，文章提取与 Markdown 转换沿用 Link2Obsidian。

## 统一采集

登录后在「统一采集」提交文章、视频或文档链接，在同一网页切换「Obsidian 笔记」和「下载记录」。下载与笔记服务在同一个 `linkharbor` Docker Compose 项目内通讯。

用「自动识别」提交公开 X 帖子或今日头条链接。检测到视频时加入 NAS 下载队列，纯文字或图文进入 Obsidian。X 的识别使用笔记服务已有的 FxTwitter 公开数据来源，今日头条支持视频专页和能解析到正文或视频的分享链接。

下载的原文件位于 `/downloads/文档` 或 `/downloads/视频`。文档与视频直链只接受公开 HTTP/HTTPS 地址，重定向也执行检查。原文件下载默认上限 4 GiB，由 `NASFLOW_DIRECT_MAX_BYTES` 配置。平台视频沿用现有下载器，进度和失败详情在下载中心查看。

## 当前能力

- 视频与图集链接自动分流
- YouTube JavaScript 挑战支持（Deno + yt-dlp-ejs）
- 下载队列、实时进度和历史记录
- 任务取消、失败重试与可读错误信息
- 服务重启后自动恢复未完成任务
- 可配置并发下载队列
- 画质选择、仅音频模式和自定义保存目录
- 自动写入媒体信息、封面与元数据
- SQLite 持久化
- 订阅、系统设置持久化 API
- 响应式中文 Web 控制台
- Docker Compose 部署
- 管理员登录保护、网页在线播放和限次数/限流量分享
- YouTube 合集目录、选集下载、合集进度与媒体库文件夹分组（[使用说明](docs/youtube-collections.md)）

首次启动会生成管理员账号 `admin`，初始随机密码保存在 NAS 数据目录的
`admin-initial-password.txt`，不会通过网页返回。登录后可在“系统设置 → 登录安全”修改。
详见 [管理员登录说明](docs/admin-login.md) 和 [在线播放说明](docs/media-playback.md)。

## 本地开发

Web 界面：

```bash
npm install
npm run dev
```

下载服务：

```bash
python -m pip install -r server/requirements.txt
uvicorn server.main:app --reload --port 8888
```

## Docker

在 `compose.yaml` 旁创建 `.env`，写入 `L2O_API_TOKEN` 和 `NASFLOW_LINK2OBSIDIAN_TOKEN`，分别使用至少 32 字符的随机值。对同一安装保留这两个值，Compose 会传入对应服务。下载集成令牌只允许向 `/api/integrations/link2obsidian/tasks` 提交下载；控制台使用管理员登录。

按实际情况设置以下变量，再启动 `linkharbor`。镜像支持 `amd64` 和 `arm64`。

| `.env` 配置 | 用途 | 默认值 |
| --- | --- | --- |
| `LINKHARBOR_DOWNLOADS_DIR` | 视频与文档目录 | `/volume2/盘2/media/nas-dl` |
| `LINKHARBOR_VAULT_DIR` | Obsidian 仓库目录 | `/volume2/盘2/ObsidianSync` |
| `LINKHARBOR_DOWNLOAD_DATA_DIR` | 下载记录和账号数据 | `./data/downloads` |
| `LINKHARBOR_NOTES_DATA_DIR` | 文章采集记录 | `./data/notes` |
| `LINKHARBOR_NOTES_TMP_DIR` | 文章采集临时目录 | `./data/notes-tmp` |
| `LINKHARBOR_WEB_PORT` | 控制台端口 | `32180` |
| `LINKHARBOR_API_PORT` | 下载 API 端口 | `18888` |
| `L2O_PROXY_SERVER` | 笔记抓取使用的代理 | 空 |

```bash
docker compose pull
docker compose up -d
```

镜像：

- `ghcr.io/xhui999w/nas-dl-web:latest`
- `ghcr.io/xhui999w/nas-dl-api:latest`

控制台地址为 `http://NAS地址:32180`，下载 API 健康检查地址为 `http://NAS地址:18888/api/health`。笔记服务在项目网络内访问。

### 从旧部署迁移

先备份原 Compose 文件、环境配置和数据目录。将上表的目录变量改为两个旧项目正在使用的绝对路径，确认笔记数据目录可由笔记容器写入。停止旧项目后再启动 `linkharbor`，避免多个服务同时写入同一数据库。核对下载和笔记历史后即可移除旧项目记录，保留原数据目录。

## 路线图

- 订阅定时调度、增量检测与过滤规则
- NFO/XMP 元数据模板
- Cookies 安全管理
- Bark、Server 酱、Webhook 通知
- 下载去重、限速、并发与夜间计划
- 媒体库扫描与重复内容检测

第三方组件说明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

网站兼容性并不等同于绕过登录、会员、地区或 DRM 限制。当前实测矩阵、状态定义和可重复执行方法见 [网站兼容性报告](./docs/SITE_COMPATIBILITY.md)，机器可读结果位于 `tests/site_compatibility/results.json`。

拾链自身代码使用 MIT License 发布。
