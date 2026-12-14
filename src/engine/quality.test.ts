import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeQla, QlaInput } from './qla.ts';
import { computeQuality, emptyQualityItem, parseAmount, QualityItems, QualityItem, QualityKind } from './quality.ts';

const bases = { turnover: 500_000_000, malzeme: 250_000_000, iscilik: 90_000_000, enerji: 50_000_000 };
const opts = { scrapConversionShare: 0.5, reworkEffort: 0.5, productionUnit: 'Adet' };
const item = (kind: QualityKind, over: Partial<QualityItem>): QualityItem => ({ ...emptyQualityItem(kind), ...over });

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
/** Kalite dışı kalemlerin dolu olduğu senaryo */
const full: QlaInput = {
  ...base, overtimePct: 8, plannedEffPct: 85, actualEffPct: 70, oeePct: 60,
  setupPerWeek: 4, setupMinutes: 60, setupMachines: 20, setupOperators: 3,
  laborCostMonthly: 48_000, operators: 120, leadTimeDays: 20, planRealizationPct: 90,
};

// ─── Eski kayıtlar ───────────────────────────────────────────────────────────
test('eski kayıt (hurda % + rework %) taşınmadan aynı toplam kaybı verir', () => {
  const q = computeQla({ ...base, scrapPct: 3, reworkPct: 2 });
  assert.equal(q.lossByKey.hurda, 9_600_000);   // 3% × (250M + 0.5 × 140M)
  assert.equal(q.lossByKey.kalite, 1_400_000);  // 2% × 0.5 × 140M
  assert.equal(q.quality.legacy?.mode, 'dogrulanmadi');
  assert.ok(q.quality.lines.every(l => l.status === 'veri-yok'), 'yeni başlıklara otomatik taşınmamalı');
  assert.ok(q.warnings.some(w => w.includes('doğrulama bekliyor')));
});

test('eski veri: yeni hurda/fire girilince eski hurda hesaptan çıkar (çifte sayım yok)', () => {
  const q = computeQla({ ...base, scrapPct: 3, reworkPct: 2, quality: { hurda: item('hurda', { method: 'tutar', annualCost: '1.000.000' }) } });
  assert.equal(q.lossByKey.hurda, 1_000_000);
  assert.equal(q.lossByKey.kalite, 1_400_000, 'rework yeni girilmedi → eski rework hesapta kalır');
  assert.equal(q.quality.legacy?.scrapCounted, false);
  assert.equal(q.quality.legacy?.reworkCounted, true);
});

test('eski veri hesap dışı bırakılabilir; değer kaybolmaz', () => {
  const q = computeQla({ ...base, scrapPct: 3, reworkPct: 2, legacyQualityMode: 'haric' });
  assert.equal(q.quality.total, 0);
  assert.equal(q.quality.legacy?.scrapPct, 3);
  assert.equal(q.quality.legacy?.reworkPct, 2);
});

test('kalite dışı kalemler değişmez', () => {
  const before = computeQla(full);
  const after = computeQla({ ...full, quality: { proses: item('proses', { method: 'oran', ratePct: '3', unit: 'Kg' }) } });
  for (const k of ['mesai', 'iscilik', 'durus', 'ariza', 'stok'] as const) {
    assert.equal(after.lossByKey[k], before.lossByKey[k], k);
  }
});

// ─── Veri girişi kuralları ────────────────────────────────────────────────────
test('veri yok sıfırdan farklıdır', () => {
  const none = computeQuality({}, bases, opts);
  assert.ok(none.lines.every(l => l.status === 'veri-yok'));
  assert.equal(none.materialHasData, false);
  const zero = computeQuality({ hurda: item('hurda', { method: 'oran', ratePct: '0' }) }, bases, opts);
  const l = zero.lines.find(x => x.kind === 'hurda')!;
  assert.equal(l.status, 'hesaplandi');
  assert.equal(l.ratePct, 0);
  assert.equal(zero.materialHasData, true);
});

test('doğrudan tutar seçilince oran hesabı toplama eklenmez', () => {
  const q = computeQuality({ hurda: item('hurda', { method: 'tutar', ratePct: '3', annualCost: '1.000.000' }) }, bases, opts);
  assert.equal(q.materialLoss, 1_000_000);
  assert.equal(q.lines.find(l => l.kind === 'hurda')!.ratePct, null);
});

