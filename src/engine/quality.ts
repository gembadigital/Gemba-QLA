// ─── KALİTE KAYIPLARI ───────────────────────────────────────────────────────
// Proses firesi, teknolojik fire, kalite ret, hurda ve rework ayrı izlenir.
// Kurallar:
//  • Her başlıkta yalnızca seçilen yöntem kullanılır (oran VEYA yıllık tutar — ikisi toplanmaz).
//  • Oranın paydası "tanımlanan üretim miktarı"dır ve birimi (adet/kg/metre…) açıkça tutulur;
//    farklı birimdeki oranlar birbirine dönüştürülmez ve toplanmaz.
//  • Hurda/rework içinde zaten sayılan kalite ret toplam kayba tekrar eklenmez.
//  • Rework'te ürünün tüm maliyeti değil, ek işçilik + enerji (+ ek malzeme) kayıp sayılır.
//  • Eksik veri sıfır değil "Veri yok"tur.
// Maliyet yapısı tabanları (malzeme, işçilik, enerji) CİROYA oran × ciro olarak gelir; SMM oranı ciroyla çarpılmaz.

export type QualityKind = 'proses' | 'teknolojik' | 'hurda' | 'ret' | 'rework';
export const QUALITY_KINDS: QualityKind[] = ['proses', 'teknolojik', 'hurda', 'ret', 'rework'];

export type QualityMethod = '' | 'oran' | 'tutar';
/** Oran yönteminde maliyet tabanı: maliyet yapısından (ciro × oran) ya da miktar × birim maliyet */
export type QualityCostBase = 'yapi' | 'birim';
/** Kalite ret nereye sayılıyor */
export type RetClass = 'hurda' | 'rework' | 'ayri';

export const QUALITY_UNITS = ['Adet', 'Kg', 'Ton', 'Metre', 'm²', 'Litre'];

/** Form/kayıt biçimi (string — kullanıcının yazdığı gibi saklanır) */
export interface QualityItem {
  method: QualityMethod;
  /** Oran (%) = kayıp miktarı / tanımlanan üretim miktarı */
  ratePct: string;
  /** Oranın paydasının (ve miktarın) birimi */
  unit: string;
  costBase: QualityCostBase;
  /** Tanımlanan yıllık üretim miktarı (birim cinsinden) — miktar × birim maliyet yönteminde */
  prodQty: string;
  /** Birim maliyet (para / birim). Rework'te birim başı EK maliyet (işçilik + enerji + ek malzeme) */
  unitCost: string;
  /** Yıllık tutar (para) — tutar yönteminde */
  annualCost: string;
  /** Temkinli azaltma hedefi (%) */
  targetLowPct: string;
  /** Güçlü azaltma hedefi (%) */
  targetHighPct: string;
  source: string;
  year: string;
  /** Yalnızca kalite ret için */
  retClass?: RetClass;
}
export type QualityItems = Partial<Record<QualityKind, QualityItem>>;

