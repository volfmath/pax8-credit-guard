# 03. 技术架构与分阶段执行计划

## 一、Stage 0（Day 1–3）：纯前端零上传验证工具

### 1.1 为什么 Stage 0 必须「零后端、纯浏览器本地运行」？
1. **消除 MSP 财务隐私顾虑**：在 `r/msp` 发帖时可以坦诚写明「100% 本地浏览器解析，打开 DevTools Network 面板可核实零数据上传」，大幅降低信任门槛；
2. **极速上线（3 天内可部署公网链接）**：无需做账号登录、数据库运维、OAuth 审核，专注把核心匹配引擎、Demo 体验和争议凭据导出做到极致；
3. **代码直接复用到 Stage 1**：核心解析器、规范化模型、确定性匹配引擎全部写成纯 TypeScript 模块（`src/core/`），后续可直接作为 Stage 1 后端共享包。

### 1.2 Stage 0 技术栈
- **框架**：Vite + React 19 + TypeScript + Tailwind CSS（部署到 Cloudflare Pages 或 Vercel 免费静态托管）
- **CSV 解析**：`papaparse`（支持大文件流式解析、自动检测分隔符与引号转义）
- **本地持久化**：IndexedDB（`idb`）或 `localStorage`（仅存用户本地浏览器，提供「一键清空本地数据」按钮）
- **测试**：`vitest`（强制为匹配引擎编写完备单测，验证 **0 静默错配**、部分贷项、同额冲突、复发重扣、重复导入去重）
- **早鸟表单收集**：接入 Tally / Formspree / Cloudflare Worker 轻量提交（**仅提交用户自愿填写的邮箱与问卷，绝不携带任何账单数据**）

### 1.3 推荐项目目录结构

```text
F:\pax8-credit-guard\
├── README.md
├── docs\
│   ├── 01-product-spec.md
│   ├── 02-pax8-data-and-matching-spec.md
│   ├── 03-mvp-architecture-and-plan.md
│   └── 04-validation-and-outreach-playbook.md
└── app\                          # 新会话在此初始化前端工程
    ├── package.json
    ├── vite.config.ts
    ├── src\
    │   ├── core\                 # 纯 TypeScript，零 UI/DOM 依赖（Stage 1 可直接复用）
    │   │   ├── types.ts          # NormalizedBillingLine / CreditPromise / MatchResult
    │   │   ├── csvParser.ts      # 表头别名自动识别 + 金额转整数分 + 指纹去重
    │   │   ├── matcher.ts        # Tier 1/2/3 零静默错配引擎 + 复发重扣检测
    │   │   ├── variance.ts       # 环比突增 & 意外滞纳金抓漏
    │   │   ├── exporter.ts       # 争议证据 CSV + Pax8 催账工单文本生成器
    │   │   └── __tests__\        # Vitest 确定性单元测试
    │   ├── fixtures\             # 3 套内置高拟真虚构跨月 Pax8 CSV 样本
    │   │   ├── demo-2026-09.csv
    │   │   ├── demo-2026-10.csv
    │   │   └── demo-2026-11.csv
    │   ├── components\
    │   │   ├── DropzoneUploader.tsx      # 多月 CSV 拖入 + 一键加载 3 个月 Demo
    │   │   ├── ColumnMapperModal.tsx     # 仅在无法自动识别列头时弹出的映射确认
    │   │   ├── PromiseForm.tsx           # 手工录入「承诺贷项/工单号/预期月份」
    │   │   ├── AuditQueues.tsx           # 4 个标签页：待到账(超期) / 需复核 / 异常复发 / 已确认
    │   │   ├── EvidenceDrawer.tsx        # 展开单条完整链条 + 一键复制催账邮件/导出 CSV
    │   │   └── EarlyAccessBanner.tsx     # 底部早鸟 $59/月 API 自动版预约条
    │   └── App.tsx
```

