import { expect, test } from 'vite-plus/test';
import { HR_ZONE_COLORS, hrZone, hrZoneColor } from '../src/hrZones';

test('zones are 10 % bands of max heart rate from 50 %', () => {
  expect(hrZone(80, 200)).toBe(1);
  expect(hrZone(100, 200)).toBe(1);
  expect(hrZone(120, 200)).toBe(2);
  expect(hrZone(140, 200)).toBe(3);
  expect(hrZone(160, 200)).toBe(4);
  expect(hrZone(179, 200)).toBe(4);
  expect(hrZone(180, 200)).toBe(5);
  expect(hrZone(220, 200)).toBe(5);
});

test('zone colours follow Garmin', () => {
  expect(hrZoneColor(185, 185)).toBe(HR_ZONE_COLORS[4]);
  expect(hrZoneColor(60, 185)).toBe(HR_ZONE_COLORS[0]);
});
