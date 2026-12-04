# 04. 7 天冷启动验证与脱敏样本获取剧本

## 一、核心原则：绝不被 r/msp 当成推销贴踩死
`r/msp` 对泛 AI 广告和卖方问卷极其反感，但对 **「自己踩坑写出来的免费、零上传、解决具体脏活的实用小工具」** 非常友好。
因此前 7 天禁止推销订阅，全部围绕 **「纯浏览器本地跑的免费 Pax8 跨月贷项核对器」** 切入，用真工具换真样本与真付费信号。

---

## 二、Gate 1（Day 1–3）：社区发帖与获取 3 家真实脱敏样本

### 2.1 高意图着陆页核心文案定位（同步用于 SEO 与分享链接）
- **目标长尾关键词**：
  - `Pax8 credit memo reconciliation`
  - `Gradient Reconcile alternative for Pax8 credits`
  - `track Pax8 rebills and missing credits`
- **首屏标题（Hero）**：
  - Headline: *Stop hunting across 4 months of Pax8 CSVs for missing credit memos.*
  - Subhead: *Drop 2–6 months of Pax8 invoice CSVs right in your browser (100% local, zero upload). Instantly link credited invoices, credit memos, rebills, and recurring overcharges—without paying $299/mo for a full PSA reconciliation suite.*
  - 双按钮：**`Try with 3-Month Sample Data`**（主按钮）｜ **`Drop Your Pax8 CSVs (Local Only)`**

### 2.2 r/msp 发帖草稿（克制、零营销味、直接可改）

> **Title:** Built a 100% browser-local tool to track cross-month Pax8 credit memos & rebills across CSV exports (no login, no upload — looking for edge-case feedback)
>
> **Body:**
> After seeing multiple threads here about Pax8 marking invoices "Credited", issuing credits 1–2 cycles later, or accidentally re-billing a previously credited license the following month, I built a small single-purpose tool to trace them across monthly CSV exports.
>
> **Why not Gradient / BillingReconcile?**
> If you need full multi-vendor PSA sync, those tools make total sense. This is only for smaller MSPs who just want a clean ledger of:
> 1. Promised credits / open billing tickets vs. whether the negative line actually landed on a later invoice;
> 2. Credited invoices linked to their credit memo + rebill (strictly flagging ambiguities for manual review instead of silently mis-matching partial credits);
> 3. Catching when a previously credited subscription silently gets billed again the next month;
> 4. Exporting a clean dispute summary to attach to a Pax8 billing ticket.
>
> **Privacy:** Everything runs client-side in your browser via JS. You can open DevTools Network tab—zero invoice data leaves your machine. There's also a 1-click fake 3-month dataset if you just want to poke at it.
>
> Link: `[你的静态部署链接]`
>
> **What I'm looking for:**
> Because Pax8 CSV headers and Azure/partner-level line descriptions vary across accounts, I'm trying to test the matcher against real-world edge cases (partial credits, multi-line split credits, non-subscription items). If your CSV columns break the auto-mapper—or if you're willing to share a **redacted/anonymized** 2-month sample (fake company names, just real column headers & line types)—comment or DM and I'll patch the parser right away.

---

## 三、Gate 1 盲测记录表（拿到 3 家脱敏样本后逐项打分）

| 样本编号 | 包含账期数 | 实际贷项/冲销条目数 | 确定性自动匹配数 | 正确进「需复核」数 | **静默错配数（红线=0）** | 遇到的新 CSV 列头/边缘坑 |
|---|---|---|---|---|---|---|
| MSP #1 | | | | | | |
| MSP #2 | | | | | | |
| MSP #3 | | | | | | |

- **通过线**：静默错配 = **0**，且 `(唯一自动匹配 + 合理需复核)` 逻辑无误，单靠确定性规则覆盖率 ≥ **80%**（低于 80% 则立刻收缩至整单冲销追踪）。

---

## 四、Gate 2（Day 3–7）：5 家小 MSP 付费意愿访谈提纲

对在工具页留下反馈、或在 Reddit/社区回复「我确实遇到过」的小 MSP，发极简 4 问（DM 或 10 分钟通话）：

1. **复发频率（验真伪）**：「过去 3~6 个月里，你们有几期 Pax8 账单出现过漏冲贷项、延迟冲抵、或补完贷项后下月又重扣？大概涉及多少美元？」
2. **当前解法（验痛度）**：「你们现在怎么防止这笔钱忘追？（Excel / 财务工单号 / 靠记忆 / 已经在用 Gradient 或 BillingReconcile？每月花几小时？）」
3. **付费门槛（验价格）**：「如果把今天这个工具接上只读 Pax8 API，每月 6 号出账自动扫、超期未到账自动发邮件提醒并生成催账证据包，不限历史月份，定价 **$59/月**（早鸟前 10 家 **$29/月** 锁价），你会马上试一个月，还是觉得还是自己 Excel 凑合？」
4. **核心一票需求**：「要让你愿意掏 $59/月，除了贷项追账和复发重扣告警，最缺哪 1 个小功能？（注意记录高频共性，但拒绝 PSA 双向回写等重需求）」

### 最终 Go / No-Go 拍板线
- **GO（启动 Stage 1）**：5 家访谈中 ≥ **2 家**同时满足「近 3 期有真实跨月账务纠错」+「明确愿意在 API 版上线后付费试用（或预留早鸟承诺）」；
- **NO-GO（及时止损）**：不足 2 家 → 停止后端开发，把 Stage 0 静态工具留在网上持续收长尾自然搜索流量，转向 Notion 下一条高分候选。