export const QUALITY_META: Record<QualityKind, { label: string; short: string; definition: string; lossKey: 'hurda' | 'kalite'; yapiFormula: string; unitCostLabel: string }> = {
  proses: {
    label: 'Proses Firesi', short: 'Proses firesi',
    definition: 'Proses fire miktarı / tanımlanan üretim miktarı',
    lossKey: 'hurda', yapiFormula: 'Oran × Malzeme gideri',
    unitCostLabel: 'Birim malzeme maliyeti',
  },
  teknolojik: {
    label: 'Teknolojik Fire', short: 'Teknolojik fire',
    definition: 'Teknolojik fire miktarı / tanımlanan üretim miktarı (kesim payı, çapak, ilk ayar gibi yöntemden gelen kayıp)',
    lossKey: 'hurda', yapiFormula: 'Oran × Malzeme gideri',
    unitCostLabel: 'Birim malzeme maliyeti',
  },
  hurda: {
    label: 'Hurda', short: 'Hurda',
    definition: 'Hurdaya ayrılan miktar / tanımlanan üretim miktarı',
    lossKey: 'hurda', yapiFormula: 'Oran × (Malzeme + %50 × (İşçilik + Enerji))',
    unitCostLabel: 'Birim üretim maliyeti (hurdaya kadar)',
  },
  ret: {
    label: 'Kalite Ret', short: 'Kalite ret',
    definition: 'Kalite kontrolünde reddedilen miktar / tanımlanan üretim miktarı',
    lossKey: 'hurda', yapiFormula: 'Oran × (Malzeme + %50 × (İşçilik + Enerji))',
    unitCostLabel: 'Reddedilen birimin maliyeti',
  },
  rework: {
    label: 'Rework / Yeniden İşleme', short: 'Rework',
    definition: 'Yeniden işlenen miktar / tanımlanan üretim miktarı',
    lossKey: 'kalite', yapiFormula: 'Oran × %50 × (İşçilik + Enerji)',
    unitCostLabel: 'Birim başı ek rework maliyeti (işçilik + enerji + ek malzeme)',
  },
};

export const emptyQualityItem = (kind: QualityKind, unit = 'Adet'): QualityItem => ({
  method: '', ratePct: '', unit, costBase: 'yapi', prodQty: '', unitCost: '', annualCost: '',
  targetLowPct: '', targetHighPct: '', source: '', year: '',
  ...(kind === 'ret' ? { retClass: 'hurda' as RetClass } : {}),
});

/** Eski kayıtlar (yalnızca hurda % ve rework %) → yeni yapı. Formüller birebir aynı kalır. */
export function legacyQualityItems(scrapRate?: string, reworkRate?: string, unit = 'Adet'): QualityItems {
  const items: QualityItems = {};
  if (scrapRate && Number(String(scrapRate).replace(',', '.')) > 0) {
    items.hurda = { ...emptyQualityItem('hurda', unit), method: 'oran', ratePct: String(scrapRate) };
  }
  if (reworkRate && Number(String(reworkRate).replace(',', '.')) > 0) {
    items.rework = { ...emptyQualityItem('rework', unit), method: 'oran', ratePct: String(reworkRate) };
  }
  return items;
}