### 1.4 内置 3 个月高拟真 Demo 场景（访客 10 秒看懂价值）
设计 3 份内置模拟账单（`2026-09`、`2026-10`、`2026-11`，共约 25–40 行、涵盖 4 家虚构客户），一次性演示完所有核心痛点：
1. **场景 A（正常闭环 — 自动 `Matched`）**：`Acme Dental` 在 9 月发票 `2026-102-004110` 标 `Credited`，10 月出现明确引用 `2026-102-004110` 的 `-420.00` `invoice-credit` 行 + 重开单 `2026-102-004512` → 系统按 Tier 1 自动标绿闭环。
2. **场景 B（承诺免收费后复发重扣 — `Recharged Alert`）**：`Northstar Legal` 获承诺 12 个月免费 Microsoft 365 Copilot（工单 `#PX-88241`，开启 `recurrenceGuard`），9 月误扣 `$360.00`，10 月补回 `-$360.00` 贷项，但 11 月账单再次扣了 `$360.00` → 系统直接亮红灯告警，一键生成带 3 期单据号的升级工单文本。
3. **场景 C（超期未到账 — `Overdue Pending`）**：`Harbor Logistics` 在 9 月提交的 `$1,040.00` NCE 重复计费承诺（工单 `#PX-87910`，预期 10 月到账），导入 10 月和 11 月后均未出现对应贷项 → 标红置顶 `已超期 1 个账期，仍未冲抵`。
4. **场景 D（部分贷项 + 同额冲突 — `Needs Review`，展示「绝不静默错配」）**：
   - `Summit Clinic` 承诺 `$500.00`，10 月只冲了 `-$320.00`（差 `$180.00`）→ 进「需复核」标明缺口；
   - `Acme Dental` 存在两笔完全相同的 `-$85.00` `service-credit` 行且未标原发票号 → 进「需复核」要求人工勾选归属。
5. **场景 E（月度异常抓漏 — `Variance Alert`）**：`Harbor Logistics` 11 月出现一笔 `$75.00` 意外 `Late Fee` 以及某 Azure/M365 行数量不变但成本环比暴涨 38%，自动提示核查。

### 1.5 Stage 0 三天开发排期

| 天数 | 交付物 | 验收标准 |
|---|---|---|
| **Day 1** | 脚手架 + `src/core/` 全部纯逻辑 + Vitest 单测 | 覆盖 6 类单测：指纹去重、Tier 1/2 唯一匹配、同额冲突拒自动配、部分贷项拒自动配、复发重扣告警、环比突增检测，全部通过 |
| **Day 2** | 3 套 Demo CSV + 前端上传/列映射/承诺录入/4 队列审核 UI | 访客点击「Load 3-Month Sample」1 秒展示 5 大真实场景；支持人工确认/驳回复核项并实时重算汇总金额 |
| **Day 3** | 争议证据 CSV & 催账工单文本导出 + 高意图着陆页文案 + 早鸟预约 + 静态部署 | 真机验证「0 网络请求上传账单」；部署公网 HTTPS 链接，准备好发帖对比截图与 60 秒录屏 |

---

## 二、Stage 1（Week 1–4）：$59/月订阅版架构（仅过 Gate 1 & Gate 2 后启动）

1. **后端栈**：Next.js（或轻量 Hono + React）+ PostgreSQL（Supabase/Neon）+ 定时任务（Cron / Trigger.dev）+ Resend 邮件 + Stripe Billing。
2. **只读 Pax8 同步管线**：
   - 租户录入只读 Client ID / Secret → KMS/AES-256-GCM 加密落库；
   - 每月 6 号、10 号、15 号自动调用 `GET /v1/invoices` + `GET /v1/invoices/{id}/items` 增量同步已批准账单（带 `429` 指数退避重试）；
   - 同步完直接复用 `src/core/matcher.ts` 与 `variance.ts` 重算跨月未结台账。
3. **高留存月度触达**：
   - 出账 24 小时内自动发一封极简邮件/Slack 摘要：
     - 本月已追回/核销金额：`$X`
     - 仍挂账超期未到账承诺：`N 笔（合计 $Y）`
     - 本月异常突增/复发重扣行：`M 笔`
     - 附「一键下载本月 Pax8 财务争议凭据包」链接。
4. **明确延后项（v1.0 不碰）**：多用户 RBAC、PSA 回写、多供应商扩展、复杂自定义报表。