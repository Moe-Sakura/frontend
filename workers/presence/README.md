# 实时在线人数

`searchgal-presence` 是独立的 Cloudflare Worker，使用 `wss://online.searchgal.top/ws`，不使用搜索或音乐服务的绑定。Pages 发布只更新前端。修改服务端时，在此目录用 `wrangler deploy --no-bundle` 单独发布。首次部署会通过 `v1` 迁移创建 SQLite 型 Durable Object。

主站（含裸域名）、开发站和镜像各用一个房间。只统计当前可见的页面，支持 Web Locks 和 BroadcastChannel 的浏览器会在同源标签页间共享一条连接。不同浏览器、隐私窗口和不支持共享连接的标签页可能被分别计入，因此是估算值。

连接变化时服务端仅广播当前人数，心跳由 Cloudflare 休眠 API 自动应答。服务不写入访客身份、IP、搜索词或历史计数。来源白名单用于限制网页接入，不能防止非浏览器客户端模拟连接。断线时前端隐藏人数并退避重连，不影响 PV、UV 或搜索。
