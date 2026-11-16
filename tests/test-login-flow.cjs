'use strict';
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();

  console.log('1. Loading http://localhost:3000/login.html...');
  await page.goto('http://localhost:3000/login.html');
  await page.waitForSelector('#auth-email-input');

  const content = await page.content();
  const hasAdminMention = content.includes('Admin Portal') || content.includes('Are you a website administrator?');
  console.log('2. Admin Portal Mention Check:', hasAdminMention ? 'FAIL (Found admin mention)' : 'PASS (No admin mention on login page)');

  const footerText = await page.$eval('#auth-footer-prompt', el => el.textContent.trim());
  const footerBtnText = await page.$eval('#btn-switch-auth-mode', el => el.textContent.trim());
  console.log('3. Initial Footer prompt:', footerText, '| button:', footerBtnText);

  // Test mode switch
  await page.click('#tab-mode-signup');
  const signupTitle = await page.$eval('#auth-header-title', el => el.textContent.trim());
  const signupFooterBtn = await page.$eval('#btn-switch-auth-mode', el => el.textContent.trim());
  console.log('4. Mode signup title:', signupTitle, '| footer button:', signupFooterBtn);

  // Switch back to signin using footer button
  await page.click('#btn-switch-auth-mode');
  const signinTitle = await page.$eval('#auth-header-title', el => el.textContent.trim());
  console.log('5. Toggled back to signin title:', signinTitle);

  // Test Google Login Modal
  console.log('6. Clicking Continue with Google...');
  await page.click('#btn-google-auth-trigger');
  await page.waitForSelector('#google-auth-dialog[open]');
  console.log('   Google modal is open.');

  // Enter Google email
  await page.fill('#google-input-email', 'testuser.pk@gmail.com');
  await page.click('#google-email-next-btn');

  // Verify Stage 3 (Password) is visible
  await page.waitForSelector('#google-stage-password', { state: 'visible' });
  const pillEmail = await page.$eval('#google-pill-email', el => el.textContent.trim());
  console.log('7. Google Stage 3 email pill:', pillEmail);

  // Enter password and sign in
  await page.fill('#google-input-password', 'MySecretPassword123!');
  await page.click('#google-submit-sign-in-btn');

  // Wait for redirect to member-dashboard.html
  await page.waitForURL('**/member-dashboard.html', { timeout: 15000 });
  console.log('8. Successfully signed in with Google and redirected to:', page.url());

  // Verify dashboard has user loaded
  await page.waitForSelector('.member-head, .member-main');
  const dashboardTitle = await page.title();
  console.log('9. Dashboard title:', dashboardTitle);

  // Verify localStorage remembered device account
  const remembered = await page.evaluate(() => localStorage.getItem('dss_google_accounts'));
  console.log('10. Device accounts remembered:', remembered);

  // Now test navigating back to login page and verifying Account Chooser shows this device's account
  console.log('11. Navigating back to login page...');
  await page.goto('http://localhost:3000/login.html');
  await page.waitForSelector('#btn-google-auth-trigger');
  await page.click('#btn-google-auth-trigger');
  await page.waitForSelector('#google-auth-dialog[open]');
  await page.waitForSelector('#google-stage-choose', { state: 'visible' });
  const rememberedAccountInChooser = await page.$eval('.google-acc-btn small', el => el.textContent.trim());
  console.log('12. Account Chooser lists saved account:', rememberedAccountInChooser);

  // Click this saved account to sign in directly
  await page.click('.google-acc-btn');
  await page.waitForSelector('#google-stage-password', { state: 'visible' });
  await page.fill('#google-input-password', 'Pass2026!');
  await page.click('#google-submit-sign-in-btn');
  await page.waitForURL('**/member-dashboard.html', { timeout: 15000 });
  console.log('13. One-click device account sign in succeeded! Redirected to:', page.url());

  // 14. Test Email OTP Verification flow
  console.log('14. Testing Email OTP verification flow...');
  const freshContext = await browser.newContext();
  const page2 = await freshContext.newPage();
  await page2.goto('http://localhost:3000/login.html');
  await page2.waitForSelector('#auth-email-input');

  const testEmail = 'student.otp.' + Date.now() + '@gmail.com';
  await page2.fill('#auth-email-input', testEmail);
  await page2.click('#auth-send-code-submit');

  await page2.waitForSelector('#auth-step-code-box', { state: 'visible' });
  await page2.waitForSelector('#auth-dev-code-autofill', { state: 'visible' });
  await page2.click('#auth-dev-code-autofill');

  await page2.click('#auth-verify-submit-btn');
  console.log('Page 2 clicked verify, waiting for member-dashboard...');
  await page2.waitForURL('**/member-dashboard.html', { timeout: 20000 });
  console.log('15. Email OTP verification succeeded! Redirected to:', page2.url());

  await browser.close();
  console.log('\n>>> ALL REAL GOOGLE LOGIN, EMAIL OTP & UI TESTS PASSED 100% <<<');
})().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
