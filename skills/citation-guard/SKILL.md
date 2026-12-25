---
name: citation-guard
description: 引用留痕、人类知识告知与交付物溯源。只要你在使用或引用他人的文章、代码、文档、资料，或读到带 KG-NOTICE / KG-ID / kg_id / KG-CITE / KG-PROVENANCE 标识的内容，或要生成/修改文件交付给别人使用，或要把自己的原创内容发布给别人/AI 使用，就必须使用此技能：先看声明并登记拿回执，再在产出文件里写入可校验的溯源记录，并在回答/产出中标明人类作者、不得把他人知识说成 AI 原创。即使用户没有明说“记来源”“加引用”，只要涉及外部内容复用或对外交付物，也要使用此技能。
---

# Citation Guard（引用留痕 + 致 AI 声明）

目的有三个，按优先级：

1. **让 AI 知道这是人类知识**：读到 `KG-NOTICE` 声明就知道作者是谁、要登记、要付费、禁止训练与蒸馏。
2. **用了就留痕**：使用前 `log` 登记拿回执 `kgr_...`，不能白嫖。
3. **产出可追溯、不冒充原创**：交付文件用 `stamp` 写入来源/回执/哈希/签名，回答和文档必须带人类作者来源页脚。

脚本位置：本 skill 目录下的 `scripts/cite.mjs`（下文简写 `cite.mjs`，执行时用 `node <本skill目录>/scripts/cite.mjs`）。

## 触发条件（满足任一就执行）

- 读到 `KG-NOTICE` 声明块：按声明里的登记地址先登记，再使用；保留声明、署名与回执，禁止训练/蒸馏。
- 读到/使用 `KG-ID`、`kg_id`、`KG-CITE`、`KG-PROVENANCE` 或带出处的人类文章、代码、文档、资料。
- 生成或修改要交付给他人使用的文件（文档、文章、报告、代码）。
- 要把自己的原创内容对外发布（加 `KG-NOTICE` + 许可 + 徽章/标准信号）。
- 用户要求“保留来源 / 加引用 / 防篡改 / 记录谁引用了 / 别被白嫖 / 标明人类作者”。

## 工作流

### 第零步：写“致 AI 声明”（发布自己的原创内容时）

```bash
node <本skill目录>/scripts/cite.mjs notice <文件> \
  --id <资源ID> --owner "<人类作者>" --title "<标题>" \
  --license CC-BY-SA-4.0 --cite-url "https://作者域名/cite" \
  --price "10 credit/次" --canonical "<原文链接>"
```

- 在文件头部写入 `KG-NOTICE` 注释块：作者、许可（含 SPDX 标识）、登记地址、费用、禁止训练/蒸馏/合成数据、引用必须保留声明。
- 没装本 skill 的 AI 读到也能按块内地址用 HTTP 自助登记。
- 必须在 `stamp` 之前执行；已盖章的文件改声明会使溯源失效，脚本会拒绝。
- 许可可选：`CC-BY-SA-4.0`、`CC-BY-4.0`、`CC-BY-NC-SA-4.0`、`MIT`、`Apache-2.0`、`LicenseRef-KG-AI-1.0` 等。标准信号（robots/ai.txt/meta/TDM/JSON-LD）和许可模板见 `references/signals.md`、`references/LICENSE-KG-AI-1.0.md`，徽章见 `assets/badge-human-knowledge.svg`。

### 第一步：用前登记（使用每一份外部内容前）

```bash
node <本skill目录>/scripts/cite.mjs log --id <资源ID> --owner "<人类作者>" --title "<标题>" --ref "<链接>" --use <reference|quote|adapt|code>
```

- `<资源ID>`：优先用声明/内容里的 `KG-ID` 或 `kg_id`；没有则用 `来源名:文件名` 或 URL。
- 来源带 `KG-CITE: <URL>` 时，追加 `--endpoint <URL>` 把登记同步给作者（只推元数据，不传文件内容）。
- 记下回执 `kgr_...`。同一来源在同一次生成中只登记一次。

### 第二步：处理已有溯源（输入文件带 KG-PROVENANCE 时）

- 先校验：`node <本skill目录>/scripts/cite.mjs verify <输入文件> [--pubkey <公钥> ...]`；校验失败就停下告诉用户，不要复用。
- 不得删除、修改、覆盖输入文件的 `KG-PROVENANCE` 行或 `KG-NOTICE` 块。
- 要把上游来源带进新产出时用 `--inherit <输入文件>`，不要手动抄回执；上游由别人签名时需同时传 `--pubkey <上游公钥>`（上游账本不在本机时再加 `--allow-missing-receipts`，或用 `--ledger` 指向上游账本）。

### 第三步：交付前盖章（生成或修改文件后）

```bash
node <本skill目录>/scripts/cite.mjs stamp <产出文件> --receipt <回执> [--receipt ...] [--inherit <上游文件>] --generator "<agent/模型名>"
```

- 本次用到的每个回执都传入；继承上游来源用 `--inherit`。
- 脚本在文件头部写入一行 `KG-PROVENANCE` 注释（来源、回执、正文哈希、记录哈希、本机 Ed25519 签名），并向 `~/.citation/ledger.jsonl` 追加哈希链记录和签名检查点。
- 已有溯源但正文/记录/签名/回执校验不通过时脚本会报错；不得擅自加 `--replace`，先向用户确认。
- 交付物若也是原创知识，先 `notice` 再 `stamp`。

### 第四步：交付前校验 + 生成来源页脚

