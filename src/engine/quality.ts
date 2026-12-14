// ─── KALİTE KAYIPLARI (BRÜT) ────────────────────────────────────────────────
// Proses firesi, teknolojik fire, kalite ret, hurda ve rework ayrı izlenir.
// Kurallar:
//  • Her başlıkta yalnızca seçilen yöntem kullanılır (oran VEYA yıllık tutar — ikisi toplanmaz).
//  • Oranın paydası "tanımlanan üretim miktarı"dır ve birimi (adet/kg/metre…) açıkça tutulur;
//    farklı birimdeki oranlar birbirine dönüştürülmez ve toplanmaz (fiziksel oranlar başlık başına ayrı).
//  • Hurda/rework içinde zaten sayılan kalite ret toplam kayba tekrar eklenmez.
//  • Rework'te ürünün tüm maliyeti değil, ek işçilik + enerji (+ ek malzeme) kayıp sayılır.
//  • Hurda satış geliri düşülmez: gösterge BRÜT kalite kaybıdır.
//  • Teknolojik firede yalnızca azaltılabilir pay iyileştirme havuzuna girer.
//  • Azaltma hedefleri göreli azalmadır (%10 fireyi %20 azaltmak → %8). Sonuç "brüt yıllık iyileştirme
//    potansiyeli"dir; garanti nakit tasarrufu ya da net kâr artışı değildir.
//  • Eksik veri sıfır değil "Veri yok"tur.
//  • Eski kayıtların hurda %/rework % alanları yeni başlıklara otomatik TAŞINMAZ: "doğrulama gerekiyor"
//    olarak gösterilir; danışman taşıyana ya da hariç tutana kadar eski formülle hesapta kalır
//    (yeni başlık girildiğinde örtüşen eski değer hesaptan çıkar — çifte sayım yok).
// Maliyet yapısı tabanları (malzeme, işçilik, enerji) CİROYA oran × ciro olarak gelir; SMM oranı ciroyla çarpılmaz.

export type QualityKind = 'proses' | 'teknolojik' | 'hurda' | 'ret' | 'rework';
export const QUALITY_KINDS: QualityKind[] = ['proses', 'teknolojik', 'hurda', 'ret', 'rework'];

export type QualityMethod = '' | 'oran' | 'tutar';
/** Oran yönteminde maliyet tabanı: maliyet yapısından (ciro × oran) ya da miktar × birim maliyet */
export type QualityCostBase = 'yapi' | 'birim';
/** Kalite ret nereye sayılıyor */
export type RetClass = 'hurda' | 'rework' | 'ayri';
/** Eski (hurda % + rework %) verinin durumu */
export type LegacyMode = 'dogrulanmadi' | 'tasindi' | 'haric';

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
  /** Temkinli azaltma hedefi (%, göreli) */
  targetLowPct: string;
  /** Güçlü azaltma hedefi (%, göreli) */
  targetHighPct: string;
  /** Yalnızca teknolojik fire: azaltılabilir pay (%) */
  reduciblePct?: string;
  source: string;
  year: string;
  /** Yalnızca kalite ret için */
  retClass?: RetClass;
}
export type QualityItems = Partial<Record<QualityKind, QualityItem>>;

/** Eski kayıt alanları — değiştirilmeden saklanır */
export interface LegacyQualityInput {
  scrapPct: number;
  reworkPct: number;
  /** Eski "kalitesizlik oranı" (hurda + rework toplamı olarak saklanmıştı) — yalnızca gösterim */
  copqPct?: number;
  mode?: LegacyMode;
}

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
  ...(kind === 'teknolojik' ? { reduciblePct: '' } : {}),
});

/** Sayı: "2,5" / "2.5" / "1.250.000" — negatif/boş → NaN (veri yok) */
const parseNum = (v: unknown, thousands: boolean): number => {
  const s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.')
    : thousands && (s.split('.').length > 2 || /^\d{1,3}\.\d{3}$/.test(s)) ? s.replace(/\./g, '') : s;
  const n = Number(norm);
  return Number.isFinite(n) ? n : NaN;
};
export const parseRate = (v: unknown): number => { const n = parseNum(v, false); return n > 0 ? n : 0; };
export const parseAmount = (v: unknown): number => { const n = parseNum(v, true); return n > 0 ? n : 0; };
/** Girildi mi? (boş = veri yok; 0 geçerli bir değerdir) */
const entered = (v: unknown) => String(v ?? '').trim() !== '';

export type QualityStatus = 'veri-yok' | 'eksik' | 'hatali' | 'hesaplandi' | 'dahil';

