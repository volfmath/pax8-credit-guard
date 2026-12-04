# Pax8 Credit Guard（Pax8 跨月贷项与异常账单追踪器）

> **一句话定位**：面向不想买 Gradient（$299/月起）整套重型对账的小 MSP，专注追踪 **Pax8 跨月贷项（Credit Memo）、重开账单（Rebill）与月度异常扣费**，做到「承诺到到账闭环 + 无静默错配 + 一键导争议凭据」。

## 项目决策备忘（Decision Memo）

- **主题编号**：`theme:pax8-cross-month-credit-audit`
- **商业切口**：瘦身破口（只切供应商侧贷项追账与账单抓漏，不做 PSA 回写与多供应商全量许可对账）
- **拟测定价**：$59 / 月（51 家 ≈ $3,009 MRR；100 家 ≈ $5,900 MRR）
- **开发策略**：**先验证、后建后端**
  - **Stage 0（Day 1–3）**：纯前端零上传本地 CSV 扫描器 + 内置 3 套高拟真跨月 Demo 账单 + 争议凭据导出 + 早鸟预约页（零后端、数据不出浏览器，降低 MSP 信任门槛）。
  - **Stage 1（Week 1–4，仅当 Stage 0 达标才启动）**：只读 Pax8 Public API v1 自动月结拉取 + 跨月挂账工单追踪 + 月度邮件/Slack 提醒 + Stripe 订阅。
- **硬止损判据**：
  1. 3 家真实脱敏样本盲配中，若**确定性唯一匹配覆盖率 < 80%**，立刻收缩为「整单 Credited / Rebill 冲销追踪」，不扩范围；
  2. 5 家目标 MSP 实测 Demo 后，若**不足 2 家**同时满足「近 3 期真实复发 + 愿意为 $59/月试用买单」，**停止 Stage 1 开发**。

## 文档索引

| 文件 | 用途 |
|---|---|
| [docs/01-product-spec.md](docs/01-product-spec.md) | 市场证据、竞品定价拆解、产品边界、双阶段范围与止损线 |
| [docs/02-pax8-data-and-matching-spec.md](docs/02-pax8-data-and-matching-spec.md) | Pax8 账单流转口径、CSV 列映射、Public API v1 规范、零静默错配状态机与异常检测规则 |
| [docs/03-mvp-architecture-and-plan.md](docs/03-mvp-architecture-and-plan.md) | Stage 0（3 天本地验证工具）与 Stage 1（正式订阅版）架构、目录结构、Demo 数据集与排期 |
| [docs/04-validation-and-outreach-playbook.md](docs/04-validation-and-outreach-playbook.md) | 零软广感 r/msp 帖子模板、盲测评估表、5 家 MSP 访谈提纲与高意图着陆页结构 |

## 开新会话一键启动指令

在新会话打开 `F:\pax8-credit-guard` 后，可直接复制下面这段话开干：

```text
请先通读 F:\pax8-credit-guard 目录下的 README.md 和 docs/01~04 全部四份文档。
我们现在只执行 Stage 0（纯前端零上传 Pax8 跨月贷项扫描与 Demo 试算工具），不要建后端、不要接真实 Pax8 OAuth，先严格按 docs/02 和 docs/03 初始化项目脚手架、核心匹配引擎（带单元测试保证零静默错配）、3 套内置脱敏模拟账单，以及可部署的审核与证据导出页面。请先列出初始化文件清单并开始实现。
```