test('yüzdeler 0–100 aralığında; dışındaki değer hatalıdır ve toplama girmez', () => {
  const q = computeQuality({
    hurda: item('hurda', { method: 'oran', ratePct: '120' }),
    proses: item('proses', { method: 'oran', ratePct: '2', targetLowPct: '150' }),
    teknolojik: item('teknolojik', { method: 'oran', ratePct: '1', reduciblePct: '-5' }),
  }, bases, opts);
  assert.equal(q.lines.find(l => l.kind === 'hurda')!.status, 'hatali');
  assert.equal(q.lines.find(l => l.kind === 'proses')!.targetLowPct, null);
  assert.equal(q.lines.find(l => l.kind === 'teknolojik')!.reduciblePct, null);
  assert.equal(q.materialLoss, Math.round(0.02 * 250_000_000) + Math.round(0.01 * 250_000_000));
  assert.ok(q.warnings.some(w => w.includes('0–100')));
});

test('temkinli hedef güçlü hedeften büyük olamaz', () => {
  const q = computeQuality({ hurda: item('hurda', { method: 'tutar', annualCost: '1000000', targetLowPct: '50', targetHighPct: '30' }) }, bases, opts);
  const l = q.lines.find(x => x.kind === 'hurda')!;
  assert.equal(l.targetLowPct, 30);
  assert.ok(l.gainLow <= l.gainHigh);
  assert.ok(l.errors.some(e => e.includes('büyük olamaz')));
});

// ─── Maliyet ─────────────────────────────────────────────────────────────────
test('miktar × birim maliyet yöntemi', () => {
  const q = computeQuality({ proses: item('proses', { method: 'oran', ratePct: '2', unit: 'Kg', costBase: 'birim', prodQty: '500.000', unitCost: '40' }) }, bases, opts);
  assert.equal(q.materialLoss, 400_000); // 500.000 kg × %2 × 40
});

test('proses/teknolojik fire maliyet yapısında yalnızca malzeme giderinden', () => {
  const q = computeQuality({ teknolojik: item('teknolojik', { method: 'oran', ratePct: '4', unit: 'Kg' }) }, bases, opts);
  assert.equal(q.materialLoss, 10_000_000); // %4 × 250M
});

test('rework ek maliyeti sayar; oran yoksa yıllık tutar girilebilir', () => {
  const byRate = computeQuality({ rework: item('rework', { method: 'oran', ratePct: '2' }) }, bases, opts);
  assert.equal(byRate.reworkLoss, 1_400_000); // %2 × %50 × (90M + 50M) — ürünün tüm maliyeti değil
  const byAmount = computeQuality({ rework: item('rework', { method: 'tutar', annualCost: '750.000' }) }, bases, opts);
  assert.equal(byAmount.reworkLoss, 750_000);
});

test('kalite ret / hurda / rework örtüşmesi toplamı şişirmez', () => {
  const hurda = item('hurda', { method: 'tutar', annualCost: '2000000' });
  const rework = item('rework', { method: 'tutar', annualCost: '800000' });
  const inHurda = computeQuality({ hurda, rework, ret: item('ret', { method: 'tutar', annualCost: '500000', retClass: 'hurda' }) }, bases, opts);
  const inRework = computeQuality({ hurda, rework, ret: item('ret', { method: 'tutar', annualCost: '500000', retClass: 'rework' }) }, bases, opts);
  const separate = computeQuality({ hurda, rework, ret: item('ret', { method: 'tutar', annualCost: '500000', retClass: 'ayri' }) }, bases, opts);
  assert.equal(inHurda.total, 2_800_000);
  assert.equal(inRework.total, 2_800_000);
  assert.equal(separate.total, 3_300_000);
  const noHurda = computeQuality({ ret: item('ret', { method: 'oran', ratePct: '1', retClass: 'hurda' }) }, bases, opts);
  assert.equal(noHurda.total, 0);
  assert.ok(noHurda.warnings.some(w => w.includes('hurda verisi girilmemiş')));
});

