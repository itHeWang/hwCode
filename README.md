# Skill 仓库

这是一个用于存放和管理 OpenCode 自定义 Skills 的仓库。

## 什么是 Skill？

Skill 是 OpenCode 的扩展机制，允许用户自定义 AI 行为模式、技能和工作流。通过 Skill，你可以：

- 让 AI 具备特定领域的专业知识
- 自定义交互方式和回复风格
- 封装重复性的工作流程
- 优化特定任务的执行效率

## 包含的 Skills

### 1. my-chinese-assistant（中文开发助手）

专为中文开发者打造的助手技能。

**主要功能：**
- 代码中文注释生成
- 技术文档中英翻译
- 需求转代码（中文描述需求，直接生成代码）
- 错误信息中文解读

**适用场景：**
- 用户使用中文交流
- 需要中文代码注释或文档
- 技术问题解答和报错分析
- 代码实现需求

---

### 2. skill-creator（Skill 创建工具）

用于创建、测试和优化自定义 Skill 的完整工具链。

**主要功能：**
- 新建 Skill（从需求到实现）
- 改进现有 Skill
- 测试用例编写和运行
- 性能基准测试（Benchmark）
- Skill 描述优化（提升触发准确性）

**适用场景：**
- 从零创建新的 Skill
- 优化现有 Skill 的效果
- 评估 Skill 性能
- 批量测试和迭代改进

---

### 3. find-skills（技能发现助手）

帮助用户发现和安装来自开放技能生态系统的技能。

**主要功能：**
- 搜索技能（通过 `npx skills find`）
- 验证技能质量（安装量、来源、GitHub stars）
- 展示搜索结果并提供安装命令
- 推荐热门技能（查阅 skills.sh 排行榜）

**适用场景：**
- 用户问 "how do I do X"
- 用户问 "find a skill for X"
- 用户对某个领域感兴趣但不确定是否有现成技能

---

### 4. citation-guard（引用留痕、致 AI 声明与交付物溯源）

让 AI 在使用他人知识时知道这是人类作品、留下引用记录，并在生成的交付物中嵌入可校验的来源记录。

**主要功能：**
- 致 AI 声明：`notice` 在文章/代码头部写入 `KG-NOTICE` 声明块（人类作者、许可与 SPDX 标识、登记地址、费用、禁止训练/蒸馏/合成数据），没装 skill 的 AI 读到也能按地址自助登记
- 用前登记：`log` 记录被引用的资源，生成回执号，写入本地哈希链账本，可选推送到作者登记地址
- 交付盖章：`stamp` 把来源、回执、正文哈希、记录哈希和 Ed25519 签名写入产出文件头部
- 校验与防篡改检测：`verify` 严格检查正文、记录、签名（需可信公钥）和回执；`verify-ledger` 校验账本哈希链 + 签名检查点（可发现改账与尾部截断）；`--inherit` 继承上游来源并校验其签名
- 署名页脚：`credit` 生成“知识来源（人类作者）”页脚，规则要求 AI 输出标注人类作者、不得声称原创
- 作者端接收服务：`serve` 提供 `GET /cite`（免脚本）与 `POST /cite`，可开 `--require-token` 门禁（未授权 402/403）和 `--deny-agent / --deny-ua / --deny-ip` 黑名单，放行与拒绝都写审计日志
- 许可与标准信号：`assets/badge-human-knowledge.svg` 徽章、`references/signals.md`（HTML meta、robots Content-Signal、ai.txt、TDM 头、JSON-LD）、`references/LICENSE-KG-AI-1.0.md` 许可模板

**适用场景：**
- 使用或引用他人的文章、代码、文档等资料
- 发布自己的原创内容并声明 AI 使用条款
- 生成文章、代码、报告等交付给他人使用的文件
- 需要保留引用记录、标明人类作者、检测来源被抹掉或篡改

**说明：** 这是自律协议 + 可验证记录，不是技术封锁；能检测篡改与账本截断，但不能物理阻止删除整行或整体重写。账本与密钥默认在 `~/.citation/`（`KG_DIR` 可改），私钥不要提交。

---

## 如何使用

### 安装 Skill

将 skill 目录复制到 OpenCode 的 skills 目录：
```
~/.agents/skills/<skill-name>/
```

### 触发 Skill

Skills 会根据描述自动触发。当任务匹配 skill 的描述时，AI 会自动使用对应的技能。

---

## 添加新 Skill

1. 在 `skills/` 目录下创建新文件夹
2. 添加 `SKILL.md` 文件，包含：
   - `name`: Skill 名称
   - `description`: 触发描述
   - 使用说明和功能文档
3. 提交到仓库

---

## 目录结构

```
skills/
├── my-chinese-assistant/
│   └── SKILL.md
├── skill-creator/
│   └── SKILL.md
├── find-skills/
│   └── SKILL.md
└── citation-guard/
    ├── SKILL.md
    ├── assets/
    │   └── badge-human-knowledge.svg
    ├── references/
    │   ├── LICENSE-KG-AI-1.0.md
    │   └── signals.md
    ├── scripts/
    │   └── cite.mjs
    └── tests/
        └── cite.test.mjs
```

> 运行测试：`node --test skills/citation-guard/tests/cite.test.mjs`