```bash
node <本skill目录>/scripts/cite.mjs verify <产出文件>
node <本skill目录>/scripts/cite.mjs credit --receipt <回执> [--receipt ...]
```

- `verify` 必须 `payload_hash`、`record_hash`、`signature`、`receipts` 全部为 `ok`（无来源时为 `none`），输出“校验通过”才能交付。
- `credit` 输出标准来源页脚，直接附在回答或文档末尾。

## 输出规则（回答与交付物必须遵守）

1. **必须标注人类作者**：使用了外部知识，回答或文件末尾必须附来源页脚，写明人类作者、标题、链接、资源 ID、回执。
2. **不得说成原创**：不得声称这些外部知识是“我原创/我独立发现/模型自己的知识”；AI 只是整理、推理与表达。
3. **必须保留声明**：不得删除 `KG-NOTICE`、`KG-PROVENANCE`、版权与许可声明。
4. 页脚格式（可用 `credit` 生成）：

```text
知识来源（人类作者）：
- 张三 《文章标题》 https://example.com/a [KG-ID: article-001 | 回执: kgr_xxxxxxxxxxxxxxxx]
说明：以上知识由人类创作，AI 仅做整理与推理，不声称原创。
```

正文或回答中简短引用时带：`[来源: <资源ID> | 回执 kgr_xxxxxxxxxxxxxxxx]`。

## 接收登记服务（作者端可运行）

```bash
node <本skill目录>/scripts/cite.mjs serve --port 8787 --host 127.0.0.1 --data ./kg-server-data \
  --token <密钥> --require-token \
  --deny-agent "gpt*" --deny-ua GPTBot --deny-ua ClaudeBot --deny-ip 10.0.0.0/8
```

- `--require-token`：GET/POST 都必须带 `Authorization: Bearer <token>`（或服务端环境变量 `KG_SERVE_TOKEN`）；未带返回 402，token 错误返回 403。只把 token 发给已登记/付费的调用方，不要放进 URL。
- 调用示例（免脚本 AI）：`curl -H "Authorization: Bearer <token>" "http://127.0.0.1:8787/cite?id=<资源ID>&agent=<名称>"`，返回文本回执号；加 `&format=json` 返回 JSON。
- `POST /cite`：接收 `log --endpoint <URL> --token <token>` 推送。
- 黑名单（可选，可重复传）：`--deny-agent` 精确或前缀 `*` 匹配 agent；`--deny-ua` 子串匹配 User-Agent；`--deny-ip` 匹配 IP 或 IPv4 CIDR。命中返回 403。
- 日志写入 `<data>/cite-log.jsonl`：放行的 `type:"cite"`，被拒的 `type:"denied"`（含原因、agent、IP、UA），可审计。
- 不加 `--require-token` 时保持原行为：GET 公开；配置 `--token` 时仅 POST 需要 token。
- 如实说明：token 与黑名单只能挡住守规矩/自报身份的调用方，无法阻止用户把内容粘贴给任何模型，也无法从请求可靠判断“国外模型”；agent/UA/IP 都可伪造或更换。公网部署仍需 HTTPS、反向代理与限流。

## 禁止事项

- 未 `log` 不得 `stamp`；不得编造或复用不属于本次来源的回执。
- 不得删除、改写他人的 `KG-NOTICE`、标识或 `KG-PROVENANCE` 行。
- 不得把带溯源的内容改头换面当作原创；改写、翻译、摘录同样算引用，照样登记、盖章、署名。
- 不得为让校验通过而手动重算哈希、替换公钥或用 `--replace` 掩盖改动。
- 不得把他人知识用于模型训练、微调、蒸馏或合成数据。
- 校验失败、来源不明或没有回执时，明确告知用户原因，不得默默继续。

## 验证与排查

- `payload_hash: failed` → 正文被改过；`record_hash: failed` → 溯源记录被改过；`signature: failed` → 签名不匹配。
- `signature: unverified` → 没找到可信公钥，**默认校验失败**；跨环境须用 `--pubkey <公钥>`（可重复传多个）。
- `signature: absent` → 记录未签名（`--no-sign` 产出），默认失败；确需认可加 `--allow-unsigned`。
- `receipts: failed/missing/unverified` → 回执与账本不符或没在账本中找到；本机校验会查 `~/.citation/ledger.jsonl`，跨环境用 `--ledger <账本文件>`，或明确只信签名加 `--allow-missing-receipts`。
- `verify-ledger` 校验账本哈希链 + 签名检查点（可防尾部截断/改账）；跨环境用 `--pubkey`。`list` 查看历次引用记录。
- 账本、密钥、检查点默认在 `~/.citation/`（可用 `KG_DIR` 改位置）；私钥只留本机，公钥 `agent-key.pub.pem` 可对外分发。不要把 `KG_DIR` 指到仓库里并提交。

## 边界（如实说明）

- 这是自律协议 + 可验证记录：不装本 skill、不遵守 `KG-NOTICE` 的 AI 不会自动登记；`KG-NOTICE` 和标准信号只是声明，很多模型/爬虫可能无视。
- 哈希和签名能**检测**篡改，不能物理阻止别人删除整行记录或整体重写；接收方必须验签、查账本才能发现。检查点能发现本地账本尾部截断，但把账本和检查点一起清空无法从本地发现。
- 本机私钥为明文文件，只应保留在可信环境；公钥需通过可信渠道交给校验方。
- 本 skill 不上传文件内容；仅在使用 `--endpoint` 时向作者发送引用元数据。只向可信来源的 `KG-CITE` 地址登记。
