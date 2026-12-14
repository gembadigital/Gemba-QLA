import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeQla, QlaInput } from './qla.ts';
import { computeQuality } from './quality.ts';

const bases = { malzeme: 250_000_000, iscilik: 90_000_000, enerji: 50_000_000 };
const opts = { scrapConversionShare: 0.5, reworkEffort: 0.5 };

const base: QlaInput = {
  turnover: 500_000_000,
  costPct: { malzeme: 50, iscilik: 18, enerji: 10, bakim: 7, genel: 15 },
  scrapPct: 0, reworkPct: 0, overtimePct: 0,
  plannedEffPct: 0, actualEffPct: 0, oeePct: 0,
  setupPerWeek: 0, setupMinutes: 0, setupMachines: 0, setupOperators: 0,
  laborCostMonthly: 0, operators: 0,
  recommendedDays: 104,
  budgetOf: d => d * 24_500,
};

test('kalitesizlik oranı = hurda + rework + toplam fire; toplam fire = proses + teknolojik', () => {
  const q = computeQuality({ scrapPct: 1.8, reworkPct: 2.7, processFirePct: 3, techFirePct: 1.2 }, bases, opts);
  assert.equal(q.fireTotalPct, 4.2);
  assert.equal(q.copqPct, 8.7);
});

test('eski kayıt (yalnız hurda + rework) değişmeden aynı sonucu verir', () => {
  const q = computeQla({ ...base, scrapPct: 3, reworkPct: 2 });
  assert.equal(q.lossByKey.hurda, 9_600_000);   // %3 × (250M + 0,5 × 140M)
  assert.equal(q.lossByKey.kalite, 1_400_000);  // %2 × 0,5 × 140M
  assert.equal(q.quality.copqPct, 5);
});

test('fire yalnızca malzeme kaybıdır ve Hurda & Fire kalemine eklenir', () => {
  const q = computeQla({ ...base, scrapPct: 3, processFirePct: 2, techFirePct: 1 });
  // 9,6M + %3 × 250M = 17,1M
  assert.equal(q.lossByKey.hurda, 17_100_000);
  assert.match(q.losses.find(l => l.key === 'hurda')!.formula, /Proses firesi %2 × Malzeme/);
});

test('boş alan = veri yok; kayba girmez', () => {
  const q = computeQla({ ...base });
  assert.equal(q.losses.find(l => l.key === 'hurda')!.hasData, false);
  assert.equal(q.quality.copqPct, 0);
});

test('fire OEE kalite bileşenine girmez (yalnız hurda + rework)', () => {
  const q = computeQuality({ scrapPct: 2, reworkPct: 1, processFirePct: 5 }, bases, opts);
  assert.equal(q.oeeQualityLossFrac, 0.03);
});

test('kalite dışındaki kalemler fire girişiyle değişmez', () => {
  const x = { ...base, overtimePct: 8, plannedEffPct: 85, actualEffPct: 70, laborCostMonthly: 48_000, operators: 120 };
  const a = computeQla(x), b = computeQla({ ...x, processFirePct: 4, techFirePct: 2 });
  for (const k of ['mesai', 'iscilik', 'durus', 'ariza', 'kapasite', 'stok'] as const) assert.equal(a.lossByKey[k], b.lossByKey[k]);
});

test('kalite reti toplam fireye girer ve malzeme kaybı sayılır', () => {
  const q = computeQuality({ scrapPct: 0.07, reworkPct: 1, processFirePct: 10.03, techFirePct: 1.25, retPct: 0.32 }, bases, opts);
  assert.equal(q.fireTotalPct, 11.6);
  assert.equal(q.copqPct, 12.67);
  assert.equal(q.lines.find(l => l.kind === 'ret')!.amount, Math.round(0.0032 * 250_000_000));
});
