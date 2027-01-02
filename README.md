# 📝 試卷生圖 Studio

> 黑板 × 工作室 · 老師備課用的線稿生成工具 · 一鍵 A4 列印學習單

> 📌 **目前版本：v0.9.0**

🌐 **線上工具**：https://cagoooo.github.io/picture-master/

🚀 **一鍵加入 Gemini 技能（免下載免上傳，不受每天 3 次限制）**：https://gemini.google.com/customize/skills/d/1Y6RMi3jWTyYHw7pWmR7FhSbVfiLcJ39B?usp=sharing

🎣 **技能教學與範例說法頁**：https://cagoooo.github.io/picture-master/skill/

![試卷生圖 Studio](og-image.png)

Made with ♡ by [阿凱老師](https://cagoooo.github.io/Akai/) @ 桃園市龍潭區石門國民小學

## 🎯 能做什麼

四欄輸入 → Google Gemini 生圖 →「黑白線稿 × 1 張」→ 一鍵列印 A4 學習單。
專為國小老師備課設計：**列印不吃墨水 · 中文精準渲染 · 著色頁直接用**。

```
[左：木框黑板 — 輸入區]              [右：紙張 — 預覽 + 列印]
┌────────────────────────┐         ┌─────────────────────┐
│ 標題（選填）           │         │ ╔═══ 學習單預覽 ═══╗ │
│ 對話內容（選填）       │  ───►   │ ║                  ║ │
│ 角色描述 *必填*        │         │ ║   生成中的 SVG   ║ │
│ 背景場景（選填）       │         │ ║                  ║ │
│ 範例 6 類 16 個        │         │ ╚══════════════════╝ │
│ [✦ 生成一張線稿 ✦]    │         │ 🖨 列印 A4 學習單   │
└────────────────────────┘         └─────────────────────┘
```

## ✨ v0.6 核心功能

### 生成
- 4 欄表單（標題 / 對話 / 角色 / 背景）→ 自動合成 prompt
- Google `gemini-3.1-flash-lite-image`（最便宜的 flash-lite，不使用 pro，1024×1024，每次 1 張）
- **中文精準渲染**（新一代 Gemini 生圖已能正確寫繁體中文標題與對話框）
- 🔄 **重新生成**：同設定一鍵再產一輪
- ✏️ **編輯 prompt 重生**：直接改合成的 prompt 後重生（進階）

### 範例庫（16 個 · 6 類）
- 🎒 校園（Science Class / 數學課 / 運動會 / 圖書館）
- 🐾 動物（Farm Life / 動物園 / 我的寵物）
- 🎊 節慶（中秋節 / 聖誕節 / 端午節）
- 🍱 食物（早餐店 / 夜市美食）
- 🚉 交通（搭公車 / 過馬路）
- 🌿 自然（海邊 / 爬山遠足）

### A4 學習單列印 🖨
- 直接 `window.print()` + `@media print` CSS（不用 jsPDF / html2pdf）
- 4 種排版可選：
  - 2 圖並排（一般學習單，預設）
  - 2 圖直疊（中等大小）
  - 大圖 1 / 大圖 2（適合著色頁）
- 自動產：標題列 + 班級 / 座號 / 姓名 + 圖片格 + 5 行作答空格 + 阿凱老師署名頁尾
- 列印對話框 → 目的地選「另存為 PDF」即下載

### 歷史紀錄
- localStorage 自動存最近 10 筆（含 4 欄位 + 2 張 256×256 jpeg 縮圖）
- 點卡片 → 載入當時欄位，可重生
- 每張卡片右上角 × 可單筆刪除
- 7 天前的紀錄自動清掉

### Lightbox
- 點圖放大 + 左右切換（按鈕 / ← → 鍵 / 手機滑動）
- 下載 PNG · 開新分頁（base64 → Blob URL 避開瀏覽器限制）
- 大圖無捲軸 bug 已修

### 鍵盤快捷鍵 ⌨
| 鍵 | 功能 |
|---|---|
| `Ctrl/Cmd+Enter` | 任何欄位內生成 |
| `1`-`6` | 切換分類 tab |
| `L` | 滾到歷史區 |
| `E` | 清欄位 |
| `← →` | Lightbox 切上下張 |
| `Esc` | 關 Lightbox |
| `?` | 顯示快捷鍵清單 toast |

## 🏗 架構

- **前端**：單檔 `index.html`（內嵌 CSS + vanilla JS, 2000+ 行）→ GitHub Pages
- **後端**：Firebase Cloud Functions v2 (Node 22) → `picture-master` GCP 專案
- **圖像 API**：Google Gemini `gemini-3.1-flash-lite-image`（1024×1024，輸出 JPEG；刻意不設 pro 備援以控制費用）
- **四層護欄**（順序固定）：
  1. ✅ 必須 Google 帳號登入（後端 `verifyIdToken`，拒絕匿名，未登入回 401）
  2. ✅ Cloudflare Turnstile 人機驗證
  3. ✅ 每位使用者每天 3 次（Firestore transaction，`rateLimits/user_<uid>_<台北日期>`，台北午夜重置；生圖失敗退回次數；超過回 429）
  4. ✅ Cloud Functions `maxInstances=3`
- **管理員通知**：LINE Flex Message 卡片（success / failed / warning）＋ Google Chat 每次使用都通知（成功／失敗／被擋，被擋同 IP 每 5 分鐘最多 1 則）
- **版本偵測**：Service Worker `BUILD_VERSION` 注入 + 雙線 banner 通知（lifecycle + version.json polling）

### 前後端次數同步
次數只以後端為準：登入後前端以 `{action:'quota'}` 查今日剩餘，每次生成的回應也會帶 `remaining`。
收到 429 → 顯示「今天的 3 次已用完，明天（台北時間午夜後）再來」並把按鈕變灰。

### 圖像模型演進史
| 版本 | 模型 | 結果 |
|---|---|---|
| v0.1-0.2 | Google `imagen-4.0-generate-001` | 中文字變日文片假名亂碼 ❌ |
| v0.2-0.3 | Google `gemini-2.5-flash-image`（Nano Banana） | 中文字仍亂碼 ❌ |
| v0.4-0.5 | OpenAI `gpt-image-2` | 中文精準渲染 ✅（預付額度用完停用） |
| v0.6+ | Google `gemini-3.1-flash-lite-image` | 繁中標題、對話框正確 ✅（2026-10-22 實測） |

### 版本歷程
- **v0.9.0** — Gemini 技能全面升級為「官方一鍵分享超連結」（免下載 ZIP／\SKILL.md\、免手動上傳）：改版 \skill/\ 教學頁與主頁 4 個技能入口（狀態列、Hero 區、關於區、額度用完提示），新增一鍵跳轉與「複製分享連結」鈕、頁底折疊進階備案區，同步更新 FAQPage JSON-LD、\llms.txt\、\sitemap.xml\ 與回歸鎖定測試
- **v0.8.2** — 技能下載頁電腦端放大：版面 min(1760px, 94vw)、內文隨螢幕放大到約 21px、大標 82px、範例說法四欄；手機小字放大
- **v0.8.1** — 電腦端善用寬度：版面加寬到 min(1760px, 94vw)、字級改 rem 並隨螢幕放大（1200/1440/1700 斷點）、標題區左右兩欄、最小字 9px→約 14.6px
- **v0.8.0** — 新增「技能下載」教學頁：整套配圖流程打包成 SKILL.md（由 `node scripts/build-skill.js` 從 app.js 產生），下載後自動開啟 Gemini 技能頁；主頁加入口與次數用完提示
- **v0.7.2** — 每人每天 AI 生圖由 5 次下修為 3 次（前後端一致）
- **v0.7.1** — 立即更新只清除本工具的快取，不再影響同網域其他工具
- **v0.7.0** — AI 生圖改為必須 Google 登入、每人每天 5 次（台北午夜重置）、每次使用發 Google Chat 通知
- **v0.6.1** — 改用最便宜的 `gemini-3.1-flash-lite-image`，移除 pro 備援
- **v0.6.0** — 生圖改回 Google Gemini，移除 OpenAI 相依
- **v0.5.0** — 黑板 × 紙張 Studio UI 全面重做 + A4 列印 + 歷史 + 16 範例
- **v0.4.1** — 修放大鏡空白 bug → Lightbox modal
- **v0.4.0** — 換 OpenAI gpt-image-2 修中文亂碼
- **v0.3** — Nano Banana 過渡（仍亂碼）
- **v0.2** — Cloudflare Turnstile + Firebase Cloud Functions 上線
- **v0.1** — Google Imagen 4 初版

## 🚀 本機開發

```bash
# 任一靜態伺服器即可
python -m http.server 8000
# 或 npx serve .
```

開 http://localhost:8000，本機模式：
- 後端返回 SVG 佔位圖（流程驗證用）
- Turnstile 跳過（site key 未注入）
- 配額仍受 localStorage 限制

### 後端開發

```bash
cd functions
npm install
firebase emulators:start --only functions --project=picture-master
```

### 重新產 favicon / og-image

```bash
python scripts/make-icons.py
```

會產：`favicon.svg / favicon-16/32.png / favicon.ico / apple-touch-icon.png / og-image.png`

### 🧪 E2E 測試（Playwright）

```bash
npm install                  # 裝 @playwright/test
npm run test:install         # 下載 Chromium browser（一次性 ~120MB）
npm test                     # 跑 18 條測試（headless，~15 秒）
npm run test:headed          # 看瀏覽器跑（debug 用）
npm run test:ui              # 互動 UI mode
```

5 個 spec 覆蓋：
- `01-page-loads` — UI 元素載入 / mode banner / 6 分類 / 5 風格
- `02-prompt-synthesis` — 欄位 → prompt 預覽 / 範例載入 / 風格切換
- `03-generate-flow` — 本機 mock 生成 / 必填 / 配額滿 / Ctrl+Enter
- `04-lightbox` — 開啟 / ← → 切換 / Esc 關 / 邊界 disabled
- `05-history` — 寫入 / 重整持久 / 單筆刪除

本機模式自動跑 mock SVG，**不會打 Gemini 真實 API**。

## 🔐 三層護欄設定

### 1. Cloudflare Turnstile（人機驗證）

到 https://dash.cloudflare.com → Turnstile → Add site：
- Site Name: `picture-master`
- Domain: `cagoooo.github.io`
- Widget Mode: Managed

拿到 Site Key 跟 Secret Key 後：

```bash
# Secret key → Firebase Secret Manager（pipe 進去，不入 git/history）
printf '%s' '你的_SECRET_KEY' | firebase functions:secrets:set TURNSTILE_SECRET \
  --project=picture-master --account=ipad@mail2.smes.tyc.edu.tw --data-file=-

# 重 deploy functions 拿新 secret
firebase deploy --only functions \
  --project=picture-master --account=ipad@mail2.smes.tyc.edu.tw

# Site key → GitHub Actions secret（公開無妨）
gh secret set TURNSTILE_SITE_KEY -R cagoooo/picture-master -b "你的_SITE_KEY"
gh workflow run "Deploy to GitHub Pages" -R cagoooo/picture-master
```

`deploy.yml` 會自動把 `PLACEHOLDER_NOT_CONFIGURED` 替換成真實 site key。

### 2. 每人每天 3 次（Google 登入後以 uid 計）

`functions/index.js` 寫死 `DAILY_QUOTA = 3`。通過登入與 Turnstile 後，用 transaction 在
`rateLimits/user_<uid>_<台北日期>` 預扣 1 次，`>= 3` 直接 429；Gemini 失敗會退回。

### 3. Cloud Functions maxInstances=3

`functions/index.js` 用 `onRequest({ maxInstances: 3 })` 限制平行實例上限，
極端攻擊下也不會 quota 失控。

## 💰 計費 + 熔斷

Google Gemini 生圖（費用依 Google 官方價目表，掛在 `picture-master` 專案帳單）
- 每次生 1 張（2026-11-18 起，為省費用由 2 張改 1 張）
- 每帳號每日 3 次上限（2026-11-19 由 5 次下修）
- 加 `maxInstances=5` 阻止 quota 失控
- GCP 端已設每模型每日請求上限 2000 次（`generate_requests_per_model_per_day`）
- Google AI Studio 端有專案每月花費上限（Spend cap），到 https://aistudio.google.com 帳務頁調整

金鑰 `GEMINI_API_KEY` 放在 Secret Manager，該把金鑰只允許呼叫 `generativelanguage.googleapis.com`。

## 📂 專案結構

```
picture/
├── index.html                  # 前端單檔（黑板 × 紙張 UI + 全部邏輯）
├── sw.js                       # Service Worker（純更新偵測，不 cache）
├── version.json                # 版本對照（CI 寫入）
├── favicon.svg / .ico / *.png  # 站點圖示（多尺寸）
├── apple-touch-icon.png        # iOS 加到主畫面
├── og-image.png                # FB/LINE/Twitter 分享卡 1200×630
├── scripts/
│   └── make-icons.py           # 一鍵重產 favicon + og-image
├── functions/
│   ├── index.js                # generateImage Cloud Function
│   └── package.json            # firebase deps（Gemini 用原生 fetch）
├── .github/workflows/
│   └── deploy.yml              # GitHub Pages 部署 + 注入 Turnstile + BUILD_VERSION
├── firebase.json               # functions + firestore 設定
├── firestore.rules             # 鎖死 client 存取
├── .firebaserc                 # picture-master GCP 專案
└── README.md
```

## 🔮 未來規劃（v0.6+）

- 多 prompt 樣板（線稿 / 卡通 / 漫畫 / 水彩 / 寫實）
- Tweaks 面板（8 種粉筆字 / 5 種強調色 / 黑板深淺）
- 批次模式（CSV 一次生 N 組）
- Firebase Auth Google 登入 + 跨裝置歷史
- 班級分享連結 + QR code
- LINE Bot 介面
- `/admin` 後台看板
- PWA `manifest.json` + Add to Home Screen
- Playwright E2E

## 📜 授權

Made with ❤️ by [阿凱老師](https://cagoooo.github.io/Akai/)
@ 桃園市龍潭區石門國民小學

圖像由 Google Gemini 生成 · 程式碼 MIT License

---

<!-- BEGIN:PROJECT_GUIDE -->
## 專案導覽

📝 試卷出題配圖生成大師 - 黑白線稿一鍵生 by 阿凱老師

- 專案定位：數位內容／AI 創作工具專案
- Repository：`cagoooo/picture-master`
- 可見性：公開
- 主要技術：JavaScript、Playwright、Firebase
- 線上入口：<https://cagoooo.github.io/picture-master/>

### 可以怎麼應用

- 製作教學素材、活動宣傳或學生創作成果
- 把重複的媒體整理、生成與輸出步驟自動化
- 替換模型、提示詞、版型或輸出規格後建立新的內容工作流

這些是依目前專案定位整理的延伸方向，不代表所有情境都已內建完成；實作前請先確認現有功能與資料格式。

### 技術與專案結構

- `README.md`
- `app.js`
- `apple-touch-icon.png`
- `firebase.json`
- `functions`
- `index.html`
- `package.json`
- `scripts`

檔案結構會隨版本演進；若本節與程式碼不一致，以目前預設分支的原始碼為準。

### 本機執行

```bash
npm install
# test
npm run test
```
請以 `package.json` 的 `scripts` 為準；若專案需要雲端服務，請先建立自己的環境變數與測試專案。

### 給 AI Agent 的接手指南

1. 先閱讀本 README、`AGENTS.md`（若有）、套件腳本與部署設定。
2. 先確認輸入、處理、輸出三個階段，以及模型／外部服務的邊界。
3. 保留來源、授權、個資與生成內容標示；不要把金鑰寫進前端或版本庫。
4. 修改後用一份最小素材走完整流程，檢查失敗處理與輸出品質。
5. 不要捏造尚未存在的功能；README 與實作有落差時，應同時更新文件。
6. 提交前只納入本次任務檔案，並記錄實際執行過的驗證。

### 安全與資料注意事項

- 不要提交 `.env`、服務帳號、API 金鑰、token、學生個資或正式環境匯出資料。
- 使用 Firebase、Supabase、Google API 或其他雲端服務時，請建立自己的測試專案並套用最小權限。
- 若要公開衍生作品，請先確認程式碼、圖片、音訊、字型與教材內容的授權。

### 貢獻與客製化

歡迎依教學現場、活動或工作流程需求進行 fork／客製化。建議在變更說明中交代使用情境、主要修改、測試方式，以及是否影響資料格式或部署設定。
<!-- END:PROJECT_GUIDE -->

<!-- akai-edu-tools:backlink -->

---

## 🔗 阿凱老師教育工具集

這個專案是[阿凱老師教育工具集](https://cagoooo.github.io/Akai/)的 **#99 考試卷生圖 Studio — AI 黑白線稿插圖生成**，由桃園市龍潭區石門國民小學阿凱老師開發。

- 工具介紹頁：[https://cagoooo.github.io/Akai/tool/99/](https://cagoooo.github.io/Akai/tool/99/)
- 線上使用：[https://cagoooo.github.io/picture-master/](https://cagoooo.github.io/picture-master/)
- 教學情境文章：[https://cagoooo.github.io/Akai/blog/exam-illustration-99-ai-line-art-studio/](https://cagoooo.github.io/Akai/blog/exam-illustration-99-ai-line-art-studio/)
- 全部工具（上百個教育工具與原始碼）：[https://cagoooo.github.io/Akai/](https://cagoooo.github.io/Akai/)

想改造成自己的版本？到上面的教學情境文章，按左下角「複製 AI 開發提示詞」，貼給 ChatGPT、Claude、Gemini 等 AI 助手，就能參考這份原始碼開始規劃。