/** Oran: "2,5" / "2.5" */
export const parseRate = (v: unknown): number => {
  const n = Number(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** Tutar/miktar: "1.250.000" / "1250000" / "12,5" */
export const parseAmount = (v: unknown): number => {
  const s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return 0;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : (s.split('.').length > 2 || /^\d{1,3}\.\d{3}$/.test(s)) ? s.replace(/\./g, '') : s);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export type QualityStatus = 'veri-yok' | 'eksik' | 'hesaplandi' | 'dahil';

export interface QualityLine {
  kind: QualityKind;
  label: string;
  lossKey: 'hurda' | 'kalite';
  status: QualityStatus;
  method: QualityMethod;
  amount: number;
  formula: string;
  ratePct: number;
  unit: string;
  retClass?: RetClass;
  targetLowPct: number;
  targetHighPct: number;
  gainLow: number;
  gainHigh: number;
  source: string;
  year: string;
  note?: string;
}

export interface QualityResult {
  lines: QualityLine[];
  /** Hurda & Fire kalemine giden (proses + teknolojik + hurda + ayrı ret) */
  materialLoss: number;
  materialHasData: boolean;
  /** Rework kalemine giden */
  reworkLoss: number;
  reworkHasData: boolean;
  total: number;
  /** Kalitesizlik maliyeti / ciro (%) — fiziksel oranlarla karıştırılmaz */
  copqPctOfTurnover: number;
  /** Fiziksel kayıp oranları — yalnızca aynı birimdekiler toplanır */
  physical: { unit: string; pct: number; kinds: QualityKind[] }[];
  /** OEE kalite bileşeni için: üretim birimindeki hurda + rework + ayrı ret oranı (0–1) */
  oeeQualityLossFrac: number;
  targetLow: number;
  targetHigh: number;
  hasTargets: boolean;
  warnings: string[];
}

const fmt = (n: number) => Math.round(n).toLocaleString('tr-TR');
const pctTxt = (n: number) => `%${String(Math.round(n * 100) / 100).replace('.', ',')}`;

export function computeQuality(
  items: QualityItems,
  bases: { turnover: number; malzeme: number; iscilik: number; enerji: number },
  opts: { scrapConversionShare: number; reworkEffort: number; productionUnit?: string },
): QualityResult {
  const { malzeme, iscilik, enerji, turnover } = bases;
  const lines: QualityLine[] = [];
  const warnings: string[] = [];

  for (const kind of QUALITY_KINDS) {
    const meta = QUALITY_META[kind];
    const it = items[kind];
    const base = {
      kind, label: meta.label, lossKey: meta.lossKey, method: (it?.method ?? '') as QualityMethod,
      ratePct: parseRate(it?.ratePct), unit: it?.unit || 'Adet', retClass: kind === 'ret' ? (it?.retClass ?? 'hurda') : undefined,
      targetLowPct: Math.min(100, parseRate(it?.targetLowPct)), targetHighPct: Math.min(100, parseRate(it?.targetHighPct)),
      source: it?.source ?? '', year: it?.year ?? '',
    };
    const push = (status: QualityStatus, amount: number, formula: string, note?: string) => {
      const a = Math.round(Math.max(0, amount));
      lines.push({ ...base, status, amount: a, formula, note,
        gainLow: Math.round(a * base.targetLowPct / 100), gainHigh: Math.round(a * base.targetHighPct / 100) });
    };

    if (!it || !it.method) { push('veri-yok', 0, 'Veri yok'); continue; }

    // Hurda/rework içinde sayılan ret: fiziksel miktar ve maliyet orada; tekrar eklenmez
    if (kind === 'ret' && base.retClass !== 'ayri') {
      const where = base.retClass === 'hurda' ? 'Hurda' : 'Rework';
      push('dahil', 0, `${where} içinde sayıldı — toplam kayba tekrar eklenmedi`);
      const target = items[base.retClass === 'hurda' ? 'hurda' : 'rework'];
      if (!target?.method) warnings.push(`Kalite ret "${where}" içinde sayılıyor ama ${where.toLowerCase()} verisi girilmemiş — ret maliyeti hiçbir kalemde görünmüyor.`);
      continue;
    }

    if (it.method === 'tutar') {
      const amt = parseAmount(it.annualCost);
      if (amt <= 0) { push('eksik', 0, 'Yıllık tutar girilmedi', 'Yıllık tutar'); continue; }
      push('hesaplandi', amt, `Yıllık tutar ${fmt(amt)} (doğrudan giriş)`);
      continue;
    }

    // Oran yöntemi
    const rate = base.ratePct / 100;
    if (rate <= 0) { push('eksik', 0, 'Oran girilmedi', 'Oran'); continue; }
    if (rate >= 1) warnings.push(`${meta.label} oranı %${base.ratePct} — üretim miktarının tamamını aşıyor, girişi kontrol edin.`);

    if (it.costBase === 'birim') {
      const qty = parseAmount(it.prodQty);
      const uc = parseAmount(it.unitCost);
      if (qty <= 0 || uc <= 0) { push('eksik', 0, 'Üretim miktarı veya birim maliyet eksik', qty <= 0 ? 'Tanımlanan üretim miktarı' : meta.unitCostLabel); continue; }
      push('hesaplandi', qty * rate * uc,
        `${fmt(qty)} ${base.unit} × ${pctTxt(base.ratePct)} × ${meta.unitCostLabel.toLowerCase()} ${fmt(uc)} / ${base.unit}`);
      continue;
    }

    // Maliyet yapısından (ciro × oran tabanları)
    if (kind === 'proses' || kind === 'teknolojik') {
      if (malzeme <= 0) { push('eksik', 0, 'Malzeme gideri yok', 'Malzeme maliyet oranı'); continue; }
      push('hesaplandi', rate * malzeme, `${meta.short} ${pctTxt(base.ratePct)} × Malzeme gideri`,
        'Malzeme tüketimiyle aynı tabanda ölçülmüş oran varsayıldı');
    } else if (kind === 'rework') {
      if (iscilik + enerji <= 0) { push('eksik', 0, 'İşçilik/enerji gideri yok', 'İşçilik/enerji maliyet oranı'); continue; }
      push('hesaplandi', rate * opts.reworkEffort * (iscilik + enerji),
        `Rework ${pctTxt(base.ratePct)} × %${opts.reworkEffort * 100} × (İşçilik + Enerji)`);
    } else {
      if (malzeme + iscilik + enerji <= 0) { push('eksik', 0, 'Maliyet yapısı yok', 'Maliyet oranları'); continue; }
      push('hesaplandi', rate * (malzeme + opts.scrapConversionShare * (iscilik + enerji)),
        `${meta.short} ${pctTxt(base.ratePct)} × (Malzeme + %${opts.scrapConversionShare * 100} × (İşçilik + Enerji))`);
    }
  }

  // Fiziksel oranlar: yalnızca oran yöntemindeki ve sayılan kalemler, birime göre ayrı
  const physMap = new Map<string, { pct: number; kinds: QualityKind[] }>();
  for (const l of lines) {
    if (l.method !== 'oran' || l.ratePct <= 0 || l.status === 'dahil') continue;
    const g = physMap.get(l.unit) ?? { pct: 0, kinds: [] };
    g.pct += l.ratePct; g.kinds.push(l.kind);
    physMap.set(l.unit, g);
  }
  const physical = [...physMap.entries()].map(([unit, g]) => ({ unit, pct: Math.round(g.pct * 100) / 100, kinds: g.kinds }));

  // OEE kalite bileşeni: iyi parça kaybı (hurda, rework, ayrı ret) — üretim birimindekiler
  const pu = opts.productionUnit || 'Adet';
  const oeeQualityLossFrac = Math.min(0.95, lines
    .filter(l => (l.kind === 'hurda' || l.kind === 'rework' || (l.kind === 'ret' && l.status !== 'dahil')) && l.method === 'oran' && l.unit === pu)
    .reduce((s, l) => s + l.ratePct / 100, 0));

  const sum = (arr: QualityLine[]) => arr.reduce((s, l) => s + l.amount, 0);
  const counted = lines.filter(l => l.status === 'hesaplandi');
  const material = counted.filter(l => l.lossKey === 'hurda');
  const rework = counted.filter(l => l.lossKey === 'kalite');
  const total = sum(counted);
  const hasTargets = counted.some(l => l.targetLowPct > 0 || l.targetHighPct > 0);
  for (const l of counted) {
    if (l.targetLowPct > 0 && l.targetHighPct > 0 && l.targetLowPct > l.targetHighPct) {
      warnings.push(`${l.label}: temkinli hedef (%${l.targetLowPct}) güçlü hedeften (%${l.targetHighPct}) büyük — hedefleri kontrol edin.`);
    }
  }
  if (physical.length > 1) {
    warnings.push(`Bilgi: kalite oranları farklı birimlerde (${physical.map(p => p.unit).join(', ')}) — birbirine dönüştürülmeden ayrı gösterildi.`);
  }

  return {
    lines,
    materialLoss: sum(material), materialHasData: material.length > 0,
    reworkLoss: sum(rework), reworkHasData: rework.length > 0,
    total,
    copqPctOfTurnover: turnover > 0 ? Math.round(total / turnover * 10000) / 100 : 0,
    physical,
    oeeQualityLossFrac,
    targetLow: sum(counted.map(l => ({ ...l, amount: l.gainLow }))),
    targetHigh: sum(counted.map(l => ({ ...l, amount: l.gainHigh }))),
    hasTargets,
    warnings,
  };
}
