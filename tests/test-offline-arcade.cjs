const { chromium } = require('playwright');
const assert = require('node:assert');

(async () => {
  console.log('Testing Offline Dino-style Page, 404 Page, and Dedicated Arcade Page...');
  const browser = await chromium.launch({ channel: 'chrome' });

  try {
    // 1. Test Offline Page
    const pageOffline = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await pageOffline.goto('http://localhost:3000/offline.html');
    const offTitle = await pageOffline.title();
    console.log('Offline page title:', offTitle);
    assert(offTitle.includes('Cannot Reach Site') || offTitle.includes('Data Science Community'), 'Title check');

    const offH1 = await pageOffline.textContent('h1.offline-heading');
    console.log('Offline h1:', offH1.trim());
    assert.strictEqual(offH1.trim(), 'Cannot reach Data Science Community');

    const offCanvas = await pageOffline.locator('#offline-canvas');
    assert(await offCanvas.isVisible(), 'Offline canvas must be visible');

    // Test offline game jump
    console.log('Testing offline game jump with Spacebar...');
    await pageOffline.keyboard.press('Space');
    await pageOffline.waitForTimeout(400);
    await pageOffline.keyboard.press('Space');
    await pageOffline.waitForTimeout(600);

    // Save screenshot
    await pageOffline.screenshot({ path: 'artifacts/screenshot-offline-new.png' });
    await pageOffline.close();

    // 2. Test 404 Page (Must NOT have game canvas anymore)
    const page404 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page404.goto('http://localhost:3000/404.html');
    const p404H1 = await page404.textContent('h1.error-title');
    console.log('404 H1:', p404H1.trim());
    assert(p404H1.includes('Cannot find page on Data Science Community'), '404 heading check');

    const p404CanvasCount = await page404.locator('#dss-game-canvas, #arcade-canvas, #offline-canvas').count();
    assert.strictEqual(p404CanvasCount, 0, '404 page should be clean without game canvas');

    await page404.screenshot({ path: 'artifacts/screenshot-404-clean.png' });
    await page404.close();

    // 3. Test Hamburger Menu on index.html (Check "Play Mini Game" option)
    const pageHome = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await pageHome.goto('http://localhost:3000/index.html');
    console.log('Opening hamburger menu...');
    await pageHome.click('button.icon-button[onclick="toggleHamburgerMenu()"]');
    await pageHome.waitForSelector('#site-menu[open]');

    const menuLinks = await pageHome.$$eval('#site-menu nav a', links => links.map(l => ({ text: l.textContent.trim(), href: l.getAttribute('href') })));
    console.log('Menu links found:', menuLinks);

    const miniGameLink = menuLinks.find(l => l.text.toLowerCase().includes('mini game') || l.href.includes('arcade.html'));
    assert(miniGameLink, 'Play Mini Game must be in the three-bar hamburger menu');
    console.log('Found mini game link:', miniGameLink);

    // Click it to navigate to arcade.html
    await pageHome.click('#site-menu a[href="arcade.html"]');
    await pageHome.waitForURL('**/arcade.html');
    console.log('Navigated to:', pageHome.url());
    await pageHome.close();

    // 4. Test Dedicated Arcade Page (arcade.html)
    const pageArcade = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await pageArcade.goto('http://localhost:3000/arcade.html');

    const arcTitle = await pageArcade.textContent('h1.arcade-title');
    console.log('Arcade title:', arcTitle.trim());
    assert.strictEqual(arcTitle.trim(), 'Data Pulse');

    const arcCanvas = await pageArcade.locator('#arcade-canvas');
    assert(await arcCanvas.isVisible(), 'Arcade canvas must be visible');

    const soundBtn = await pageArcade.locator('#arcade-sound-btn');
    assert(await soundBtn.isVisible(), 'Sound button must be visible');
    await soundBtn.click();
    console.log('Toggled sound on arcade page to:', (await soundBtn.textContent()).trim());

    // Click canvas to start and jump
    console.log('Clicking canvas to start arcade game...');
    await arcCanvas.click({ position: { x: 280, y: 195 } });
    await pageArcade.waitForTimeout(400);

    // Press Space to jump
    console.log('Pressing Spacebar to jump over pillars...');
    await pageArcade.keyboard.press('Space');
    await pageArcade.waitForTimeout(400);
    await pageArcade.keyboard.press('Space');
    await pageArcade.waitForTimeout(600);

    const scoreText = await pageArcade.textContent('#arcade-score');
    console.log('Arcade score after jumps:', scoreText.trim());

    await pageArcade.screenshot({ path: 'artifacts/screenshot-arcade-desktop.png' });
    await pageArcade.close();

    // 5. Test Arcade Page on Mobile Viewport
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pageMobile = await mobileCtx.newPage();
    await pageMobile.goto('http://localhost:3000/arcade.html');

    const mobileJumpBtn = await pageMobile.locator('#arcade-jump-btn');
    assert(await mobileJumpBtn.isVisible(), 'Mobile jump button must be visible');

    await mobileJumpBtn.tap();
    await pageMobile.waitForTimeout(400);
    await mobileJumpBtn.tap();
    await pageMobile.waitForTimeout(400);

    await pageMobile.screenshot({ path: 'artifacts/screenshot-arcade-mobile.png' });
    await mobileCtx.close();

    console.log('ALL TESTS PASSED WITH 100% SUCCESS! 🎉');
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
