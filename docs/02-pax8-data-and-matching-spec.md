# 02. Pax8 数据口径、CSV/API 字段映射与匹配状态机规范

## 一、Pax8 账单与贷项核心业务机制

根据 [Pax8 Invoice & Billing Integrations 官方文档](https://devx.pax8.com/docs/invoice-billing-integrations) 与一线社区反馈，Pax8 的账单纠错遵循**不可变已批发票**原则：

1. **每月出账节奏**：当月草稿（Draft）在每月约 5–6 号锁定为已批准发票（Approved Invoice），此后再做对账才具备权威性。
2. **整单冲销与重开（Credit & Rebill）**：
   - 若已批准发票出错，Pax8 不会原地改金额，而是将原发票标记为 **`Credited`**；
   - 随后开具一张 **Credit Memo**（或在账单流中生成负金额的 `invoice-credit` / `service-credit` / `payment-credit` 行）冲抵原金额；
   - 再开具一张新编号的修正发票（**Rebill**）。
   - **关键陷阱**：原单显示 `Credited` 只代表启动了冲销流程，**不能直接视作贷项已冲抵到账**，必须核验对应负金额贷项行确实落账，且重开单金额无二次多扣。
3. **跨月部分贷项与复发扣费**：
   - 常见于误扣已取消订阅、承诺免收费授权（如 Copilot 促销）被计费、或 NCE 追溯调账；
   - 贷项往往延迟 1~3 个月才以负金额行出现在后续某期发票中，且可能被拆成多笔，甚至出现「本月补了贷项、下月循环账单又把同一订阅扣回来」的复发场景。

---

## 二、输入源 1：Pax8 CSV 导出规范与自适应列映射（Stage 0 核心）

Pax8 Partner Portal 导出的 CSV / Excel 依报表类型（Invoice Detail / Billing Activity / Subscription Export）表头会有细微差异，且存在 **Microsoft Azure 等特定产品归属在主 Partner 公司名下、终端客户藏在 Description 字段** 的特殊情况。

### 2.1 规范化内部行模型（NormalizedBillingLine）

```ts
export type Pax8ItemType =
  | 'subscription'
  | 'prorate'
  | 'one-time'
  | 'service-charge'
  | 'service-credit'
  | 'invoice-credit'
  | 'payment-credit'
  | 'rebate'
  | 'unknown';

export type InvoiceStatus = 'approved' | 'credited' | 'draft' | 'unknown';

export interface NormalizedBillingLine {
  // 审计与去重主键（sha256 稳定指纹）
  rowFingerprint: string;
  sourceFileName: string;
  sourceRowIndex: number;

  // 发票头维度
  invoiceNumber: string;        // 例: 2026-102-004819 或旧纯数字格式
  invoiceDate: string;          // YYYY-MM-DD
  billingMonth: string;         // YYYY-MM（由 invoiceDate 归一化）
  invoiceStatus: InvoiceStatus;
  currencyCode: string;         // USD / CAD / GBP / EUR

  // 归属维度
  companyName: string;          // 客户公司名（必要时从 description 补提取并标明来源）
  companyId?: string;
  productName: string;
  productId?: string;
  vendorName?: string;
  subscriptionId?: string | null; // 非订阅项（如迁移/服务调整）可能为 null

  // 账期与类型
  itemType: Pax8ItemType;
  startPeriod?: string;         // YYYY-MM-DD
  endPeriod?: string;           // YYYY-MM-DD
  term?: string;                // Monthly / Annual / 3 Year / One-Time

  // 金额维度（使用整数分 cents 计算，严禁浮点直接相加减！）
  quantity: number;
  unitCostCents?: number;       // Partner 侧单价（分）
  costTotalCents: number;       // Partner 侧小计（分，贷项为负数）
  unitPriceCents?: number;      // Customer 侧单价（分）
  totalCents?: number;          // Customer 侧小计（分）
  salesTaxCents?: number;

  // 原始参考文本（用于提取关联原发票号、工单号、描述线索）
  description: string;
  referencedInvoiceNumber?: string; // 从 description/memo 中正则提取的关联原发票号
  rawRow: Record<string, string>;
}
```

### 2.2 自适应表头映射器（Header Alias Map + 手工微调兜底）
Stage 0 解析 CSV 时，先自动按大小写不敏感的别名表匹配，匹配不到必填列（`invoiceNumber`, `invoiceDate`, `companyName`, `costTotalCents`）时，弹出简洁的「列映射确认条」让用户下拉指定（并记住配置到 `localStorage`）：

| 规范字段 | 自动识别别名候选（小写匹配） |
|---|---|
| `invoiceNumber` | `invoice number`, `invoice #`, `invoice_number`, `invoicenumber`, `invoice id`, `document number` |
| `invoiceDate` | `invoice date`, `date`, `billing date`, `invoice_date`, `invoicedate` |
| `invoiceStatus` | `status`, `invoice status`, `invoice_status` |
| `companyName` | `company`, `company name`, `customer`, `customer name`, `account name`, `client` |
| `productName` | `product`, `product name`, `item`, `sku`, `service`, `subscription name` |
| `subscriptionId` | `subscription id`, `subscription_id`, `subscriptionid`, `sub id` |
| `itemType` | `type`, `item type`, `item_type`, `itemtype`, `charge type`, `line type` |
| `startPeriod` | `start period`, `start date`, `service start`, `startperiod`, `billing start` |
| `endPeriod` | `end period`, `end date`, `service end`, `endperiod`, `billing end` |
| `quantity` | `quantity`, `qty`, `seats`, `units` |
| `costTotalCents` | `cost total`, `partner total`, `cost`, `extended cost`, `costtotal`, `amount due`, `subtotal`, `total` |
| `currencyCode` | `currency`, `currency code`, `currencycode` |
| `description` | `description`, `memo`, `notes`, `line description`, `details` |

### 2.3 导入去重与可审计原则
- 每次导入计算行指纹：`sha256(invoiceNumber | companyName | productName | subscriptionId | itemType | startPeriod | endPeriod | costTotalCents | description | occurrenceIndexWithinSameInvoice)`。
- 允许同一发票内存在两行完全相同金额的合法明细（通过 `occurrenceIndexWithinSameInvoice` 区分），同时防止用户把同一个月份 CSV 重复拖入两次造成金额翻倍。

---

## 三、输入源 2：Pax8 Public API v1 集成规范（Stage 1 预留）

> **权威入口**：`https://api.pax8.com` ｜ 开发者文档：`https://devx.pax8.com`（支持 `https://devx.pax8.com/llms.txt` 机器检索）

### 3.1 认证方式
- **OAuth 2.0 Bearer Token**：用户在 Pax8 Portal `Settings > Integrations > API Credentials` 生成 **只读（Invoices / Companies / Subscriptions）** Client ID 与 Client Secret。
- 凭证加密存储（AES-256-GCM + KMS/环境主密钥），Access Token 内存短缓存并在过期前刷新。

### 3.2 核心端点与字段映射
1. **拉取发票列表**：`GET https://api.pax8.com/v1/invoices`
   - 关键查询参数：`invoiceDateRangeStart`、`invoiceDateRangeEnd`、`companyId`、`page`、`size`（最大 `200`）。
   - 关键返回字段：`id`, `invoiceNumber`（`{year}-{businessUnitId}-{sequence}`）, `invoiceDate`, `dueDate`, `balance`, `carriedBalance`, `total`, `currencyCode`, `partnerName`, `companyId`, `externalId`。
2. **拉取发票行明细**：`GET https://api.pax8.com/v1/invoices/{invoiceId}/items`（注：部分文档路径亦称 `invoice-items`，实现前以官方 OpenAPI/llms.txt 为准，并将 endpoint 做成可配置常量）。
   - 关键返回字段：`id`, `invoiceId`, `companyId`, `productId`, `subscriptionId`（非订阅项可能为 `null`）, `vendorName`, `type` / `itemType`（`subscription`, `prorate`, `one-time`, `service-charge`, `service-credit`, `invoice-credit`, `payment-credit`, `rebate`）, `startPeriod`, `endPeriod`, `term`, `rateType`, `price`, `subTotal`, `total`, `cost`, `costTotal`, `amountDue`, `feeRate`, `salesTax`, `currencyCode`。
3. **草稿预览（可选）**：`GET https://api.pax8.com/v1/invoices/draft/items`，用于每月 5 号锁定前预警，但不写入最终已批台账。
4. **限流与重试**：遇 HTTP `429 Too Many Requests` 必须按 `Retry-After` 或指数退避（带随机抖动）重试；单次同步按 `invoiceDate` 增量拉取，不每次全量重扫历史。

---

## 四、核心引擎：跨月贷项匹配状态机（严格「零静默错配」）

### 4.1 两类追踪对象
1. **手工录入的「待追承诺（CreditPromise）」**
   - 字段：`id`, `companyName`, `productKeyword`, `subscriptionId?`, `originalInvoiceNumber?`, `ticketNumber?`, `promisedAmountCents`, `currencyCode`, `expectedMonth`（`YYYY-MM`）, `recurrenceGuard`（是否承诺后续免收费，用于抓下月复发扣费！）, `note`, `status`, `matchedLineFingerprints[]`。
2. **系统自动识别的「跨月冲销事件（CreditEvent）」**
   - 从导入的账单中自动抽取出所有：
     - 状态为 `credited` 的原发票；
     - 所有负金额行（`costTotalCents < 0`）或 `itemType` 属于 `invoice-credit` / `service-credit` / `payment-credit` / 负向 `prorate` 的行；
     - 与原 `credited` 发票同客户、同账期或引用了原发票号的重开单（Rebill）。

### 4.2 状态定义（CreditCaseStatus）
- **`pending`（待到账）**：已录承诺或原单已标 `Credited`，但在预期月份及之后导入的账单中**未找到任何候选贷项行**。若当前已导入最新账期 > `expectedMonth`，自动升级标红为 **`overdue`（已超期未到账）**。
- **`matched`（已唯一确认）**：**仅当**满足下方严格确定性规则、且**全局候选唯一（候选数 === 1，且该贷项行未被其他承诺/原单占用）**时，才允许自动置为 `matched`。
- **`needs_review`（需人工复核）**：出现以下任意情况，**禁止自动确认**，必须列明所有候选行与原因交给人一键勾选：
  - 同客户、同币种存在 ≥ 2 条同额候选贷项行（同额歧义）；
  - 贷项金额与承诺/原单金额存在差额（如差税费、差汇率、或**部分贷项 / 多笔拆分冲销**）；
  - 仅靠公司名+金额匹配，缺少发票号/订阅号/产品名二次印证；
  - 一条贷项行同时命中两个不同的待追承诺。
- **`recharged_alert`（复发重扣告警）**：针对已标 `matched` 且开启 `recurrenceGuard`（或同订阅已全额冲销）的条目，若在**下一账期**再次出现同 `companyName + (subscriptionId || productName)` 的正向收费行（`costTotalCents > 0`），立刻亮红灯提示「补完贷项后下月又被重扣」。

### 4.3 确定性匹配优先级（Tier 1 → Tier 2 → Tier 3）

| 层级 | 匹配条件（必须同 `currencyCode` 且时间上贷项日期 ≥ 原单/承诺创建日期） | 是否允许自动 `matched` |
|---|---|---|
| **Tier 1（强键唯一匹配）** | `referencedInvoiceNumber === originalInvoiceNumber` 且 `abs(credit.costTotalCents) === targetAmountCents` 且全局候选唯一 | ✅ 允许自动确认（标注 `Rule: InvoiceRef+ExactAmount`） |
| **Tier 2（订阅强锚唯一匹配）** | `subscriptionId` 非空且完全相等 + `companyName` 一致 + `abs(credit.costTotalCents) === targetAmountCents` + 账期在预期窗口内（`expectedMonth ± 1 月`）且全局候选唯一 | ✅ 允许自动确认（标注 `Rule: Subscription+ExactAmount`） |
| **Tier 3（弱键 / 拆冲 / 歧义）** | 仅公司名+产品名匹配、或存在多条同额候选、或金额偏差 > $0.01（含部分贷项）、或需 2+ 行加总才等于承诺金额 | ❌ **严禁自动确认** → 全部进入 `needs_review` 并展示推荐组合供人工确认 |

### 4.4 辅助能力：月度异常扣费抓漏（提升月度留存）
每次导入新月份 CSV 后，自动与上一期同 `companyName + (subscriptionId || productName)` 对比，标出 3 类高价值异常（可按阈值开关）：
1. **单行环比突增**：`currentCost - prevCost >= max($50, prevCost * 25%)` 且 `quantity` 未同比例增长（抓静默涨价、NCE 追溯补扣）；
2. **意外滞纳金 / 服务杂费**：`itemType === 'service-charge'` 或 `description` 命中 `late fee / finance charge / penalty / retroactive`；
3. **跨月失踪复发**：上月已撤销/全额冲销的订阅，本月重新出现正向计费。