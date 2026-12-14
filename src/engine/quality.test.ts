import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeQla, QlaInput } from './qla.ts';
import { computeQuality, emptyQualityItem, legacyQualityItems, parseAmount, QualityItems } from './quality.ts';

const bases = { turnover: 500_000_000, malzeme: 250_000_000, iscilik: 90_000_000, enerji: 50_000_000 };
const opts = { scrapConversionShare: 0.5, reworkEffort: 0.5, productionUnit: 'Adet' };
const item = (kind: Parameters<typeof emptyQualityItem>[0], over: Partial<ReturnType<typeof emptyQualityItem>>) =>
  ({ ...emptyQualityItem(kind), ...over });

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

test('eski kayıt (hurda % + rework %) yeni yapıda aynı sonucu verir', () => {
  const legacy = computeQla({ ...base, scrapPct: 3, reworkPct: 2 });
  const viaItems = computeQla({ ...base, quality: legacyQualityItems('3', '2') });
  assert.equal(legacy.lossByKey.hurda, 9_600_000);
  assert.equal(viaItems.lossByKey.hurda, 9_600_000);
  assert.equal(viaItems.lossByKey.kalite, 1_400_000);
});

test('veri yok sıfır değil "veri-yok" durumudur ve kayba girmez', () => {
  const q = computeQuality({}, bases, opts);
  assert.ok(q.lines.every(l => l.status === 'veri-yok'));
  assert.equal(q.total, 0);
  assert.equal(q.materialHasData, false);
  const r = computeQla({ ...base, quality: {} });
  assert.equal(r.losses.find(l => l.key === 'hurda')!.hasData, false);
});

test('yalnızca seçilen yöntem kullanılır — oran ve tutar toplanmaz', () => {
  const items: QualityItems = { hurda: item('hurda', { method: 'tutar', ratePct: '3', annualCost: '1.000.000' }) };
  const q = computeQuality(items, bases, opts);
  assert.equal(q.materialLoss, 1_000_000);
});

test('miktar × birim maliyet yöntemi', () => {
  const items: QualityItems = { proses: item('proses', { method: 'oran', ratePct: '2', unit: 'Kg', costBase: 'birim', prodQty: '500.000', unitCost: '40' }) };
  const q = computeQuality(items, bases, opts);
  assert.equal(q.materialLoss, 400_000); // 500.000 kg × %2 × 40
});

test('proses/teknolojik fire maliyet yapısında yalnızca malzeme giderinden', () => {
  const items: QualityItems = { teknolojik: item('teknolojik', { method: 'oran', ratePct: '4', unit: 'Kg' }) };
  const q = computeQuality(items, bases, opts);
  assert.equal(q.materialLoss, 10_000_000); // %4 × 250M
});

test('hurdaya sayılan kalite ret tekrar eklenmez; ayrı ret eklenir', () => {
  const hurda = item('hurda', { method: 'tutar', annualCost: '2000000' });
  const inside = computeQuality({ hurda, ret: item('ret', { method: 'tutar', annualCost: '500000', retClass: 'hurda' }) }, bases, opts);
  assert.equal(inside.materialLoss, 2_000_000);
  assert.equal(inside.lines.find(l => l.kind === 'ret')!.status, 'dahil');
  const separate = computeQuality({ hurda, ret: item('ret', { method: 'tutar', annualCost: '500000', retClass: 'ayri' }) }, bases, opts);
  assert.equal(separate.materialLoss, 2_500_000);
});

test('hurdada sayılan ret ama hurda verisi yoksa uyarı verilir', () => {
  const q = computeQuality({ ret: item('ret', { method: 'oran', ratePct: '1', retClass: 'hurda' }) }, bases, opts);
  assert.equal(q.total, 0);
  assert.ok(q.warnings.some(w => w.includes('hurda verisi girilmemiş')));
});

test('rework ürünün tüm maliyetini değil ek maliyeti sayar; tutar da girilebilir', () => {
  const byRate = computeQuality({ rework: item('rework', { method: 'oran', ratePct: '2' }) }, bases, opts);
  assert.equal(byRate.reworkLoss, 1_400_000); // %2 × %50 × (90M + 50M)
  const byAmount = computeQuality({ rework: item('rework', { method: 'tutar', annualCost: '750.000' }) }, bases, opts);
  assert.equal(byAmount.reworkLoss, 750_000);
});

test('farklı birimdeki oranlar toplanmaz; COPQ ciroya oran olarak ayrı hesaplanır', () => {
  const items: QualityItems = {
    proses: item('proses', { method: 'oran', ratePct: '3', unit: 'Kg' }),
    hurda: item('hurda', { method: 'oran', ratePct: '1', unit: 'Adet' }),
    rework: item('rework', { method: 'oran', ratePct: '2', unit: 'Adet' }),
  };
  const q = computeQuality(items, bases, opts);
  assert.deepEqual(q.physical.map(p => [p.unit, p.pct]).sort(), [['Adet', 3], ['Kg', 3]]);
  assert.equal(q.oeeQualityLossFrac, 0.03); // proses firesi (Kg) OEE kalitesine girmez
  assert.equal(q.copqPctOfTurnover, Math.round(q.total / 500_000_000 * 10000) / 100);
});

test('azaltma hedefleri kalem bazında kazanç aralığı üretir', () => {
  const q = computeQuality({ hurda: item('hurda', { method: 'tutar', annualCost: '1000000', targetLowPct: '20', targetHighPct: '40' }) }, bases, opts);
  assert.equal(q.targetLow, 200_000);
  assert.equal(q.targetHigh, 400_000);
});

test('tutar ayrıştırma: Türkçe biçim', () => {
  assert.equal(parseAmount('1.250.000'), 1_250_000);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('25.000'), 25_000);
  assert.equal(parseAmount(''), 0);
});
