# 配置说明

### 接入 nas-dl 下载中心

先更新 nas-dl 的 API 服务。在 nas-dl 中设置 `NASFLOW_LINK2OBSIDIAN_TOKEN`，使用至少 32 个字符的随机值。Link2Obsidian 的 `L2O_NAS_DL_TOKEN` 使用同一值，`L2O_API_TOKEN` 继续用于网页和原采集 API。新增这几项后重新创建容器。

| 配置项 | 用途 |
| --- | --- |
| `L2O_NAS_DL_URL` | Link2Obsidian 容器能访问的 nas-dl API 地址，例如 `http://nasflow-api:8888`（同一 Docker 网络）或 NAS 的 `18888` 端口 |
| `L2O_NAS_DL_DASHBOARD_URL` | 可选，浏览器访问的 nas-dl 下载中心地址 |

启用后首页可选择「自动识别」「存为笔记」或「下载原文件」。自动识别支持 YouTube、哔哩哔哩、抖音、TikTok、Instagram Reels 的单条视频链接，以及 PDF、Office、CSV、EPUB 等文档和 MP4 等视频直链。对没有扩展名的链接会尝试读取响应头。X 帖子默认走笔记流程，明确是视频时可以选择下载。下载进度在 nas-dl，文章仍按平台和收藏时间写入 Vault。原 `/api/clips`、`/api/tasks` 保持笔记功能，自动识别使用 `POST /api/capture`。

复制模板：

```bash
cp .env.example .env
```

Docker Compose 会读取 `.env`。修改配置后运行：

```bash
docker compose up -d
```

## 服务

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `L2O_HOST` | `0.0.0.0` | 容器内监听地址 |
| `L2O_PORT` | `8080` | NAS 对外服务端口 |
| `L2O_LOG_LEVEL` | `info` | 日志级别 |
| `L2O_API_TOKEN` | 空 | 所有 `/api/*` 请求的 Bearer Token，Docker Compose 必填 |

部署前生成一个长随机 Token。在首页输入，或发送 `Authorization: Bearer <token>`。首页、静态资源及 `/health` 公开；独立 Node 运行时留空可保持旧版无鉴权兼容，只用于可信网络。远程访问需 HTTPS；更换 Token 后重启服务。

## 存储

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `L2O_VAULT_HOST_PATH` | `./vault` | NAS 上真实 Vault 路径 |
| `L2O_DATA_HOST_PATH` | `./data` | NAS 上持久运行数据 |
| `L2O_TMP_HOST_PATH` | `./tmp` | NAS 上临时目录 |
| `L2O_VAULT_PATH` | `/vault` | 容器内 Vault 路径，通常不改 |
| `L2O_OUTPUT_DIR` | `Clippings` | Vault 内 Markdown 根目录 |
| `L2O_ATTACHMENTS_DIR` | `Attachments` | Vault 内附件目录 |
| `L2O_DATA_PATH` | `/app/data` | 容器内数据目录 |
| `L2O_TMP_PATH` | `/app/tmp` | 容器内临时目录 |
| `L2O_PLUGINS_PATH` | `/app/plugins` | 容器内网站插件目录 |

`L2O_OUTPUT_DIR` 和 `L2O_ATTACHMENTS_DIR` 必须是 Vault 内的相对路径。

## 网页处理

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `L2O_TIMEZONE` | `Asia/Shanghai` | Chromium 时区 |
| `L2O_LANGUAGE` | `zh-CN` | Chromium 和提取器语言 |
| `L2O_WORKER_CONCURRENCY` | `1` | 预留；V0.2 使用单个持久化工作线程 |
| `L2O_PAGE_TIMEOUT_MS` | `30000` | 页面加载超时 |
| `L2O_PROXY_SERVER` | 空 | 可选支持 CONNECT 的 HTTP/HTTPS 代理，仅供声明需要代理的网站插件使用；不支持 SOCKS |
| `L2O_IMAGE_TIMEOUT_MS` | `15000` | 单张图片下载超时 |
| `L2O_MAX_IMAGES` | `100` | 单篇文章最大图片数量 |
| `L2O_MAX_IMAGE_BYTES` | `20971520` | 单张图片最大字节数，默认 20 MB |
| `L2O_DUPLICATE_POLICY` | `skip` | `skip` 跳过（默认）、`overwrite` 覆盖、`suffix` 另存；请求 `policy` 可覆盖 |
| `L2O_DEFAULT_CATEGORY` | `生活经验` | 无主题命中时的目录 |