// ─── İyileştirme ─────────────────────────────────────────────────────────────
test('teknolojik firenin azaltılamayan kısmı iyileştirme havuzuna girmez', () => {
  const tek = (red?: string) => ({ teknolojik: item('teknolojik', { method: 'tutar', annualCost: '10.000.000', reduciblePct: red ?? '', targetLowPct: '20', targetHighPct: '40' }) });
  const q30 = computeQla({ ...base, quality: tek('30') });
  assert.equal(q30.totalLoss, 10_000_000, 'brüt kayıp tamamını gösterir');
  assert.equal(q30.improvablePool, 3_000_000);
  assert.equal(q30.quality.nonImprovable, 7_000_000);
  assert.equal(q30.quality.potentialLow, 600_000);   // 10M × %30 × %20
  assert.equal(q30.quality.potentialHigh, 1_200_000);
  const pkg = q30.packages[0];
  assert.equal(pkg.gainMin, Math.round(3_000_000 * pkg.def.recovery[0]));
  const qNone = computeQla({ ...base, quality: tek() });
  assert.equal(qNone.improvablePool, 0, 'pay girilmezse havuza girmez');
  assert.equal(qNone.quality.potentialHigh, 0);
});

test('azaltma hedefi göreli: %10 fireyi %20 azaltmak → %8', () => {
  const q = computeQuality({ proses: item('proses', { method: 'oran', ratePct: '10', unit: 'Kg', targetLowPct: '20', targetHighPct: '40' }) }, bases, opts);
  const l = q.lines.find(x => x.kind === 'proses')!;
  assert.equal(l.targetRateLow, 8);
  assert.equal(l.targetRateHigh, 6);
});

test('farklı birimdeki oranlar toplanmaz; OEE kalitesine yalnız üretim birimindeki iyi parça kayıpları girer', () => {
  const q = computeQuality({
    proses: item('proses', { method: 'oran', ratePct: '3', unit: 'Kg' }),
    hurda: item('hurda', { method: 'oran', ratePct: '1', unit: 'Adet' }),
    rework: item('rework', { method: 'oran', ratePct: '2', unit: 'Adet' }),
  }, bases, opts);
  assert.equal(q.oeeQualityLossFrac, 0.03);
  assert.equal(q.pctOfTurnover, Math.round(q.total / 500_000_000 * 10000) / 100);
});

test('Bak Ambalaj örnek verisi (yalnız test; canlı kayıt değiştirilmez)', () => {
  const uretim = 27_412_061;
  const r = (kg: number) => String(Math.round(kg / uretim * 100 * 1000) / 1000);
  const items: QualityItems = {
    proses: item('proses', { method: 'oran', unit: 'Kg', ratePct: r(2_750_247.64) }),
    teknolojik: item('teknolojik', { method: 'oran', unit: 'Kg', ratePct: r(342_213.47) }),
    ret: item('ret', { method: 'oran', unit: 'Kg', ratePct: r(86_474), retClass: 'hurda' }),
    hurda: item('hurda', { method: 'oran', unit: 'Kg', ratePct: r(19_487) }),
    rework: item('rework', { method: 'tutar', annualCost: '43.920.000' }),
  };
  const q = computeQuality(items, bases, { ...opts, productionUnit: 'Metre' });
  const rate = (k: QualityKind) => q.lines.find(l => l.kind === k)!.ratePct;
  assert.equal(rate('proses'), 10.033);
  assert.equal(rate('teknolojik'), 1.248);
  assert.equal(rate('ret'), 0.315);
  assert.equal(rate('hurda'), 0.071);
  assert.equal(q.reworkLoss, 43_920_000);
  // Kg oranları Metre bazlı OEE kalitesine dönüştürülmez
  assert.equal(q.oeeQualityLossFrac, 0);
  // Dosyadaki sabit %10,69 ile miktarlardan çıkan toplam (%11,667) uyuşmaz — motor eşitlemez, başlıklar ayrı kalır
  const sumKg = [rate('proses'), rate('teknolojik'), rate('ret'), rate('hurda')].reduce((s, x) => s + (x as number), 0);
  assert.notEqual(Math.round(sumKg * 100) / 100, 10.69);
});

test('tutar ayrıştırma: Türkçe biçim', () => {
  assert.equal(parseAmount('1.250.000'), 1_250_000);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('25.000'), 25_000);
  assert.equal(parseAmount(''), 0);
});
