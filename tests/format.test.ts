// These outputs are what the Monkey C engine (DialedFormat.mc) produces for the same inputs.
// Change both together.
import { describe, expect, it } from 'vitest';
import { duration, fixed1, formatData, formatDate, formatTime, formatValue, parseDateFormat, ruleValue, timeOfDay, type Env } from '../src/core/format';
import { createElement } from '../src/core/schema';

const env: Env = { hour: 21, min: 5, sec: 9, dow: 2, day: 29, month: 12, year: 2026, is24: true, metric: true };

describe('time', () => {
  it('formats parts', () => {
    expect(formatTime({ part: 'hm', sep: ':', lead: true, case: 'none' }, env)).toBe('21:05');
    expect(formatTime({ part: 'hm', sep: ':', lead: true, case: 'none' }, { ...env, is24: false })).toBe('09:05');
    expect(formatTime({ part: 'hm', sep: '', lead: false, case: 'none' }, { ...env, is24: false })).toBe('905');
    expect(formatTime({ part: 'h', sep: ':', lead: false, case: 'none' }, { ...env, hour: 0, is24: false })).toBe('12');
    expect(formatTime({ part: 's', sep: ':', lead: true, case: 'none' }, env)).toBe('09');
    expect(formatTime({ part: 'ampm', sep: ':', lead: true, case: 'lower' }, env)).toBe('pm');
  });
});

describe('date', () => {
  it('parses tokens longest-first', () => {
    expect(parseDateFormat('ddd d mmm')).toEqual([2, ' ', 0, ' ', 6]);
    expect(parseDateFormat('dddd, mmmm yyyy')).toEqual([3, ', ', 7, ' ', 9]);
  });
  it('formats', () => {
    expect(formatDate({ format: 'ddd d mmm', case: 'upper' }, env)).toBe('TUE 29 DEC');
    expect(formatDate({ format: 'dd.mm.yy', case: 'none' }, { ...env, day: 3, month: 1 })).toBe('03.01.26');
    expect(formatDate({ format: 'dddd', case: 'none' }, env)).toBe('Tuesday');
  });
});

describe('values', () => {
  const o = { metric: true, is24: true };
  it('counts', () => {
    expect(formatValue('steps', 8432, { ...o, fmt: 'plain' })).toBe('8432');
    expect(formatValue('steps', 8432, { ...o, fmt: 'commas' })).toBe('8,432');
    expect(formatValue('steps', 8432, { ...o, fmt: 'short' })).toBe('8.4k');
    expect(formatValue('steps', 123456, { ...o, fmt: 'short' })).toBe('123k');
    expect(formatValue('steps', 950, { ...o, fmt: 'short' })).toBe('950');
    expect(formatValue('calories', 1840, { ...o, unit: true })).toBe('1840 kcal');
  });
  it('units and conversions', () => {
    expect(formatValue('weeklyRun', 32400, { ...o, unit: true })).toBe('32.4 km');
    expect(formatValue('weeklyRun', 32400, { metric: false, is24: true, unit: true })).toBe('20.1 mi');
    expect(formatValue('weeklyBike', 154000, o)).toBe('154');
    expect(formatValue('temperature', 14, { ...o, unit: true })).toBe('14°');
    expect(formatValue('temperature', 14, { metric: false, is24: true })).toBe('57');
    expect(formatValue('battery', 76.4, { ...o, unit: true })).toBe('76%');
    expect(formatValue('recoveryTime', 1080, { ...o, unit: true })).toBe('18h');
    expect(formatValue('recoveryTime', 61, o)).toBe('2');
    expect(formatValue('pressure', 101320, o)).toBe('1013');
    expect(formatValue('altitude', 100, { metric: false, is24: true })).toBe('328');
    expect(formatValue('highLow', 17, o)).toBe('17°/9°');
    expect(formatValue('weather', 3, o)).toBe('Rain');
  });
  it('times', () => {
    expect(formatValue('sunset', 61920, o)).toBe('17:12');
    expect(formatValue('sunset', 61920, { metric: true, is24: false })).toBe('5:12');
    expect(timeOfDay(28680, true)).toBe('07:58');
    expect(duration(12300)).toBe('3:25:00');
    expect(duration(1230)).toBe('20:30');
  });
  it('missing values', () => {
    expect(formatValue('heartRate', null, { ...o, unit: true })).toBe('--');
    expect(formatValue('trainingStatus', '', o)).toBe('--');
  });
  it('rounds half away from zero like Monkey C', () => {
    expect(fixed1(0.05)).toBe('0.1');
    expect(fixed1(-0.05)).toBe('-0.1');
    expect(fixed1(2)).toBe('2.0');
  });
  it('prefix, suffix and case', () => {
    const el = createElement('data', { field: 'heartRate', prefix: 'hr ', suffix: '!', case: 'upper', unit: true });
    expect(formatData(el, 62, env)).toBe('HR 62 BPM!');
  });
  it('rule values are in display units', () => {
    expect(ruleValue('weeklyRun', 40000, true)).toBe(40);
    expect(ruleValue('recoveryTime', 120, true)).toBe(2);
    expect(ruleValue('trainingStatus', 'x', true)).toBeNull();
  });
});
