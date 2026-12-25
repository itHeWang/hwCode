# 标准信号与许可标识（参考模板）

目标不是“技术上阻止 AI”，而是让遵守规则的人与 AI 一眼看出：**这是人类知识，使用要署名、登记、付费，不许训练/蒸馏**。

> 这些信号很多爬虫和模型并不遵守，只是声明与行业惯例；真正可执行的仍然是许可、合同与法律。请按需组合使用。

## 1. 内容内声明（最直接，任何 AI 读到就能看懂）

用脚本给文章/代码顶部写入 `KG-NOTICE` 声明块（含作者、许可、登记地址、付费与禁止训练条款）：

```bash
node <skill目录>/scripts/cite.mjs notice article.md \
  --id article-001 --owner "你的名字" --title "文章标题" \
  --license CC-BY-SA-4.0 --cite-url "https://你的域名/cite" \
  --price "10 credit/次" --canonical "https://原文地址"
```

声明块内同时写有 `SPDX-FileCopyrightText` 与 `SPDX-License-Identifier` 两行标准标识。

## 2. HTML / 页面信号

```html
<meta name="author" content="你的名字">
<meta name="license" content="https://creativecommons.org/licenses/by-sa/4.0/">
<meta name="robots" content="noai, noimageai">
<link rel="canonical" href="https://原文地址">
```

`noai` / `noimageai` 是部分搜索引擎与爬虫认识的退出信号，非强制标准。

## 3. robots.txt / Content Signals

```
User-Agent: *
Content-Signal: ai-train=no, search=yes, ai-input=yes
Disallow: /private/
```

`Content-Signal` 为 Cloudflare Content Signals Policy 使用的语法（`ai-train=no` 禁止训练，`ai-input=yes` 允许检索/问答时读取，具体以平台文档为准）。

## 4. ai.txt（Spawning 提议格式）

站点根目录放置 `ai.txt`：

```
User-Agent: *
Disallow: /
```

或在需要允许检索、禁止训练时按下述意图自行补充说明：

```
# 允许检索与引用，禁止模型训练、微调、蒸馏
User-Agent: *
Disallow-Training: /
```

第二段为示意扩展，不同工具支持不一致；严格方案请配合协议与许可。

## 5. HTTP 响应头（W3C TDM Reservation Protocol）

```
TDM-Reservation: 1
TDM-Policy: https://你的域名/tdm-policy
```

用于声明站点内容保留文本与数据挖掘权利。需要在服务器/CDN 配置响应头。

## 6. 机器可读 JSON-LD（网页结构化数据）

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "CreativeWork",
  "name": "文章标题",
  "author": { "@type": "Person", "name": "你的名字" },
  "license": "https://creativecommons.org/licenses/by-sa/4.0/",
  "isAccessibleForFree": false,
  "creditText": "你的名字",
  "usageInfo": "https://你的域名/cite"
}
</script>
```

## 7. 身份徽章

把 `assets/badge-human-knowledge.svg` 放到 README 或文章页脚，并链接到你的引用/许可说明：

```markdown
[![Human Knowledge](assets/badge-human-knowledge.svg)](https://你的域名/notice)
```

## 8. 许可选择

- 常用开放许可（SPDX 标识）：
  - `CC-BY-4.0`：署名即可使用（含商业）。
  - `CC-BY-SA-4.0`：署名 + 衍生品相同方式共享。
  - `CC-BY-NC-SA-4.0`：署名 + 非商业 + 相同方式共享。
  - `CC-BY-NC-ND-4.0`：署名 + 非商业 + 禁止演绎。
  - `MIT` / `Apache-2.0`：主要用于代码。
- 附加 AI 条款：开放许可通常不覆盖“模型训练/蒸馏”授权，需要在 `KG-NOTICE` 和站点条款里单独写明。
- 如果要自定义“允许付费检索、禁止训练与蒸馏、衍生必须署名并回报”，可使用本技能的模板：`references/LICENSE-KG-AI-1.0.md`（`--license LicenseRef-KG-AI-1.0`）。

## 9. 作者端登记服务

```bash
node <skill目录>/scripts/cite.mjs serve --port 8787 --host 0.0.0.0 --data ./kg-server-data \
  --token <密钥> --require-token \
  --deny-agent "gpt*" --deny-ua GPTBot --deny-ua ClaudeBot --deny-ip 10.0.0.0/8
```

- **token 门禁**：加 `--require-token` 后，GET/POST 都要带 `Authorization: Bearer <token>`（或环境变量 `KG_SERVE_TOKEN`）；未带返回 402，token 错误返回 403，只有登记/付费的调用方拿得到回执。
- **免脚本登记**：`curl -H "Authorization: Bearer <token>" "http://你的域名/cite?id=<资源ID>&agent=<名称>"`；加 `&format=json` 返回 JSON。不要把 token 放进 URL。
- **脚本推送**：`cite.mjs log --endpoint http://你的域名/cite --token <token>`（POST）。
- **黑名单**：`--deny-agent <名称或前缀*>`（可重复）、`--deny-ua <子串>`（可重复）、`--deny-ip <IP或IPv4 CIDR>`（可重复）；命中返回 403。
- **审计日志**：`<data>/cite-log.jsonl` 中 `type:"cite"` 为放行登记，`type:"denied"` 为被拒请求（含原因、agent、IP、UA）。
- 公网部署请放在反向代理后，并加 HTTPS 与限流。
- 诚实边界：agent/UA/IP 都可伪造，token 与黑名单只是门禁和减速带，无法阻止用户把内容粘贴给任何模型，也无法识别请求背后到底是哪国模型。
