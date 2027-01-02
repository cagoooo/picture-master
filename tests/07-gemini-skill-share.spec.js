// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const SHARE_URL = 'https://gemini.google.com/customize/skills/d/1Y6RMi3jWTyYHw7pWmR7FhSbVfiLcJ39B?usp=sharing';
const ROOT = path.join(__dirname, '..');

test.describe('Gemini 技能一鍵分享超連結回歸鎖定', () => {
  test('原始碼與文件全面使用正確分享連結，不含舊式下載上傳與錯字', () => {
    const files = ['index.html', 'app.js', 'skill/index.html', 'llms.txt', 'README.md'];
    for (const rel of files) {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(text, `${rel} 應包含目標分享超連結`).toContain(SHARE_URL);
      expect(text, `${rel} 不得出現錯校名「新明」`).not.toContain('新明');
    }

    const uiFiles = ['index.html', 'app.js', 'skill/index.html'];
    const forbidden = [
      'download="SKILL.md"',
      'download=".zip"',
      '下載 SKILL.md',
      '下載 Gemini 技能',
      '建立 ▾',
      'window.open(INSTALL_URL',
    ];
    for (const rel of uiFiles) {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      for (const bad of forbidden) {
        expect(text, `${rel} 不應殘留舊流程字串：${bad}`).not.toContain(bad);
      }
    }
  });

  test('主頁 4 個技能入口皆升級為分享超連結／新版教學頁', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    await page.goto('/');

    // 1. 狀態列
    const statusLink = page.locator('.statusbar a.skill-link');
    await expect(statusLink).toBeVisible();
    await expect(statusLink).toHaveAttribute('href', './skill/');
    await expect(statusLink).not.toContainText('下載');

    // 2. Hero 區
    const heroShare = page.locator('#hero-skill-share');
    await expect(heroShare).toBeVisible();
    await expect(heroShare).toHaveAttribute('href', SHARE_URL);
    await expect(heroShare).toHaveAttribute('target', '_blank');
    await expect(page.locator('#hero-skill-copy')).toBeVisible();
    await expect(page.locator('.skill-cta a.skill-cta-guide')).toHaveAttribute('href', './skill/');

    // 3. 關於區 item 05
    const aboutShare = page.locator('.about-strip a.js-skill-share');
    await expect(aboutShare).toBeVisible();
    await expect(aboutShare).toHaveAttribute('href', SHARE_URL);
    await expect(aboutShare).toHaveAttribute('target', '_blank');

    // 4. 額度用完提示（預設隱藏，內含分享超連結與複製鈕）
    const quotaTip = page.locator('#quota-skill-tip');
    await expect(quotaTip).toBeHidden();
    await expect(quotaTip.locator('a.js-skill-share')).toHaveAttribute('href', SHARE_URL);
    await expect(quotaTip.locator('button.js-copy-share')).toHaveCount(1);

    // 不得有舊版下載主按鈕
    await expect(page.locator('a[download*="SKILL"], a[download*=".zip"]')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('技能頁 Hero、3 步驟、範例複製卡與折疊備案皆正常', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));

    await page.goto('/skill/');

    // Hero 與 Step 1 主按鈕指向目標分享連結
    const heroShare = page.locator('#hero-skill-share');
    await expect(heroShare).toBeVisible();
    await expect(heroShare).toHaveAttribute('href', SHARE_URL);
    await expect(heroShare).toHaveAttribute('target', '_blank');
    await expect(heroShare).toHaveAttribute('rel', /noopener/);

    const step1Share = page.locator('#step-1 a.js-skill-share');
    await expect(step1Share).toHaveAttribute('href', SHARE_URL);
    await expect(step1Share).toHaveAttribute('target', '_blank');

    // 頁面上無舊版下載鈕
    await expect(page.locator('a[download*="SKILL"], a[download*=".zip"]')).toHaveCount(0);

    // 4 張範例說法卡片完整保留
    await expect(page.locator('#prompts .prompt')).toHaveCount(4);
    await expect(page.locator('#prompts .js-copy-open')).toHaveCount(4);

    // 點「複製分享連結」出現回饋與 Toast
    await page.locator('#hero-skill-copy').click();
    await expect(page.locator('#hero-skill-copy')).toContainText('已複製連結');
    await expect(page.locator('#toast')).toHaveClass(/show/);

    // 頁底折疊進階備案預設收合，展開後顯示 SKILL.md 內容
    const adv = page.locator('#advanced-fallback');
    await expect(adv).toBeVisible();
    expect(await adv.evaluate((el) => el.open)).toBe(false);
    await adv.locator('> summary').click();
    expect(await adv.evaluate((el) => el.open)).toBe(true);
    await expect(page.locator('#skill-preview')).toContainText('worksheet-illustration-master');

    // 頁尾署名與學校正確
    const author = page.locator('.site-footer .site-credit__author');
    await expect(author).toHaveAttribute('href', 'https://cagoooo.github.io/Akai/');
    await expect(page.locator('.site-footer')).toContainText('桃園市龍潭區石門國民小學');

    expect(pageErrors).toEqual([]);
  });
});
