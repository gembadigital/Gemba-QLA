// ─── KALİTE KAYIPLARI (sade model) ──────────────────────────────────────────
// Kalitesizlik oranı (%) = Hurda % + Rework % + Toplam fire %
// Toplam fire % = Proses firesi % + Teknolojik fire % + Kalite reti %
// Oranlar sahada beyan edilen yüzdelerdir; metrajdan/miktardan otomatik oranlama yapılmaz.
// Maliyet:
//  • Hurda   : oran × (Malzeme + %50 × (İşçilik + Enerji))  — işlenmiş parça çöpe gider
//  • Fire    : oran × Malzeme                               — proses/teknolojik fire ve kalite reti malzeme kaybıdır
//  • Rework  : oran × %50 × (İşçilik + Enerji)              — yalnızca ek işçilik/enerji, ürünün tüm maliyeti değil
// Hurda + fire "Hurda & Fire" kalemine, rework "Yeniden İşleme" kalemine gider (paket/ROI yapısı aynı kalır).
// Boş alan = veri yok (hesaba girmez).

export type QualityKind = 'hurda' | 'rework' | 'proses' | 'teknolojik' | 'ret';

export interface QualityRates {
  scrapPct: number;
  reworkPct: number;
  processFirePct?: number;
  techFirePct?: number;
  retPct?: number;
}

export const QUALITY_LABELS: Record<QualityKind, string> = {
  hurda: 'Hurda',
  rework: 'Rework / Yeniden İşleme',
  proses: 'Proses Firesi',
  teknolojik: 'Teknolojik Fire',
  ret: 'Kalite Reti',
};

export interface QualityLine {
  kind: QualityKind;
  label: string;
  ratePct: number;
  hasData: boolean;
  amount: number;
  formula: string;
}

export interface QualityResult {
  lines: QualityLine[];
  /** Proses + teknolojik fire + kalite reti (%) */
  fireTotalPct: number;
  /** Kalitesizlik oranı = hurda + rework + toplam fire (%) */
  copqPct: number;
  /** Hurda & Fire kalemi (hurda + proses firesi + teknolojik fire) */
  materialLoss: number;
  materialHasData: boolean;
  /** Yeniden İşleme kalemi */
  reworkLoss: number;
  reworkHasData: boolean;
  total: number;
  /** OEE kalite bileşeni (0–1): iyi parça kaybı = hurda + rework (fire malzeme girdisi kaybıdır, dahil edilmez) */
  oeeQualityLossFrac: number;
}

const pos = (n: number | undefined) => (Number.isFinite(n) && (n as number) > 0 ? (n as number) : 0);
const r2 = (n: number) => Math.round(n * 1000) / 1000;
const pctTxt = (n: number) => `%${String(r2(n)).replace('.', ',')}`;

export function computeQuality(
  rates: QualityRates,
  bases: { malzeme: number; iscilik: number; enerji: number },
  opts: { scrapConversionShare: number; reworkEffort: number },
): QualityResult {
  const { malzeme, iscilik, enerji } = bases;
  const conv = iscilik + enerji;
  const scrap = pos(rates.scrapPct), rework = pos(rates.reworkPct);
  const proses = pos(rates.processFirePct), tekno = pos(rates.techFirePct), ret = pos(rates.retPct);

  const line = (kind: QualityKind, rate: number, amount: number, formula: string, base: number): QualityLine => {
    const hasData = rate > 0 && base > 0;
    return { kind, label: QUALITY_LABELS[kind], ratePct: rate, hasData, amount: hasData ? Math.round(amount) : 0, formula };
  };
  const lines: QualityLine[] = [
    line('hurda', scrap, scrap / 100 * (malzeme + opts.scrapConversionShare * conv),
      `Hurda ${pctTxt(scrap)} × (Malzeme + %${opts.scrapConversionShare * 100} × (İşçilik + Enerji))`, malzeme + conv),
    line('proses', proses, proses / 100 * malzeme, `Proses firesi ${pctTxt(proses)} × Malzeme`, malzeme),
    line('teknolojik', tekno, tekno / 100 * malzeme, `Teknolojik fire ${pctTxt(tekno)} × Malzeme`, malzeme),
    line('ret', ret, ret / 100 * malzeme, `Kalite reti ${pctTxt(ret)} × Malzeme`, malzeme),
    line('rework', rework, rework / 100 * opts.reworkEffort * conv,
      `Rework ${pctTxt(rework)} × %${opts.reworkEffort * 100} × (İşçilik + Enerji)`, conv),
  ];
  const mat = lines.filter(l => l.kind !== 'rework');
  const rw = lines.filter(l => l.kind === 'rework');
  const sum = (a: QualityLine[]) => a.reduce((s, l) => s + l.amount, 0);
  const materialLoss = sum(mat), reworkLoss = sum(rw);
  return {
    lines,
    fireTotalPct: r2(proses + tekno + ret),
    copqPct: r2(scrap + rework + proses + tekno + ret),
    materialLoss, materialHasData: mat.some(l => l.hasData),
    reworkLoss, reworkHasData: rw.some(l => l.hasData),
    total: materialLoss + reworkLoss,
    oeeQualityLossFrac: Math.min(0.95, (scrap + rework) / 100),
  };
}
