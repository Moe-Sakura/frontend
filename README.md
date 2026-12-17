# SearchGal Frontend

> Galgame 聚合搜索前端 - 基于 React 19 + TypeScript + Cloudflare Kumo

[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-149eca.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-blue.svg)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.3-38bdf8.svg)](https://tailwindcss.com/)

🌐 **在线访问**: [searchgal.top](https://www.searchgal.top)

## ✨ 特性

- 🎮 **聚合搜索** - 整合多个 Galgame 资源站点的搜索结果
- 🚀 **流式响应** - SSE 实时流式显示搜索进度和结果
- 🏷️ **智能标签** - 自动标注资源特性（直接下载、需登录、BT/磁力等）
- 📚 **游戏信息** - 集成 VNDB 数据库，显示游戏详情和截图
- 🤖 **AI 翻译** - 在作品介绍中手动翻译简介、标签和语录
- 💬 **评论系统** - 基于 Artalk 的评论功能
- 🖼️ **随机背景** - 可自定义图片来源的随机背景
- 📱 **响应式设计** - 完美适配桌面和移动设备
- ⚡ **性能优化** - 加载进度条、图片预览
- 📲 **PWA 支持** - 可安装为桌面或移动应用

## 🛠️ 技术栈

### 核心框架
- **React 19 + React Router 8** - 客户端单页应用
- **Motion** - 首页入场、背景运镜、结果卡和弹窗进出动画，支持站内动效开关与系统减少动态效果设置
- **Paraglide** - 简体中文、日语和英语，消息文件位于 `messages/`
- **TypeScript 7** - 类型安全的 JavaScript 超集
- **Vite 8** - 下一代前端构建工具

### UI 框架
- **Tailwind CSS 4** - 实用优先的 CSS 框架
- **[Cloudflare Kumo](https://kumo-ui.com/)** - 组件基础
- **[Phosphor Icons](https://phosphoricons.com/)** - 界面和站点图标
- **[Inter](https://rsms.me/inter/)** - 站内托管的可变字体，中日文使用系统字体回退

### 功能库
- **Artalk** - 评论系统
- **Prism** - 自定义代码语法高亮

### API 集成
- **Cloudflare Workers API** - 搜索聚合后端
- **VNDB API** - 游戏数据库
- **AI Translation API** - 智能翻译服务

## 📦 安装

### 前置要求
- Node.js 26
- Bun 1.4

### 克隆项目
```bash
git clone https://github.com/Moe-Sakura/frontend.git
cd frontend
```

### 配置环境变量
```bash
# 复制环境变量模板
cp .env.example .env

# 根据需要修改 .env 文件中的配置
# 详见 docs/ENV_GUIDE.md
```

### 安装依赖
```bash
bun install --frozen-lockfile
```

## 🚀 开发

### 启动开发服务器
```bash
bun run dev
```

开发环境的 `/api/translate` 使用同一份 Pages Function。要测试实际翻译，在本地 `.env.local` 配置测试用的 `CHOOSEC_API_KEY`。缺少测试密钥时，接口返回 503。

### 构建生产版本
```bash
bun run build
```

### 预览生产构建
```bash
bun run preview
```

### 检查与测试

```bash
bun run check  # TypeScript 类型检查和 Biome
bun run test   # Vitest
```

## 📁 项目结构

```
frontend/
├── public/              # 静态资源
│   ├── favicon-*.png   # 网站图标
│   ├── manifest.webmanifest # PWA 安装清单
│   └── sw.js           # 旧 Service Worker 退役入口
├── src/
│   ├── api/            # API 接口
│   │   └── search.ts   # 搜索和 VNDB API
│   ├── react/          # React 页面、状态和 Cloudflare Kumo 组件
│   │   ├── main.tsx    # 客户端入口
│   │   ├── SearchPage.tsx
│   │   └── searchSession.ts
│   ├── styles/         # 主题和全局样式
│   ├── utils/          # 存储、主题和格式化
│   └── types/          # TypeScript 类型定义
├── index.html          # HTML 模板
├── vite.config.ts      # Vite 配置
├── package.json        # 项目配置
└── tsconfig.json       # TypeScript 配置
```

## 🎯 核心功能

### 1. 聚合搜索
- 支持游戏和补丁两种搜索模式
- SSE 流式实时显示搜索进度
- 多平台并行搜索，结果即时展示

### 2. 智能标签系统
根据 [Cloudflare Workers API](https://github.com/Moe-Sakura/SearchGal) 规范，自动标注资源特性：

| 标签 | 含义 | 说明 |
|------|------|------|
| 🟢 直接下载 | NoReq | 无需登录/回复即可下载 |
| 🔵 需登录 | Login | 需要账号登录 |
| 🟡 需付费 | LoginPay | 需登录且支付积分 |
| 🟣 登录+回复 | LoginRep | 需登录并回复/评论 |
| 🔷 需回复 | Rep | 需回复但无需登录 |
| 🎀 自建盘 | SuDrive | 自建网盘盘源 |
| ⚡ 不限速 | NoSplDrive | 不限速网盘（Onedrive/Mega） |
| 🟠 限速盘 | SplDrive | 限速网盘（百度/夸克/天翼） |
| 🔵 混合盘 | MixDrive | 混合网盘盘源 |
| 🟣 BT/磁力 | BTmag | BT 或磁力链接 |
| 🔴 需代理 | magic | 需要代理访问 |

### 3. 游戏信息展示
- 集成 VNDB 数据库
- 显示游戏封面、截图、标题、别名
- 游戏时长评估
- 角色、语录和 PV 在打开作品面板时加载。手动翻译的内容在当前页面内复用，作品查询和详情缓存有效期为 30 分钟。

### 4. 随机背景系统
- 每 30 秒预加载下一张图，加载成功后再切换
- 按输入框作品名、暗色模式和手机竖屏请求合适的图片。加载失败时逐步去掉筛选参数
- 自定义图源同样会收到作品名。下载受限时可以打开原图手动保存

### 5. 评论系统
- 基于 Artalk 的现代化评论系统
- 支持 Markdown 语法
- 表情包支持
- 嵌套回复

### 友链图标

将图标原文件放在 `public/friend-icons/original/`，文件名使用小写字母、数字和连字符，每个文件名主干对应一套图标。在 `src/data/friends.json` 的 `logo` 中填写站内路径，例如 `/friend-icons/original/vndb.ico`。不同友链可以共用同一张图。新增 SVG 时只保留不含脚本和外部引用的静态文件。

更新图标时，在安装了 libvips 的环境执行 `node scripts/generate-friend-icons.mjs`，将原图、生成的图片和 `src/data/friend-avif.json` 清单一并提交。需要支持 WebP、AVIF 和 ICO 解码（本次使用带 ImageMagick 的 libvips 8.18.5）。日常构建无需安装图像工具或访问图源。

SVG 直接使用本地原图，不生成位图副本。位图生成时逐张比较文件大小，移除大于 WebP 的 AVIF。清单内的图标依次尝试 AVIF、WebP 和原图，其余位图直接从 WebP 开始。两种压缩图的质量均为 70，最长边 160 像素，小图不放大。原图为 WebP 或 AVIF 时另生成兼容 PNG。全部失败后使用站内占位图。

## 🔧 配置

### API 端点配置

搜索请求、设置里的默认节点和故障回退都使用 `VITE_API_BASE_URL`。生产环境默认连接 `https://cf.api.searchgal.top`。用户选择的节点或分享链接中指定的 `api` 优先。

### 本地开发 API

在 SearchGal 后端仓库启动本地 Worker。

```bash
bun run dev --local --ip 127.0.0.1 --port 8787
```

在前端仓库运行 `bun run dev`。`.env.development` 默认使用 `http://127.0.0.1:8787`，游戏搜索走 `/gal`，补丁搜索走 `/patch`。如需预览同样的开发配置，运行 `bun run build --mode development` 后再启动预览。远程开发时需将浏览器本机的 8787 端口转发到开发机的同一端口。

## 🌐 部署

### Vercel
```bash
# 安装 Vercel CLI
npm i -g vercel

# 部署
vercel
```

### Netlify
```bash
# 安装 Netlify CLI
npm i -g netlify-cli

# 部署
netlify deploy --prod
```

### Cloudflare Pages
```bash
# 构建
bun run build

# 上传 dist 目录到 Cloudflare Pages
```

## 📝 环境变量

项目不需要环境变量配置，所有 API 端点都在代码中硬编码或支持用户自定义。

## 🤖 LLM 友好

本项目遵循 [llms.txt](https://llmstxt.org/) 规范，为 AI 助手和大语言模型提供了结构化的项目文档。

- 📄 访问 `/llms.txt` 获取项目的 LLM 友好文档
- 🔗 在线地址: [searchgal.top/llms.txt](https://www.searchgal.top/llms.txt)

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

### 开发流程
1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启 Pull Request

### 代码规范
- 使用 TypeScript 编写代码
- 使用 TypeScript 编写 React 函数组件
- 使用 Tailwind CSS 进行样式编写
- 保持代码简洁和可读性

## 📝 环境变量

项目使用环境变量进行配置管理，所有配置项都可以通过 `.env` 文件进行自定义。

### 快速配置

```bash
# 复制模板文件
cp .env.example .env

# 编辑配置（可选）
vim .env
```

### 主要配置项

- **API 地址**：`VITE_API_BASE_URL`
- **功能开关**：`VITE_ENABLE_COMMENTS`、`VITE_ENABLE_VNDB` 等
- **主题颜色**：`VITE_THEME_PRIMARY`、`VITE_THEME_ACCENT`
- **性能配置**：缓存时长、搜索冷却时间等

详细配置说明请查看：
- 📘 [环境变量配置指南](./docs/ENV_GUIDE.md)
- 📘 [环境变量使用示例](./docs/ENV_USAGE_EXAMPLES.md)

## 📄 许可证

本项目的前端和实时服务采用 [GNU AGPL 第 3 版](LICENSE)（`AGPL-3.0-only`）。2026-12-18 起的授权变更见 [NOTICE](NOTICE)。此前 MIT 代码的[原始授权与版权声明](LICENSE-MIT)继续保留。第三方软件和资源按各自的许可证授权。

发布修改版时，请向用户提供与运行版本一致的完整对应源码，包含修改、构建脚本、依赖清单和锁文件。关于页和管理页均提供源码与许可证入口。构建时可用 `SG_SOURCE_ARCHIVE` 指定已经审核的源码压缩包（tar.gz），或用 `SG_SOURCE_REPOSITORY` 指定公开仓库地址并提供对应提交号（`CF_PAGES_COMMIT_SHA` 或 `GITHUB_SHA`）。不要把密钥、实际数据库、访问日志或本地配置打进源码包。

## 🙏 致谢

- [Asuna](https://saop.cc/) - 提供服务器和技术支持
- [VNDB](https://vndb.org/) - 游戏数据库
- [Artalk](https://artalk.js.org/) - 评论系统
- 所有 Galgame 资源站点

## 📮 联系方式

- GitHub: [@Moe-Sakura](https://github.com/Moe-Sakura)
- 项目主页: [searchgal.top](https://www.searchgal.top)

---

⭐ 如果这个项目对你有帮助，请给个 Star！
