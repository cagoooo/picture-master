/**
 * 試卷出題配圖生成大師 — 開發者每月共用額度池（quota-pool.js）
 *
 * 比照 PIRLS 閱讀題組（quota-pool.ts）設計：
 * - 阿凱老師每個月提供固定金額（預設 NT$50）給老師共用線上生圖。
 * - 每次成功生圖後，依 Gemini 回傳的實際 token 數（並以 1K 生圖 1,120 output tokens 保底）
 *   換算成台幣累加到 Firestore `quotaPool/{YYYY-MM}`（台北時間月份）。
 * - 達上限後即停止線上共用生圖，回 HTTP 429 + code `quota/pool-exhausted` + 一鍵 Gemini 技能分享連結，
 *   並於下個月 1 日（台北午夜）自動重新開放。
 * - 想調整金額（或設 0 暫停）免重新部署：在 Firestore 建 `appConfig/quotaPool`，欄位 `budgetTwd`（數字）。
 *
 * Schema: quotaPool/{YYYY-MM}
 *   { month, spentTwd, calls, images, inputTokens, outputTokens, notified80, notified100, updatedAt }
 */

const { FieldValue } = require('firebase-admin/firestore');

/** 預設每月共用金額（台幣） */
const DEFAULT_BUDGET_TWD = 50;

/**
 * Gemini 3.1 Flash-Lite Image（1K）付費定價（美元／每百萬 token）。
 * 2027-01-02 查證 Google AI Studio 官方定價：
 *   - 文字輸入：$0.25 / 1M tokens
 *   - 圖片輸出：$60.00 / 1M tokens（1K 解析度 1,120 tokens ≈ US$0.0672 / 張）
 * 換模型時要一起更新。
 */
const IMAGE_PRICE_USD_PER_M = { input: 0.25, output: 60.0 };

/** 1K 圖片標準輸出 token 保底（防止 API 省略 usageMetadata 時低估成本） */
const FALLBACK_IMAGE_OUTPUT_TOKENS = 1120;

/** 美元換台幣保守匯率（只用於額度池估算，非實際帳單） */
const USD_TO_TWD = 32;

/** 2027-01-02：Gemini 技能官方一鍵分享超連結（免下載、免上傳、免申請金鑰） */
const GEMINI_SKILL_SHARE_URL =
  'https://gemini.google.com/customize/skills/d/1Y6RMi3jWTyYHw7pWmR7FhSbVfiLcJ39B?usp=sharing';

const POOL_EXHAUSTED_CODE = 'quota/pool-exhausted';
const DAILY_LIMIT_CODE = 'quota/daily-limit';

function poolExhaustedMessage(budgetTwd = DEFAULT_BUDGET_TWD) {
  const b = Math.round(Number(budgetTwd) || DEFAULT_BUDGET_TWD);
  if (b <= 0) {
    return (
      '線上共用生圖目前暫停開放。請改點下方「一鍵加入 Gemini 技能」，' +
      '免下載、免上傳、免金鑰，10 秒即可用自己的 Gemini 帳號免費繼續畫！'
    );
  }
  return (
    `開發者提供的本月共用生圖額度（NT$${b}）已經用完了，下個月 1 日（台北時間）會重新開放。` +
    '現在就能免費繼續畫：點下方「一鍵加入 Gemini 技能」，免下載、免上傳、免申請金鑰，10 秒變成你自己的 Gemini 技能！'
  );
}

function dailyLimitMessage(limit = 3) {
  return (
    `今天的 ${limit} 次已用完，明天（台北時間午夜後）再來。` +
    '想現在繼續畫，請點下方「一鍵加入 Gemini 技能」（免下載、免上傳、免金鑰）！'
  );
}

/** 計算單次生圖呼叫的估算台幣成本；只要有產出圖片就至少以每張 1,120 output tokens 保底 */
function estimateImageCostTwd(usage = {}) {
  const inputTokens = Math.max(0, Number(usage.inputTokens) || 0);
  const rawOutput =
    Math.max(0, Number(usage.outputTokens) || 0) +
    Math.max(0, Number(usage.thoughtsTokens) || 0);
  const imageCount = Math.max(0, Number(usage.imageCount) || 0);
  const minImageTokens = imageCount * FALLBACK_IMAGE_OUTPUT_TOKENS;
  const outputTokens = Math.max(rawOutput, minImageTokens);
  const usd =
    (inputTokens * IMAGE_PRICE_USD_PER_M.input +
      outputTokens * IMAGE_PRICE_USD_PER_M.output) /
    1_000_000;
  return {
    costTwd: usd * USD_TO_TWD,
    inputTokens,
    outputTokens,
    imageCount,
  };
}

/** 台北時間的月份 YYYY-MM（每月 1 日 00:00 台北時間換月） */
function taipeiMonth(now = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date(now))
    .slice(0, 7);
}