export interface QualityLine {
  kind: QualityKind;
  label: string;
  lossKey: 'hurda' | 'kalite';
  status: QualityStatus;
  method: QualityMethod;
  /** Brüt yıllık kayıp */
  amount: number;
  /** İyileştirme havuzuna giren kısım (teknolojik firede azaltılabilir pay) */
  improvable: number;
  formula: string;
  /** Oran girildiyse (%), değilse null */
  ratePct: number | null;
  unit: string;
  retClass?: RetClass;
  reduciblePct: number | null;
  targetLowPct: number | null;
  targetHighPct: number | null;
  /** Brüt yıllık iyileştirme potansiyeli */
  gainLow: number;
  gainHigh: number;
  /** Hedef sonrası oran (göreli azalma uygulanmış) */
  targetRateLow?: number;
  targetRateHigh?: number;
  source: string;
  year: string;
  note?: string;
  errors: string[];
}

export interface LegacyQualityResult {
  scrapPct: number;
  reworkPct: number;
  copqPct: number;
  mode: LegacyMode;
  scrapAmount: number;
  reworkAmount: number;
  /** Bu değerler şu an brüt kayba sayılıyor mu */
  scrapCounted: boolean;
  reworkCounted: boolean;
  note: string;
}

export interface QualityResult {
  lines: QualityLine[];
  legacy?: LegacyQualityResult;
  /** Hurda & Fire kalemine giden (proses + teknolojik + hurda + ayrı ret [+ doğrulanmamış eski hurda]) */
  materialLoss: number;
  materialHasData: boolean;
  /** Rework kalemine giden (+ doğrulanmamış eski rework) */
  reworkLoss: number;
  reworkHasData: boolean;
  /** Toplam yıllık brüt kalite kaybı (mükerrerler ayıklanmış) */
  total: number;
  /** İyileştirme havuzuna girmeyen kısım (teknolojik firenin azaltılamayan payı) */
  nonImprovable: number;
  /** Brüt kalite kaybı / ciro (%) — fiziksel oranlarla karıştırılmaz */
  pctOfTurnover: number;
  /** OEE kalite bileşeni için: üretim birimindeki hurda + rework + ayrı ret oranı (0–1) */
  oeeQualityLossFrac: number;
  /** Temkinli / güçlü brüt yıllık iyileştirme potansiyeli */
  potentialLow: number;
  potentialHigh: number;
  hasTargets: boolean;
  warnings: string[];
}

const fmt = (n: number) => Math.round(n).toLocaleString('tr-TR');
const pctTxt = (n: number) => `%${String(Math.round(n * 1000) / 1000).replace('.', ',')}`;

