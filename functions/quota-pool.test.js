/**
 * 試卷出題配圖生成大師 — quota-pool.js 單元測試（Node 內建 node:test，免外部相依）
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_BUDGET_TWD,
  GEMINI_SKILL_SHARE_URL,
  POOL_EXHAUSTED_CODE,
  estimateImageCostTwd,
  taipeiMonth,
  nextTaipeiMonthStart,
  crossedThreshold,
  poolExhaustedMessage,
  createQuotaPool,
} = require('./quota-pool');

function createMockDb(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, { ...v }]));
  const applyMerge = (cur, patch) => {
    const out = { ...(cur || {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v && v.__inc != null) out[k] = (Number(out[k]) || 0) + v.__inc;
      else out[k] = v;
    }
    return out;
  };
  return {
    _store: store,
    collection(col) {
      return {
        doc(id) {
          const key = `${col}/${id}`;
          return {
            _key: key,
            async get() {
              const data = store.get(key);
              return { exists: !!data, data: () => (data ? { ...data } : undefined) };
            },
          };
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          const data = store.get(ref._key);
          return { exists: !!data, data: () => (data ? { ...data } : undefined) };
        },
        set(ref, data, opts) {
          const cur = opts?.merge ? store.get(ref._key) : {};
          store.set(ref._key, applyMerge(cur, data));
        },
      };
      return fn(tx);
    },
  };
}

describe('quota-pool 單價、時間與門檻計算', () => {
  it('單張 1K 圖片在缺少 usageMetadata 時以 1,120 output tokens 保底計算（約 NT$2.15）', () => {
    const est = estimateImageCostTwd({ imageCount: 1 });
    assert.equal(est.outputTokens, 1120);
    assert.ok(est.costTwd > 2.1 && est.costTwd < 2.2, `實際 ${est.costTwd}`);
  });

  it('若 Gemini 回報更高的 output + thoughts tokens，依實際較高值計算', () => {
    const est = estimateImageCostTwd({
      inputTokens: 400,
      outputTokens: 1120,
      thoughtsTokens: 300,
      imageCount: 1,
    });
    assert.equal(est.outputTokens, 1420);
    assert.ok(est.costTwd > 2.7 && est.costTwd < 2.8, `實際 ${est.costTwd}`);
  });

  it('台北月份與下個月重置時間正確處理跨月與跨年', () => {
    // 2026-12-31T15:59:59Z = 台北 2026-12-31 23:59:59
    const decEnd = Date.parse('2026-12-31T15:59:59Z');
    assert.equal(taipeiMonth(decEnd), '2026-12');
    assert.equal(nextTaipeiMonthStart(decEnd), Date.parse('2026-12-31T16:00:00Z'));

    // 2026-12-31T16:00:00Z = 台北 2027-01-01 00:00:00
    const janStart = Date.parse('2026-12-31T16:00:00Z');
    assert.equal(taipeiMonth(janStart), '2027-01');
    assert.equal(nextTaipeiMonthStart(janStart), Date.parse('2027-01-31T16:00:00Z'));
  });

  it('80% 與 100% 門檻判斷正確，一次跨兩關只回 100', () => {
    assert.equal(crossedThreshold(10, 39.9, 50), null);
    assert.equal(crossedThreshold(39.9, 40.0, 50), 80);
    assert.equal(crossedThreshold(40.0, 49.9, 50), null);
    assert.equal(crossedThreshold(49.9, 50.0, 50), 100);
    assert.equal(crossedThreshold(10, 55, 50), 100);
    assert.equal(crossedThreshold(0, 10, 0), null);
  });

  it('額度用完訊息包含一鍵 Gemini 技能導流且使用正確常數', () => {
    assert.equal(DEFAULT_BUDGET_TWD, 50);
    assert.equal(POOL_EXHAUSTED_CODE, 'quota/pool-exhausted');
    assert.ok(GEMINI_SKILL_SHARE_URL.startsWith('https://gemini.google.com/customize/skills/'));
    assert.match(poolExhaustedMessage(50), /NT\$50/);
    assert.match(poolExhaustedMessage(50), /一鍵加入 Gemini 技能/);
  });
});

describe('createQuotaPool 帳本讀寫與通知防重複', () => {
  it('累加花費跨過 80% 與 100% 各只通知一次，滿額後 getPoolStatus 回傳 exhausted=true', async () => {
    const db = createMockDb({
      'quotaPool/2027-01': { month: '2027-01', spentTwd: 39.0, calls: 18, images: 18 },
    });
    const pool = createQuotaPool(db, {
      now: () => Date.parse('2027-01-02T10:00:00Z'),
      increment: (n) => ({ __inc: n }),
      serverTimestamp: () => 'TS',
    });

    const st0 = await pool.getPoolStatus();
    assert.equal(st0.allowed, true);
    assert.equal(st0.exhausted, false);
    assert.equal(st0.budgetTwd, 50);

    // 跨過 80% (39.0 -> 41.15)
    const r1 = await pool.recordPoolUsage({ imageCount: 1 });
    assert.equal(r1.notify, 80);
    assert.equal(r1.exhausted, false);

    // 仍在 80~100% 之間不重發 80%
    const r2 = await pool.recordPoolUsage({ imageCount: 1 });
    assert.equal(r2.notify, null);

    // 直接推到 49.0 再跨過 100%
    db._store.get('quotaPool/2027-01').spentTwd = 49.0;
    const r3 = await pool.recordPoolUsage({ imageCount: 1 });
    assert.equal(r3.notify, 100);
    assert.equal(r3.exhausted, true);

    // 已通知過 100% 不重複通知
    const r4 = await pool.recordPoolUsage({ imageCount: 1 });
    assert.equal(r4.notify, null);

    const stEnd = await pool.getPoolStatus();
    assert.equal(stEnd.allowed, false);
    assert.equal(stEnd.exhausted, true);
    assert.equal(stEnd.images, 22);
  });

  it('appConfig/quotaPool.budgetTwd 可動態覆寫（含設 0 立即暫停）', async () => {
    const db = createMockDb({
      'appConfig/quotaPool': { budgetTwd: 0 },
    });
    const pool = createQuotaPool(db, {
      now: () => Date.parse('2027-01-02T10:00:00Z'),
      increment: (n) => ({ __inc: n }),
      serverTimestamp: () => 'TS',
    });
    const st = await pool.getPoolStatus();
    assert.equal(st.budgetTwd, 0);
    assert.equal(st.allowed, false);
    assert.equal(st.exhausted, true);
  });

  it('Firestore 讀取異常時 fail-open，不影響正常使用', async () => {
    const brokenDb = {
      collection() {
        return {
          doc() {
            return {
              async get() {
                throw new Error('simulated network timeout');
              },
            };
          },
        };
      },
    };
    const pool = createQuotaPool(brokenDb, { now: () => Date.parse('2027-01-02T10:00:00Z') });
    const st = await pool.getPoolStatus();
    assert.equal(st.allowed, true);
    assert.equal(st.exhausted, false);
  });
});
