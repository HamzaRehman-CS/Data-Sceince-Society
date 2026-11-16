const { chromium } = require('@playwright/test');
const assert = require('node:assert');

(async () => {
  console.log('Starting Playwright test for 404 page & game, and Offline page...');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  try {
    // 1. Test Offline Page (Desktop)
    const pageOffline = await browser.newPage();
    await pageOffline.goto('http://localhost:3000/offline.html');
    const offlineTitle = await pageOffline.title();
    console.log('Offline page title:', offlineTitle);
    assert(offlineTitle.includes('Cannot Reach Data Science Community'), 'Title must mention Cannot Reach Data Science Community');

    const offlineH1 = await pageOffline.textContent('h1.error-title');
    console.log('Offline page h1:', offlineH1.trim());
    assert(offlineH1.includes('Cannot reach Data Science Community website'), 'H1 must state Cannot reach Data Science Community website');

    const offlineDesc = await pageOffline.textContent('p.error-desc');
    console.log('Offline page description:', offlineDesc.trim());
    assert(offlineDesc.includes('Data Science Community'), 'Description must mention Data Science Community');

    const reconnectBtn = await pageOffline.locator('#btn-reconnect');
    assert(await reconnectBtn.isVisible(), 'Reconnect button must be visible');
    await pageOffline.close();

    // 2. Test 404 Page (Desktop)
    const page404 = await browser.newPage();
    await page404.goto('http://localhost:3000/404.html');
    const p404Title = await page404.title();
    console.log('404 page title:', p404Title);
    assert(p404Title.includes('404') && p404Title.includes('Data Science Community'), '404 title must mention Data Science Community');

    const p404H1 = await page404.textContent('h1.error-title');
    console.log('404 page h1:', p404H1.trim());
    assert(p404H1.includes('Cannot find page on Data Science Community'), '404 H1 must state Cannot find page on Data Science Community');

    const canvas = await page404.locator('#dss-game-canvas');
    assert(await canvas.isVisible(), 'Canvas must be visible on 404 page');

    const scoreBadge = await page404.locator('#dss-game-score');
    assert(await scoreBadge.isVisible(), 'Score badge must be visible');

    const highBadge = await page404.locator('#dss-game-high');
    assert(await highBadge.isVisible(), 'High score badge must be visible');

    const epochBadge = await page404.locator('#dss-game-epoch');
    assert(await epochBadge.isVisible(), 'Epoch badge must be visible');

    const soundBtn = await page404.locator('#dss-sound-btn');
    assert(await soundBtn.isVisible(), 'Sound button must be visible');
    await soundBtn.click();
    console.log('Sound toggled to:', (await soundBtn.textContent()).trim());

    // Start game by clicking canvas
    console.log('Clicking canvas to start game...');
    await canvas.click({ position: { x: 200, y: 150 } });
    await page404.waitForTimeout(500);

    // Pulse by pressing Spacebar
    console.log('Pressing Spacebar to pulse...');
    await page404.keyboard.press('Space');
    await page404.waitForTimeout(400);
    await page404.keyboard.press('Space');
    await page404.waitForTimeout(600);

    const activeScore = await scoreBadge.textContent();
    console.log('Score after playing a bit:', activeScore.trim());

    await page404.close();

    // 3. Test 404 Page (Mobile Device Viewport)
    console.log('Testing 404 page on Mobile Viewport (390x844)...');
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    const pageMobile = await mobileContext.newPage();
    await pageMobile.goto('http://localhost:3000/404.html');

    const mobileCanvas = await pageMobile.locator('#dss-game-canvas');
    assert(await mobileCanvas.isVisible(), 'Canvas must be visible on mobile');

    const mobileTapBtn = await pageMobile.locator('#dss-mobile-tap-btn');
    assert(await mobileTapBtn.isVisible(), 'Mobile tap button must be visible');

    // Tap mobile button to start and pulse
    console.log('Tapping mobile button to start game...');
    await mobileTapBtn.tap();
    await pageMobile.waitForTimeout(500);

    console.log('Tapping mobile canvas directly to pulse...');
    await mobileCanvas.tap({ position: { x: 150, y: 100 } });
    await pageMobile.waitForTimeout(500);
    await mobileTapBtn.tap();
    await pageMobile.waitForTimeout(800);

    const mobileScore = await pageMobile.locator('#dss-game-score').textContent();
    console.log('Mobile score after taps:', mobileScore.trim());

    await mobileContext.close();

    // 4. Test Missing Route fallback
    const res = await (await browser.newPage()).goto('http://localhost:3000/missing-random-page-12345');
    console.log('Missing route status code:', res.status());
    assert.strictEqual(res.status(), 404, 'Must return 404 status code');
    const missingBody = await res.text();
    assert(missingBody.includes('Cannot find page on Data Science Community'), 'Fallback must render custom 404 content');
    assert(missingBody.includes('dss-game-canvas'), 'Fallback must include 404 arcade game');

    console.log('ALL TESTS PASSED SUCCESSFULLY! 🎉');
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
