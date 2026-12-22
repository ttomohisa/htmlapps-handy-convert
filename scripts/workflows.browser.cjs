'use strict';
// Exercise the user-facing HTML, not extracted calculator functions. No test libraries ship in the app.
// Run after build: node scripts/workflows.browser.cjs (same Playwright as mobile-help.browser.cjs).
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const candidate = process.env.HANDY_BROWSER_HTML || path.join(__dirname, '../dist/index.html');
const url = /^(?:https?:|file:)/.test(candidate) ? candidate : pathToFileURL(path.resolve(candidate)).href;
const key = name => 'handy-convert:' + name;

async function flows(context, { width, height, language, label }) {
  const page = await context.newPage();
  const errors = [], network = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.isNavigationRequest()) network.push(request.url());
  });
  const loc = selector => page.locator(selector);
  const click = selector => loc(selector).click();
  const fill = (id, value) => loc('#' + id).fill(value);
  const read = id => loc('#' + id).textContent();
  const pick = (id, value) => loc('#' + id).selectOption(value);
  const category = async name => {
    const button = page.locator('[data-category="' + name + '"]:visible,[data-mobile-key="' + name + '"]:visible');
    assert.equal(await button.count(), 1, name + ' must have one visible category control');
    await button.click();
    await page.locator('[data-category-page="' + name + '"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-category-page]:visible').count(), 1);
  };
  const checkWidth = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const copy = async (target, value) => {
    await click('[data-copy-target="' + target + '"]');
    await page.waitForFunction(async expected => (await navigator.clipboard.readText()) === expected, value);
  };
  const savedCities = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key('world-clock-cities'));
  const expectSaved = async ids => assert.deepEqual(await savedCities(), ids);

  try {
    await page.goto(url);
    await loc('#languageButton').waitFor();
    if (url.startsWith('file:')) await context.setOffline(true);
    await category('date');
    if ((await loc('html').getAttribute('lang')) !== language) await click('#languageButton');
    assert.ok(await checkWidth(), label + ' initial layout overflow');
    await fill('betweenStart', '2024-02-28'); await fill('betweenEnd', '2024-03-01');
    assert.match(await read('betweenMain'), /^2/);
    await loc('#countBothEndpoints').check(); assert.match(await read('betweenMain'), /^3/);
    await click('#swapDatesButton');
    assert.equal(await loc('#betweenStart').inputValue(), '2024-03-01');
    assert.match(await read('betweenMain'), language === 'ja' ? /前/ : /earlier/i);
    await fill('betweenEnd', ''); assert.equal(await loc('#betweenError').isVisible(), true);
    assert.equal(await read('betweenMain'), '—');
    await fill('addBaseDate', '2024-01-31'); await fill('addQuantity', '1'); await pick('addUnit', 'month');
    assert.match(await read('addResultMain'), language === 'ja' ? /2024年2月29日/ : /February 29, 2024/);
    await fill('addQuantity', '100001'); assert.equal(await loc('#addError').isVisible(), true);
    assert.ok(await loc('[data-copy-target="addResultCopy"]').isDisabled());
    await fill('gregorianDate', '2019-04-30'); assert.match(await read('eraResultMain'), /平成31|Heisei 31/);
    await fill('gregorianDate', '2019-05-01'); assert.match(await read('eraResultMain'), /令和元|Reiwa 1/);

    // Tue Jan 12 minus two business days crosses a manually entered Monday
    // closure and the weekend. Saturday is also typed twice, but appears once.
    const businessDate = (expectedJa, expectedEn) => language === 'ja' ? expectedJa : expectedEn;
    const businessCopy = loc('[data-copy-target="businessResultCopy"]');
    const skips = loc('#businessSkipped > li');
    await fill('businessDue', '2027-01-12'); await fill('businessDays', '2');
    await fill('businessHolidays', '2027-01-11\n\n2027-01-09\n2027-01-09');
    assert.match(await read('businessResultMain'), businessDate(/2027年1月7日/, /January 7, 2027/));
    const skippedDetails = loc('#businessSkippedDetails');
    if (await skippedDetails.getAttribute('open') === null) await skippedDetails.locator('summary').click();
    assert.equal(await skips.count(), 3, 'one row per skipped calendar date');
    const skippedDates = await skips.allTextContents();
    for (const [day, entry] of [[11, skippedDates[0]], [10, skippedDates[1]], [9, skippedDates[2]]])
      assert.match(entry, new RegExp('2027-01-0?' + day + '|1月' + day + '日|January ' + day + ', 2027'));
    assert.match(skippedDates[0], businessDate(/休業/, /closure|closed/i));
    assert.match(skippedDates[1], businessDate(/週末|土日/, /weekend/i));
    await copy('businessResultCopy', (await read('businessResultMain')).trim());

    // Invalid input must never leave copy or skipped dates from an earlier result.
    await fill('businessHolidays', '2027-01-11\n2027-02-29');
    assert.ok(await loc('#businessError').isVisible(), 'non-leap custom date');
    assert.ok(await businessCopy.isDisabled(), 'no stale deadline copy on invalid date');
    assert.equal(await skips.count(), 0, 'stale skips have been removed');
    await fill('businessHolidays', '');
    assert.match(await read('businessResultMain'), businessDate(/2027年1月8日/, /January 8, 2027/));
    for (const n of ['0', '-1', '1.5', '367', '']) {
      await fill('businessDays', n);
      assert.ok(await loc('#businessError').isVisible(), 'invalid business days: ' + n);
      assert.ok(await businessCopy.isDisabled());
    }
    await fill('businessDays', '1');
    await fill('businessDue', '0001-01-01');
    assert.ok(await loc('#businessError').isVisible(), 'cannot underflow start of supported calendar');
    assert.ok(await businessCopy.isDisabled());
    await fill('businessDue', '2024-03-01');
    assert.match(await read('businessResultMain'), businessDate(/2024年2月29日/, /February 29, 2024/));
    await fill('businessHolidays', '2024-02-29');
    assert.match(await read('businessResultMain'), businessDate(/2024年2月28日/, /February 28, 2024/));
    assert.ok(await checkWidth(), label + ' business-deadline layout overflow');

    await category('time');
    await pick('timezoneSource', 'new-york'); await pick('timezoneTarget', 'tokyo');
    await fill('timezoneDate', '2026-03-08'); await fill('timezoneTime', '02:30');
    assert.ok(await loc('#timezoneError').isVisible(), 'nonexistent New York time');
    assert.ok(await loc('[data-copy-target="timezoneResultIso"]').isDisabled(), 'no stale output');
    await fill('timezoneDate', '2026-11-01'); await fill('timezoneTime', '01:30');
    assert.ok(await loc('#timezoneAmbiguity').isVisible(), 'fall-back overlap');
    await copy('timezoneResultIso', '2026-11-01T14:30+09:00');
    await loc('input[name="timezoneOccurrence"][value="1"]').check();
    await copy('timezoneResultIso', '2026-11-01T15:30+09:00');
    await click('#swapTimezonesButton');
    assert.equal(await read('timezoneResultIso'), '2026-11-01T01:30-05:00');
    assert.ok(await checkWidth(), label + ' time layout overflow');

    // Apply the exact legacy storage shape (not editor-state serialization); reload must honor it.
    await page.evaluate(([k, l]) => {
      localStorage.setItem(k + 'world-clock-cities', JSON.stringify(['london']));
      localStorage.setItem(k + 'category', 'time');
      localStorage.setItem(k + 'language', l);
    }, [key(''), language]);
    await page.reload(); await loc('[data-remove-city="london"]').waitFor();
    assert.equal(await loc('html').getAttribute('lang'), language);
    assert.equal(await loc('[data-category-page="time"]').isVisible(), true);
    const search = loc('#citySearch');
    await search.fill('Kathmandu'); await search.press('ArrowDown'); await search.press('Escape');
    assert.ok(await loc('#citySearchResults').isHidden(), 'Escape must dismiss the suggestions');
    await search.press('Enter'); await expectSaved(['london']); // No default or hidden addition.
    await search.fill('Paris'); await search.press('ArrowDown'); await search.press('Enter');
    await expectSaved(['london', 'paris']);
    await click('[data-remove-city="paris"]'); await expectSaved(['london']);
    await click('#appToastAction'); await expectSaved(['london', 'paris']);

    await category('text');
    const original = ' Ａ１２－ガは🦊\n';
    await fill('textInput', original);
    assert.equal(await read('hiraganaResult'), ' Ａ１２－がは🦊\n');
    const details = loc('#widthLetters').locator('xpath=ancestor::details[1]');
    if (await details.count() && !(await loc('#widthLetters').isVisible())) await details.locator('summary').click();
    for (const id of ['widthLetters', 'widthSymbols', 'widthSpaces']) await loc('#' + id).uncheck();
    assert.equal(await read('halfwidthResult'), ' Ａ12－ｶﾞは🦊\n');
    await copy('halfwidthResult', ' Ａ12－ｶﾞは🦊\n');
    await click('[data-reuse-target="halfwidthResult"]');
    assert.equal(await loc('#textInput').inputValue(), ' Ａ12－ｶﾞは🦊\n');
    await click('#appToastAction'); assert.equal(await loc('#textInput').inputValue(), original);
    await click('#clearTextButton'); assert.equal(await loc('#textInput').inputValue(), '');
    assert.ok(await loc('[data-copy-target="halfwidthResult"]').isDisabled());
    await click('#appToastAction'); assert.equal(await loc('#textInput').inputValue(), original);
    // The digit-only preset must leave kana width, Japanese punctuation,
    // dash styles, spaces, a combining mark, emoji, tabs and line breaks alone.
    const address = '　ＡB－-、｡。「」ガﾊﾟが e\u0301🦊\t１２3\n';
    const halfDigits = address.replace('１２3', '123'), fullDigits = address.replace('１２3', '１２３');
    await fill('textInput', address);
    await click('#digitsOnlyButton');
    assert.equal(await read('halfwidthResult'), halfDigits);
    assert.equal(await read('fullwidthResult'), fullDigits);
    assert.equal(await read('halfwidthKanaResult'), '　ＡB－-､｡｡｢｣ｶﾞﾊﾟｶﾞ e\u0301🦊\t１２3\n', 'explicit kana tool remains independent');
    assert.ok(await loc('#widthDigits').isChecked());
    assert.ok(await loc('#keepKanaWidth').isChecked());
    for (const id of ['widthLetters', 'widthSymbols', 'widthSpaces']) assert.ok(!(await loc('#' + id).isChecked()));
    await copy('halfwidthResult', halfDigits);
    await copy('fullwidthResult', fullDigits);
    await loc('#widthDigits').uncheck();
    assert.equal(await read('halfwidthResult'), address, 'deselecting digits makes preset an identity transform');
    await loc('#widthDigits').check();
    await loc('#keepKanaWidth').uncheck();
    assert.notEqual(await read('halfwidthResult'), halfDigits, 'legacy kana width converts again');
    await click('#digitsOnlyButton');
    assert.equal(await read('halfwidthResult'), halfDigits);
    await fill('textInput', '🦊'.repeat(6000)); assert.equal(await read('hiraganaResult'), '🦊'.repeat(6000));
    assert.ok(await checkWidth(), label + ' long text layout overflow');

    // Rotate without losing input/category; the bottom bar or tab row must remain operable.
    await page.setViewportSize({ width: height, height: width });
    assert.equal(await loc('#textInput').inputValue(), '🦊'.repeat(6000));
    assert.ok(await checkWidth(), label + ' rotated layout overflow');
    await category('time'); await category('text');
    await page.reload(); await loc('#textInput').waitFor();
    assert.equal(await loc('#textInput').inputValue(), '', 'user text is not persisted');
    assert.equal(await loc('#keepKanaWidth').isChecked(), false, 'conversion targets are not persisted');
    await category('date');
    assert.equal(await loc('#businessHolidays').inputValue(), '', 'manual holiday dates are not persisted');
    assert.equal(await loc('#businessDue').inputValue(), '', 'deadline is not persisted');
    await expectSaved(['london', 'paris']);
    await page.evaluate(k => localStorage.setItem(k, '{invalid'), key('world-clock-cities'));
    await page.reload(); await category('time');
    assert.ok(await loc('#worldClockList [data-remove-city]').count() > 0, 'corrupt optional city storage falls back');
    assert.deepEqual(errors, [], label + ' console');
    assert.deepEqual(network, [], label + ' unexpected requests');
    console.log('PASS ' + label + ' — dates, calculated deadline + custom closures, DST copy, city cancel/Undo, digit-only copy, legacy storage, rotation, reload.');
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch(process.env.HANDY_BROWSER_EXECUTABLE ? { executablePath: process.env.HANDY_BROWSER_EXECUTABLE } : {});
  try {
    for (const s of [{ width: 1360, height: 900, language: 'en' }, { width: 320, height: 640, language: 'ja' }]) {
      const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, locale: s.language, timezoneId: 'UTC', hasTouch: s.width < 600, permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: 'reduce' });
      try { await flows(context, { ...s, label: s.language + ' ' + s.width + 'x' + s.height }); }
      finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