/** 下個月 1 日台北時間 00:00 的 epoch ms */
function nextTaipeiMonthStart(now = Date.now()) {
  const [y, m] = taipeiMonth(now).split('-').map(Number);
  // 台北 = UTC+8：下個月 1 日 00:00 台北 = 前一天 16:00 UTC
  return Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) - 8 * 60 * 60 * 1000;
}

/** 判斷這次累加跨過哪個門檻（80% 或 100%）；一次跨兩關只回 100 */
function crossedThreshold(before, after, budget) {
  if (budget <= 0) return null;
  if (before < budget && after >= budget) return 100;
  if (before < budget * 0.8 && after >= budget * 0.8) return 80;
  return null;
}

const COLLECTION = 'quotaPool';

function createQuotaPool(db, opts = {}) {
  const nowFn = opts.now || (() => Date.now());
  const serverTimestamp = opts.serverTimestamp || (() => FieldValue.serverTimestamp());
  const increment = opts.increment || ((n) => FieldValue.increment(n));

  let budgetCache = null;

  async function getBudgetTwd() {
    const now = nowFn();
    if (budgetCache && now - budgetCache.at < 60_000) return budgetCache.value;
    let value = DEFAULT_BUDGET_TWD;
    try {
      const snap = await db.collection('appConfig').doc('quotaPool').get();
      if (snap.exists) {
        const v = Number(snap.data()?.budgetTwd);
        if (Number.isFinite(v) && v >= 0) value = v;
      }
    } catch (e) {
      console.error('quota pool budget read failed, use default:', e?.message || e);
    }
    budgetCache = { value, at: now };
    return value;
  }

  function clearBudgetCache() {
    budgetCache = null;
  }

  async function getPoolStatus() {
    const now = nowFn();
    const month = taipeiMonth(now);
    const resetAt = nextTaipeiMonthStart(now);
    const budgetTwd = await getBudgetTwd();
    try {
      const snap = await db.collection(COLLECTION).doc(month).get();
      const d = snap.exists ? snap.data() || {} : {};
      const spentTwd = Number(d.spentTwd) || 0;
      const calls = Number(d.calls) || 0;
      const images = Number(d.images) || 0;
      const allowed = budgetTwd > 0 && spentTwd < budgetTwd;
      return {
        month,
        spentTwd,
        budgetTwd,
        calls,
        images,
        allowed,
        exhausted: !allowed,
        resetAt,
        skillShareUrl: GEMINI_SKILL_SHARE_URL,
      };
    } catch (e) {
      console.error('quota pool read failed, fail-open:', e?.message || e);
      return {
        month,
        spentTwd: 0,
        budgetTwd,
        calls: 0,
        images: 0,
        allowed: budgetTwd > 0,
        exhausted: budgetTwd <= 0,
        resetAt,
        skillShareUrl: GEMINI_SKILL_SHARE_URL,
      };
    }
  }

  async function recordPoolUsage(usage) {
    const est = estimateImageCostTwd(usage);
    if (est.costTwd <= 0 && est.imageCount <= 0) return null;
    const now = nowFn();
    const month = taipeiMonth(now);
    const budgetTwd = await getBudgetTwd();
    const ref = db.collection(COLLECTION).doc(month);
    try {
      return await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const d = snap.exists ? snap.data() || {} : {};
        const before = Number(d.spentTwd) || 0;
        const after = before + est.costTwd;
        let notify = crossedThreshold(before, after, budgetTwd);
        if (notify === 100 && d.notified100) notify = null;
        if (notify === 80 && d.notified80) notify = null;
        tx.set(
          ref,
          {
            month,
            spentTwd: after,
            calls: increment(1),
            images: increment(est.imageCount),
            inputTokens: increment(est.inputTokens),
            outputTokens: increment(est.outputTokens),
            updatedAt: serverTimestamp(),
            ...(notify === 100 ? { notified100: true, notified80: true } : {}),
            ...(notify === 80 ? { notified80: true } : {}),
          },
          { merge: true }
        );
        return {
          before,
          after,
          costTwd: est.costTwd,
          budgetTwd,
          exhausted: budgetTwd <= 0 || after >= budgetTwd,
          notify,
          month,
        };
      });
    } catch (e) {
      console.error('quota pool record failed:', e?.message || e);
      return null;
    }
  }

  return {
    getBudgetTwd,
    clearBudgetCache,
    getPoolStatus,
    recordPoolUsage,
  };
}

module.exports = {
  DEFAULT_BUDGET_TWD,
  IMAGE_PRICE_USD_PER_M,
  FALLBACK_IMAGE_OUTPUT_TOKENS,
  USD_TO_TWD,
  GEMINI_SKILL_SHARE_URL,
  POOL_EXHAUSTED_CODE,
  DAILY_LIMIT_CODE,
  poolExhaustedMessage,
  dailyLimitMessage,
  estimateImageCostTwd,
  taipeiMonth,
  nextTaipeiMonthStart,
  crossedThreshold,
  createQuotaPool,
};
