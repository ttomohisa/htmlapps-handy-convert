'use strict';
// Run against the official generated files in the unprivileged PR build job.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const buildSelector = 'details.build-details';


async function prepareApp(page, width, label) {
  assert.equal(await page.locator('.app-mobile-bottom-bar').isVisible(), width <= 600, label + ': functional navigation preserved');
  await page.locator(width<=600?'[data-mobile-key="text"]':'[data-category="text"]').click();
  await page.locator('#textInput').fill('カタカナ');
  assert.equal(await page.locator('#hiraganaResult').innerText(),'かたかな');
}
async function smoke(page) {
  await page.locator('[data-mobile-key="date"]').click();
  await page.locator('#addBaseDate').fill('2026-10-23');await page.locator('#addQuantity').fill('2');await page.locator('#addUnit').selectOption('day');
  assert.match(await page.locator('#addResultMain').innerText(),/2026.*10.*25/);
  console.log('PASS synthetic kana conversion and fixed-date calculation');
}

// Check rendered geometry, including clipping by an ancestor (isVisible alone misses it).
async function auditHeader(page, label) {
  assert.equal(await page.locator('header #versionBadge').count(), 0, label + ': header has no version badge');
  const title = page.locator('header #brandName');
  assert.equal(await title.textContent(), 'Handy Convert', label + ': product name');
  assert.equal(await title.isVisible(), true, label + ': title visible');
  const clipped = await title.evaluate(el => {
    const r = el.getBoundingClientRect(), problems = [];
    if (r.width <= 0 || r.height <= 0 || r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) problems.push('outside viewport');
    if (el.scrollWidth > el.clientWidth + 1) problems.push('title text clipped');
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p), b = p.getBoundingClientRect();
      if (/hidden|clip|auto|scroll/.test(s.overflowX) && (r.left < b.left - 1 || r.right > b.right + 1)) problems.push('ancestor clips x: ' + p.className);
      if (/hidden|clip|auto|scroll/.test(s.overflowY) && (r.top < b.top - 1 || r.bottom > b.bottom + 1)) problems.push('ancestor clips y: ' + p.className);
    }
    return problems;
  });
  assert.deepEqual(clipped, [], label + ': complete header name remains readable');
  const help = page.locator('#helpButton svg');
  assert.equal(await help.isVisible(), true, label + ': Help icon visible');
  assert.ok(await help.evaluate(svg => {
    const paths = [...svg.querySelectorAll('path')], shape = paths.map(p => p.getAttribute('d')).join(' ');
    return /[aAcC]/.test(shape) && paths.some(p => /[hH]\.01/.test(p.getAttribute('d')) && getComputedStyle(p).strokeLinecap === 'round') && svg.getBBox().width > 0;
  }), label + ': question-mark curve and painted dot, not information icon');
  const shield = page.locator('.local-badge svg');
  if (await shield.count()) {
    assert.ok(await shield.evaluate(svg => [...svg.querySelectorAll('path')].some(p => /^M12 3 5 6/.test(p.getAttribute('d')))), label + ': local-processing shield');
  }
}

