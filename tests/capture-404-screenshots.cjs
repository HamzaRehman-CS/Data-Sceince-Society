const { chromium } = require('playwright');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });

  // Desktop screenshot
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://localhost:3000/404.html');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/screenshot-404-desktop.png', fullPage: false });

  // Mobile screenshot
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto('http://localhost:3000/404.html');
  await mobile.waitForTimeout(600);
  await mobile.screenshot({ path: 'artifacts/screenshot-404-mobile.png', fullPage: false });

  // Offline page screenshot
  await page.goto('http://localhost:3000/offline.html');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/screenshot-offline.png', fullPage: false });

  await browser.close();
  console.log('Screenshots saved to artifacts/');
})();
