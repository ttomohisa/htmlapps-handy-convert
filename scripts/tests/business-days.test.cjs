// Exercise the production helpers from source or the readable build chosen by check-repository.ps1.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(process.env.HANDY_CONVERT_HTML || path.join(__dirname, '../../src/index.template.html'), 'utf8');
const start = source.indexOf('      function utcCalendarDate(');
const end = source.indexOf('      function weekdayName(', start);
assert.ok(start >= 0 && end > start, 'production calendar helpers exist');
const ctx = vm.createContext({});
vm.runInContext('const DAY_MS = 86400000;\n' + source.slice(start, end), ctx);
const holidays = raw => ctx.parseBusinessHolidays(raw);
const calculate = (value, offset, raw = '') => ctx.calculateBusinessDate(ctx.parseYmd(value), offset, holidays(raw).days);
const entries = result => Array.from(result.skipped, item => [item.value, item.reason]);

test('manually entered holidays accept trim, mixed line endings, blanks and duplicate dates', () => {
  const result = holidays(' \r\n 2026-12-29 \r\n\r2026-12-25\n2026-12-29 \n');
  assert.equal(result.error, null);
  assert.equal(result.line, null);
  assert.deepEqual(Array.from(result.days), ['2026-12-29', '2026-12-25']);
  assert.equal(holidays(' \n\t\n').days.size, 0);
});

test('a bad date invalidates the full list and identifies the original row', () => {
  for (const bad of ['2026-02-29', '0000-01-01', '10000-01-01', '2026-4-01', '2026/04/01', '2026-04-01, 2026-04-02', '2026-04-01 holiday', '<b>2026-04-01</b>']) {
    const result = holidays('2024-02-29\n\n' + bad);
    assert.equal(result.error, 'invalidHolidayDate', bad);
    assert.equal(result.line, 3, bad);
    assert.equal(result.days, null, bad);
  }
});

test('pasted text and distinct date counts are bounded independently', () => {
  assert.equal(holidays(' '.repeat(16001)).error, 'holidayInputTooLarge');
  const base = ctx.parseYmd('2024-01-01');
  const dates = Array.from({ length: 367 }, (_, i) => ctx.addDays(base, i).value);
  assert.equal(holidays([...dates.slice(0, 366), dates[0], dates[365]].join('\n')).days.size, 366);
  assert.equal(holidays(dates.join('\n')).error, 'tooManyHolidays');
});

test('three business days before a deadline exclude the base, weekends and manual holidays', () => {
  const result = calculate('2026-12-29', -3, '2026-12-25\n2026-12-25\n2026-12-26\n2026-12-29\n2027-01-01');
  assert.equal(result.date.value, '2026-12-23');
  assert.deepEqual(entries(result), [['2026-12-27', 'weekend'], ['2026-12-26', 'weekend'], ['2026-12-25', 'holiday']]);
  assert.equal(result.skippedCount, 3);
  assert.equal(result.skippedWeekendCount, 2);
  assert.equal(result.skippedHolidayCount, 1);
  assert.equal(result.omittedCount, 0);
});

test('forward counting crosses a year boundary, preserving the descending alternative', () => {
  const result = calculate('2026-12-31', 2, '2027-01-01\n2027-01-02');
  assert.equal(result.date.value, '2027-01-05');
  assert.deepEqual(entries(result), [['2027-01-01', 'holiday'], ['2027-01-02', 'weekend'], ['2027-01-03', 'weekend']]);
  assert.equal(calculate(result.date.value, -2, '2027-01-01\n2027-01-02').date.value, '2026-12-31');
});

test('for zero, a weekend or listed base is returned unchanged with no exclusions', () => {
  for (const value of ['2026-12-26', '2026-12-25']) {
    const result = calculate(value, 0, '2026-12-25\n2026-12-26');
    assert.equal(result.date.value, value);
    assert.equal(result.skippedCount, 0);
    assert.deepEqual(entries(result), []);
  }
  // A nonbusiness base is not silently moved before stepping.
  assert.equal(calculate('2026-12-26', 1).date.value, '2026-12-28');
  assert.equal(calculate('2026-12-27', -1).date.value, '2026-12-25');
});

test('leap days, years 0001–0099 and local DST transitions remain calendar days', () => {
  assert.equal(calculate('2024-02-28', 1).date.value, '2024-02-29');
  assert.equal(calculate('2024-02-28', 1, '2024-02-29').date.value, '2024-03-01');
  assert.equal(calculate('0100-01-01', -1).date.value, '0099-12-31');
  assert.equal(calculate('2027-03-12', 1).date.value, '2027-03-15');
});

test('bounds and invalid offsets never produce a previous/next-year placeholder', () => {
  assert.equal(calculate('0001-01-01', -1), null);
  assert.equal(calculate('9999-12-31', 1), null);
  assert.equal(calculate('9999-12-30', 1).date.value, '9999-12-31');
  assert.equal(calculate('9999-12-30', 1, '9999-12-31'), null);
  assert.equal(calculate('not a date', 1), null);
  for (const offset of [0.5, NaN, Infinity, 100001, -100001, '1']) assert.equal(calculate('2026-12-25', offset), null);
});

test('large offsets keep exact counts while limiting the UI preview to 20 skipped dates', () => {
  const result = calculate('2024-01-01', 100000);
  assert.equal(ctx.daysBetween(ctx.parseYmd('2024-01-01'), result.date), 140000);
  assert.equal(result.skippedWeekendCount, 40000);
  assert.equal(result.skippedHolidayCount, 0);
  assert.equal(result.skippedCount, 40000);
  assert.equal(result.skipped.length, 20);
  assert.equal(result.omittedCount, 39980);
  assert.deepEqual(entries(result).slice(0, 2), [['2024-01-06', 'weekend'], ['2024-01-07', 'weekend']]);
});

test('collapsible detail can request all skipped dates for the UI limit', () => {
  const base = ctx.parseYmd('2026-12-29');
  const blockedWeekdays = new Set();
  for (let i = 1; blockedWeekdays.size < 366; i += 1) {
    const candidate = ctx.addDays(base, -i);
    if (![0, 6].includes(candidate.date.getUTCDay())) blockedWeekdays.add(candidate.value);
  }
  const result = ctx.calculateBusinessDate(base, -366, blockedWeekdays, 800);
  assert.equal(result.skippedHolidayCount, 366);
  assert.equal(result.skippedCount, result.skipped.length);
  assert.equal(result.omittedCount, 0);
  assert.ok(result.skippedCount < 800);
});
