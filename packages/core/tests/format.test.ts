import { expect, test } from 'vite-plus/test';
import { formatClock, formatDistance, formatPace } from '../src/story/format';

test('formatClock', () => {
  expect(formatClock(0)).toBe('0:00');
  expect(formatClock(65.9)).toBe('1:05');
  expect(formatClock(3725)).toBe('1:02:05');
  expect(formatClock(65, true)).toBe('0:01:05');
  expect(formatClock(-3)).toBe('0:00');
});

test('formatPace per sport', () => {
  expect(formatPace('run', 1000 / 285)).toEqual({ value: '4:45', unit: '/km' });
  expect(formatPace('swim', 100 / 105)).toEqual({ value: '1:45', unit: '/100m' });
  expect(formatPace('bike', 10)).toEqual({ value: '36.0', unit: 'km/h' });
  expect(formatPace('run', 0).value).toBe('—');
});

test('formatDistance', () => {
  expect(formatDistance(850)).toEqual({ value: '850', unit: 'm' });
  expect(formatDistance(5321)).toEqual({ value: '5.32', unit: 'km' });
  expect(formatDistance(42195)).toEqual({ value: '42.2', unit: 'km' });
});