async function main() {
  const results = path.resolve(__dirname, '..', 'test-results', 'mobile-help');
  fs.mkdirSync(results, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const file of ['dist/index.html', 'dist/index.self-extract.html', 'handy-convert.html']) {
      for (const language of ['ja', 'en']) {
        for (const [width, height] of [[1360, 900], [601, 568], [600, 568], [360, 640], [390,844], [320, 568], [393, 252]]) {
          const context = await browser.newContext({ viewport: { width, height }, locale: language, reducedMotion: 'reduce' });
          const page = await context.newPage();
          const errors = [], requests = [];
          page.on('pageerror', error => errors.push(error.message));
          page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
          page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
          const label = `${file} ${language} ${width}x${height}`;
          try {
            await page.goto(pathToFileURL(path.resolve(__dirname, '..', file)).href);
            await page.locator('#helpButton').waitFor();
            if (await page.locator('html').getAttribute('lang') !== language) await page.locator('#languageButton').click();
            assert.equal(await page.locator('[data-i18n="localBadge"]').textContent(), language === 'en' ? 'Fully local processing' : '完全ローカル処理', label);
            assert.equal(await page.locator('.local-badge').isVisible(), page.viewportSize().width > 820 && (width > 600), label + ': desktop privacy badge only');
            if (await page.locator('.local-badge').isVisible()) assert.ok(await page.locator('.local-badge').evaluate(el => {
              const box = el.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(el.querySelector('[data-i18n="localBadge"]'));
              return box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
                && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1);
            }), label + ': badge text fits');
            assert.equal(await page.locator('main #buildVersion').count(), 0, label);
            assert.equal(await page.locator('footer').isVisible(), page.viewportSize().width > 820, label);
            await prepareApp(page, width, label);

            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': page width');

            await auditHeader(page, label);
        if (file === 'dist/index.html' && [320,360,390,1360].includes(width)) await page.screenshot({path:path.join(results, `${language}-${width}-main.png`)});
        await page.locator('#helpButton').click();
        const visibleHelpText = await page.locator('#helpDialog').innerText();
        assert.doesNotMatch(visibleHelpText, /(?:EN\s*\/\s*JA|JA\s*[\/／]\s*EN|ヘッダーのEN|Use EN in the header)/, label + ': redundant language instructions removed');
        assert.doesNotMatch(visibleHelpText, /閉じるボタン・Escapeキー|Close button.{0,70}Escape/i, label + ': redundant close instruction removed');

            const body = page.locator('#helpDialog .dialog-body');
            assert.ok(await body.evaluate(el => el.lastElementChild.contains(document.querySelector('#buildVersion'))), label + ': build is final body child');
            assert.equal(await page.locator(buildSelector).count(), 1, label);
            assert.equal(await page.locator(buildSelector).isVisible(), true, label);
            const appInfoStyles = await page.locator(buildSelector).evaluate(el => {
              const css = getComputedStyle(el), summary = getComputedStyle(el.querySelector('summary'));
              return {
                sideBorders: [css.borderLeftWidth, css.borderRightWidth],
                radius: css.borderRadius,
                background: css.backgroundColor,
                summaryHeight: parseFloat(summary.minHeight),
                rows: Array.from(el.querySelectorAll('.about-row'), row => getComputedStyle(row).display),
              };
            });
            assert.deepEqual(appInfoStyles.sideBorders, ['0px', '0px'], label + ': neutral app-info dividers only');
            assert.equal(appInfoStyles.radius, '0px', label + ': app info is not a rounded box');
            assert.equal(appInfoStyles.background, 'rgba(0, 0, 0, 0)', label + ': app info no card tint');
            assert.ok(appInfoStyles.summaryHeight >= 44, label + ': app-info target is large enough');
            assert.deepEqual(appInfoStyles.rows, ['flex', 'flex', 'flex'], label + ': three app-info field rows that wrap on narrow screens');
            for (const id of ['buildVersion', 'builtAt']) assert.equal(await page.locator('#' + id).count(), 1, label);

            if (await page.locator(buildSelector).getAttribute('open') === null) {
              const summary = page.locator(buildSelector + ' > summary');
              await summary.focus();
              await page.keyboard.press('Enter');
              assert.equal(await page.locator(buildSelector).getAttribute('open'), '', label);
              assert.notEqual(await page.locator('#buildVersion').innerText(), '—', label);
              assert.notEqual(await page.locator('#builtAt').innerText(), '—', label);
              assert.equal(await page.locator('#buildVersion').innerText(), require('../app.config.json').version, label + ': current app version');
              assert.match(await page.locator('#builtAt').innerText(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/, label + ': actual UTC build timestamp');
              assert.ok((await page.locator(buildSelector).innerText()).includes('MIT License'), label + ': license');
            }
            await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
            const finalItem = page.locator('#builtAt');
            await finalItem.scrollIntoViewIfNeeded();
            const finalBox = await finalItem.boundingBox(), bodyBox = await body.boundingBox();
            console.log('GEOMETRY ' + label + ' ' + JSON.stringify({ finalBox, bodyBox, viewportHeight: height }));
            assert.ok(finalBox && bodyBox && finalBox.y >= 0 && finalBox.y + finalBox.height <= height && finalBox.y >= bodyBox.y - 1 && finalBox.y + finalBox.height <= bodyBox.y + bodyBox.height + 1, label + ': final Help item reachable');
            assert.ok(await body.evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ': Help width');
            const headerBox = await page.locator('#helpDialog .dialog-header').boundingBox();
            assert.ok(headerBox && headerBox.x >= 0 && headerBox.x + headerBox.width <= width && headerBox.y >= 0 && headerBox.y + headerBox.height <= height, label + ': header visible');
            if (file === 'dist/index.html' && [1360, 320].includes(width)) {
              await page.screenshot({ path: path.join(results, `help-${language}-${width}.png`) });
            }
            // Make sure opening the license below the build rows neither clips Help nor hides its close control.
            const mit = page.locator(buildSelector + ' .license-details');
            assert.equal(await mit.getAttribute('open'), null, label + ': license collapsed by default');
            await mit.locator('summary').click();
            assert.match(await mit.locator('pre').innerText(), /MIT License[\s\S]*THE SOFTWARE IS PROVIDED "AS IS"/, label + ': full offline license');
            await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
            assert.ok(await body.evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ': expanded license width');
            assert.equal(await page.locator('#closeHelpButton').isVisible(), true, label + ': close stays visible');
            await mit.locator('summary').click();
            assert.equal(await mit.getAttribute('open'), null, label + ': license toggles closed');
            const dialogBox = await page.locator('#helpDialog').boundingBox();
            assert.ok(finalBox.y >= dialogBox.y - 1 && finalBox.y + finalBox.height <= dialogBox.y + dialogBox.height + 1, label + ': final item inside dialog');
            assert.ok(dialogBox.y > 1, label + ': top coordinate is genuine backdrop');
            const beforeScroll = await page.evaluate(() => scrollY);
            await page.mouse.move(2, 1);
            await page.mouse.wheel(0, 400);
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(() => scrollY), beforeScroll, label + ': background locked');
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('#helpDialog').isVisible(), false, label + ': Escape');
            assert.ok(await page.locator('#helpButton').evaluate(el => el === document.activeElement), label + ': returns focus to Help');
            await page.locator('#helpButton').click();
            await page.locator('#closeHelpButton').click();
            assert.equal(await page.locator('#helpDialog').isVisible(), false, label + ': reopen and Close');
            await page.locator('#helpButton').click();
            await page.mouse.click(2, 1);
            assert.equal(await page.locator('#helpDialog').isVisible(), false, label + ': backdrop');
            if (file !== 'handy-convert.html' && language === 'ja' && width === 360) await smoke(page, results, file);
            assert.deepEqual(errors, [], label + ': console errors');
            assert.deepEqual(requests, [], label + ': external runtime requests');
            console.log('PASS ' + label);
          } catch (error) {
            await page.screenshot({ path: path.join(results, `failure-${file.replace(/[^a-z0-9]/gi, '-')}-${language}-${width}x${height}.png`) }).catch(() => {});
            throw error;
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
