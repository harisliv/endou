import { describe, expect, test } from 'vite-plus/test';
import { classifyLaps, type RawLap } from '../src/laps';

const lap = (distance: number, avgSpeed: number, avgWatts: number | null = null): RawLap => ({
  start: 0,
  end: 60,
  distance,
  avgSpeed,
  avgHr: null,
  avgWatts,
  avgCadence: null,
});

describe('classifyLaps', () => {
  test('track intervals: fast reps are work, jog recoveries are easy, standing still is rest', () => {
    const laps = [lap(1000, 3), lap(400, 5.5), lap(200, 2.8), lap(400, 5.6), lap(0, 0), lap(400, 5.4), lap(1000, 3.1)];
    expect(classifyLaps(laps).map((l) => l.effort)).toEqual(['easy', 'work', 'easy', 'work', 'rest', 'work', 'easy']);
  });

  test('a steady run is all work', () => {
    const laps = [lap(1000, 3.3), lap(1000, 3.4), lap(1000, 3.35), lap(1000, 3.5)];
    expect(classifyLaps(laps).every((l) => l.effort === 'work')).toBe(true);
  });

  test('a trainer ride with no distance is never rest', () => {
    const laps = [lap(0, 0), lap(0, 0)];
    expect(classifyLaps(laps).map((l) => l.effort)).toEqual(['work', 'work']);
  });

  test('power decides when every moving lap has it', () => {
    // Same speed everywhere (no speed sensor), but power separates the efforts.
    const laps = [lap(0, 0, 150), lap(0, 0, 300), lap(0, 0, 140), lap(0, 0, 310)];
    expect(classifyLaps(laps).map((l) => l.effort)).toEqual(['easy', 'work', 'easy', 'work']);
  });

  test('keeps the lap fields', () => {
    const [out] = classifyLaps([{ ...lap(400, 5), avgHr: 170, avgCadence: 90 }]);
    expect(out).toMatchObject({ distance: 400, avgSpeed: 5, avgHr: 170, avgCadence: 90, effort: 'work' });
  });
});