## AI

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `L2O_AI_ENABLED` | `false` | 是否启用 AI |
| `L2O_AI_PROVIDER` | `ollama` | `ollama` 或 `openai-compatible` |
| `L2O_AI_BASE_URL` | Ollama 宿主机地址 | API 基础地址 |
| `L2O_AI_MODEL` | `qwen3:8b` | 模型名 |
| `L2O_AI_API_KEY` | 空 | 云端或本地 API 密钥 |
| `L2O_AI_TIMEOUT_MS` | `60000` | AI 请求超时 |
| `L2O_AI_MAX_CONTENT_CHARS` | `12000` | 发送给模型的正文字符上限 |

AI 默认关闭。云端模式会把文章标题、来源和部分正文发送给配置的服务商。
详细说明见 [AI 模块](ai.md)。

## 最小配置

```env
L2O_PORT=8080
L2O_API_TOKEN=替换成你自己生成的长随机字符串
L2O_VAULT_HOST_PATH=/volume1/Obsidian/MyVault
L2O_DATA_HOST_PATH=/volume1/docker/link2obsidian/data
L2O_TMP_HOST_PATH=/volume1/docker/link2obsidian/tmp
L2O_AI_ENABLED=false
```

建议先用最小配置验证采集，再启用 AI 或调整超时。

## V0.2 任务与迁移

需要 Node 22.13+，使用内置 SQLite，不需额外数据库服务。`L2O_DATA_PATH` 下保存 `tasks.sqlite`、WAL 和 SHM 文件，只保存任务元数据与 URL/文件索引，正文始终在 Vault。data 目录需可写且持久挂载，停服务后一起备份 Vault 和 data。

首次启动扫描旧笔记建立索引，不改变旧文件；后续查重直接查数据库，只检查索引文件是否存在。外部新增、移动或修改笔记后，停服务、备份并移走数据库及 WAL/SHM 文件，再重启重建（历史重置）。一个 data 目录只供一个实例使用；更换 Vault 挂载时使用新的 data 目录。

待处理任务重启继续，处理中任务标记失败并允许手动重试。重试创建独立历史。覆盖保留原路径和分类目录，完成提取后替换原文件；每次抓取使用独立附件目录，不自动清理旧附件。

用户网页、浏览器子资源和图片跳转均限制为公网 IP；本机、局域网、链路本地、保留地址及混合 DNS 结果会被拒绝。出站代理连接到校验后的 IP，防止 DNS 重绑定；最终页面地址再次校验。管理员设置的 AI 地址不受网页 SSRF 规则限制，可继续使用局域网 Ollama。


### X 抓取备用来源

X 原页访问失败时，默认通过 FxTwitter (`https://api.fxtwitter.com/status/<帖子ID>`) 获取公开帖文全文和图片。仅发送帖子 ID，不发送 Token、Cookie 或登录凭据。笔记注明来源，保留 X 原链接；图片本地化，视频仅保留链接。第三方服务可用性不保证，私密或已删除帖子仍会失败。

`L2O_X_FALLBACK_ENABLED=false` 可禁用备用来源；Docker 用户需将该变量加入 Compose environment 并重新创建容器。


新增笔记按平台目录归档；文件名时间使用 `L2O_TIMEZONE`。`L2O_DEFAULT_CATEGORY` 仅供主题标签推断兼容使用，不控制保存目录。AI 的分类建议不再改变保存目录。已有笔记不自动移动，覆盖时保留路径和收藏时间。


### 整理已有文章

先停止服务，在 NAS 主机使用 Python 3.9+ 执行 `scripts/migrate-platform.py --vault /真实Vault路径 --db /真实data路径/tasks.sqlite` 预览。确认后加 `--apply --backup /Vault以外的全新备份目录`。脚本保留正文、附件引用和收藏时间，更新笔记索引及所有相关任务路径；缺少日期或来源的文件跳过并报告。不遍历符号链接，不覆盖同名文件。备份包含原文件、数据库快照和路径清单，发生操作错误自动回滚。附件目录不移动。执行期间保持服务停止，完成后启动服务。Windows 使用 IANA 时区需安装 tzdata；NAS 主机通常自带时区库。已有 aliases 原样保留，没有 aliases 的笔记补充旧文件名别名。