export function computeQuality(
  items: QualityItems,
  bases: { turnover: number; malzeme: number; iscilik: number; enerji: number },
  opts: { scrapConversionShare: number; reworkEffort: number; productionUnit?: string; legacy?: LegacyQualityInput },
): QualityResult {
  const { malzeme, iscilik, enerji, turnover } = bases;
  const lines: QualityLine[] = [];
  const warnings: string[] = [];
  const scrapCost = (rate: number) => rate * (malzeme + opts.scrapConversionShare * (iscilik + enerji));
  const reworkCost = (rate: number) => rate * opts.reworkEffort * (iscilik + enerji);

  for (const kind of QUALITY_KINDS) {
    const meta = QUALITY_META[kind];
    const it = items[kind];
    const errors: string[] = [];
    const pctField = (v: unknown, name: string): number | null => {
      if (!entered(v)) return null;
      const n = parseNum(v, false);
      if (!Number.isFinite(n) || n < 0 || n > 100) { errors.push(`${name} 0–100 aralığında olmalı`); return null; }
      return n;
    };
    let low = pctField(it?.targetLowPct, 'Temkinli hedef');
    const high = pctField(it?.targetHighPct, 'Güçlü hedef');
    if (low !== null && high !== null && low > high) {
      errors.push(`Temkinli hedef (%${low}) güçlü hedeften (%${high}) büyük olamaz — temkinli hedef %${high} alındı`);
      low = high;
    }
    const reducible = kind === 'teknolojik' ? pctField(it?.reduciblePct, 'Azaltılabilir pay') : null;
    const rate = it?.method === 'oran' ? pctField(it?.ratePct, 'Oran') : null;
    const base = {
      kind, label: meta.label, lossKey: meta.lossKey, method: (it?.method ?? '') as QualityMethod,
      ratePct: rate, unit: it?.unit || 'Adet', retClass: kind === 'ret' ? (it?.retClass ?? 'hurda') : undefined,
      reduciblePct: reducible, targetLowPct: low, targetHighPct: high,
      source: it?.source ?? '', year: it?.year ?? '', errors,
    };
    const push = (status: QualityStatus, amount: number, formula: string, note?: string) => {
      const a = status === 'hesaplandi' ? Math.round(Math.max(0, amount)) : 0;
      // Teknolojik fire: azaltılabilir pay girilmediyse iyileştirme havuzuna hiçbir kısmı girmez (temkinli)
      const share = kind === 'teknolojik' ? (reducible ?? 0) / 100 : 1;
      const improvable = Math.round(a * share);
      const line: QualityLine = {
        ...base, status, amount: a, improvable, formula, note,
        gainLow: Math.round(improvable * (low ?? 0) / 100),
        gainHigh: Math.round(improvable * (high ?? 0) / 100),
      };
      if (rate !== null && rate > 0) {
        // Göreli azalma: yalnızca azaltılabilir pay üzerinden
        const r = rate * share;
        if (low !== null) line.targetRateLow = Math.round((rate - r * low / 100) * 1000) / 1000;
        if (high !== null) line.targetRateHigh = Math.round((rate - r * high / 100) * 1000) / 1000;
      }
      lines.push(line);
    };

    if (!it || !it.method) { push('veri-yok', 0, 'Veri yok'); continue; }
    if (it.method === 'oran' && rate === null) {
      push(errors.length ? 'hatali' : 'eksik', 0, errors.length ? errors[0] : 'Oran girilmedi', 'Oran');
      continue;
    }

    // Hurda/rework içinde sayılan ret: fiziksel miktar ve maliyet orada; tekrar eklenmez
    if (kind === 'ret' && base.retClass !== 'ayri') {
      const where = base.retClass === 'hurda' ? 'Hurda' : 'Rework';
      push('dahil', 0, `${where} içinde sayıldı — toplam kayba tekrar eklenmedi`);
      const target = items[base.retClass === 'hurda' ? 'hurda' : 'rework'];
      if (!target?.method) warnings.push(`Kalite ret "${where}" içinde sayılıyor ama ${where.toLowerCase()} verisi girilmemiş — ret maliyeti hiçbir kalemde görünmüyor.`);
      continue;
    }

    if (it.method === 'tutar') {
      if (!entered(it.annualCost)) { push('eksik', 0, 'Yıllık tutar girilmedi', 'Yıllık tutar'); continue; }
      const amt = parseAmount(it.annualCost);
      push('hesaplandi', amt, `Yıllık tutar ${fmt(amt)} (doğrudan giriş)`);
      continue;
    }

    // Oran yöntemi
    const fr = (rate as number) / 100;
    if (it.costBase === 'birim') {
      const qty = parseAmount(it.prodQty);
      const uc = parseAmount(it.unitCost);
      if (qty <= 0 || uc <= 0) { push('eksik', 0, 'Üretim miktarı veya birim maliyet eksik', qty <= 0 ? 'Tanımlanan üretim miktarı' : meta.unitCostLabel); continue; }
      push('hesaplandi', qty * fr * uc,
        `${fmt(qty)} ${base.unit} × ${pctTxt(rate as number)} × ${meta.unitCostLabel.toLowerCase()} ${fmt(uc)} / ${base.unit}`);
      continue;
    }

    // Maliyet yapısından (ciro × ciroya oranlı tabanlar)
    if (kind === 'proses' || kind === 'teknolojik') {
      if (malzeme <= 0) { push('eksik', 0, 'Malzeme gideri yok', 'Malzeme maliyet oranı'); continue; }
      push('hesaplandi', fr * malzeme, `${meta.short} ${pctTxt(rate as number)} × Malzeme gideri`,
        'Oranın malzeme tüketimiyle aynı tabanda ölçüldüğü varsayıldı');
    } else if (kind === 'rework') {
      if (iscilik + enerji <= 0) { push('eksik', 0, 'İşçilik/enerji gideri yok', 'İşçilik/enerji maliyet oranı'); continue; }
      push('hesaplandi', reworkCost(fr), `Rework ${pctTxt(rate as number)} × %${opts.reworkEffort * 100} × (İşçilik + Enerji)`);
    } else {
      if (malzeme + iscilik + enerji <= 0) { push('eksik', 0, 'Maliyet yapısı yok', 'Maliyet oranları'); continue; }
      push('hesaplandi', scrapCost(fr), `${meta.short} ${pctTxt(rate as number)} × (Malzeme + %${opts.scrapConversionShare * 100} × (İşçilik + Enerji))`);
    }
  }

  for (const l of lines) for (const e of l.errors) warnings.push(`${l.label}: ${e}.`);
  for (const l of lines) {
    if (l.kind === 'teknolojik' && l.status === 'hesaplandi' && l.reduciblePct === null) {
      warnings.push('Teknolojik fire: azaltılabilir pay girilmedi — teknolojik fire iyileştirme havuzuna alınmadı.');
    }
  }

  const counted = lines.filter(l => l.status === 'hesaplandi');
  const sum = (arr: number[]) => arr.reduce((s, n) => s + n, 0);
  let material = sum(counted.filter(l => l.lossKey === 'hurda').map(l => l.amount));
  let rework = sum(counted.filter(l => l.lossKey === 'kalite').map(l => l.amount));
  let materialHas = counted.some(l => l.lossKey === 'hurda');
  let reworkHas = counted.some(l => l.lossKey === 'kalite');

  // Eski veri: yeni başlıklara taşınmaz. Doğrulanmadıysa, örtüşen yeni başlık yoksa eski formülle hesapta kalır.
  let legacy: LegacyQualityResult | undefined;
  const lg = opts.legacy;
  if (lg && (lg.scrapPct > 0 || lg.reworkPct > 0 || (lg.copqPct ?? 0) > 0)) {
    const mode = lg.mode ?? 'dogrulanmadi';
    const active = mode === 'dogrulanmadi';
    const scrapAmount = Math.round(scrapCost(lg.scrapPct / 100));
    const reworkAmount = Math.round(reworkCost(lg.reworkPct / 100));
    const scrapCounted = active && lg.scrapPct > 0 && !materialHas;
    const reworkCounted = active && lg.reworkPct > 0 && !reworkHas;
    if (scrapCounted) { material += scrapAmount; materialHas = true; }
    if (reworkCounted) { rework += reworkAmount; reworkHas = true; }
    const note = mode === 'tasindi' ? 'Danışman tarafından yeni başlıklara aktarıldı; eski değerler kayıtta saklanıyor, hesaba katılmıyor.'
      : mode === 'haric' ? 'Danışman tarafından hesap dışı bırakıldı; eski değerler kayıtta saklanıyor.'
      : (lg.scrapPct > 0 && !scrapCounted) || (lg.reworkPct > 0 && !reworkCounted)
        ? 'Doğrulama gerekiyor. Yeni başlık girilen kısım için eski değer hesaptan çıkarıldı (çifte sayım yok).'
        : 'Doğrulama gerekiyor. Eski alanın anlamı belirsiz; yeni başlıklar girilene kadar eski formülle hesapta tutuluyor.';
    legacy = { scrapPct: lg.scrapPct, reworkPct: lg.reworkPct, copqPct: lg.copqPct ?? 0, mode, scrapAmount, reworkAmount, scrapCounted, reworkCounted, note };
    if (active) warnings.push('Eski kalite verisi (hurda %/rework %) doğrulama bekliyor — anlamı teyit edilip ilgili başlığa aktarılmalı.');
  }

  // OEE kalite bileşeni: iyi parça kaybı (hurda, rework, ayrı ret) — üretim birimindekiler
  const pu = opts.productionUnit || 'Adet';
  let oeeFrac = sum(lines
    .filter(l => (l.kind === 'hurda' || l.kind === 'rework' || (l.kind === 'ret' && l.status !== 'dahil')) && l.status === 'hesaplandi' && l.ratePct !== null && l.unit === pu)
    .map(l => (l.ratePct as number) / 100));
  if (legacy?.scrapCounted) oeeFrac += legacy.scrapPct / 100;
  if (legacy?.reworkCounted) oeeFrac += legacy.reworkPct / 100;

  const total = material + rework;
  const nonImprovable = sum(counted.map(l => l.amount - l.improvable));
  return {
    lines, legacy,
    materialLoss: material, materialHasData: materialHas,
    reworkLoss: rework, reworkHasData: reworkHas,
    total, nonImprovable,
    pctOfTurnover: turnover > 0 ? Math.round(total / turnover * 10000) / 100 : 0,
    oeeQualityLossFrac: Math.min(0.95, oeeFrac),
    potentialLow: sum(counted.map(l => l.gainLow)),
    potentialHigh: sum(counted.map(l => l.gainHigh)),
    hasTargets: counted.some(l => l.targetLowPct !== null || l.targetHighPct !== null),
    warnings,
  };
}
