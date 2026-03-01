# DvSearch v4

> 全网资源搜索 · 移动端优先 · Apple Design · 无广告

## 搜索来源

| 来源 | 内容 | 说明 |
|------|------|------|
| **PanHub** | 网盘、磁力、文档、视频、音频、软件 | 通过 AllOrigins 代理抓取 |
| **GitHub API** | 开源项目、代码、工具 | 官方 REST API，无需 Key（有频率限制） |
| **DuckDuckGo** | 全网内容补充 | Instant Answer API |

## 功能

- **资源类型筛选**：全部 / 磁力 / 网盘 / 文档 / 视频 / 音频 / 软件 / 压缩包 / GitHub
- **高级搜索**：精准词、排除词
- **多源并行**：三个来源同时请求，取并集去重
- **结果去重**：相同 URL 自动合并
- **排序**：相关度 / 时间 / 大小
- **恶意拦截**：黑名单过滤诈骗/木马/赌博（NSFW 不拦截）
- **二步访问**：外链需二次点击确认，防误触
- **登录/注册**：SQLite Wasm 本地持久化
- **官方后台**：`DvloAsia` / `u7i8o9km`

## 适配

- 手机（≤640px）：紧凑布局，无侧边栏，横向滚动分类栏
- 平板（≤1024px）：居中布局，无侧边栏
- 桌面（>1024px）：双栏布局，右侧信息侧边栏
- iOS 安全区域（`env(safe-area-inset-*)`）支持
- 输入框 `font-size: 16px` 防 iOS 自动缩放

## 启动

```bash
npm install
npm run dev
# http://localhost:3000
```

## 生产构建

```bash
npm run build
npm run preview
```

## 接入更多搜索源

在 `src/App.tsx` 的 `multiSearch` 函数中添加新来源：

```typescript
// 例如添加 Brave Search API
async function searchBrave(q: string): Promise<Result[]> {
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}`, {
    headers: { 'X-Subscription-Token': 'YOUR_KEY' }
  });
  // ... 解析返回
}
```

## 提升 GitHub API 配额

GitHub 未认证限制 60次/小时，添加 Token 可提升到 5000次/小时：

```typescript
// 在 searchGitHub 函数的 headers 中加入：
'Authorization': 'Bearer ghp_your_token_here'
```

---

© 2024 DvSearch
# DvSearch
# DvSearch
