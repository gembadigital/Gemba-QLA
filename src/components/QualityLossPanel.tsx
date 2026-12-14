import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  QUALITY_KINDS, QUALITY_META, QUALITY_UNITS, emptyQualityItem,
  type QualityItem, type QualityItems, type QualityKind, type QualityResult,
} from '../engine/quality';

interface Props {
  items: QualityItems;
  onChange: (next: QualityItems) => void;
  result: QualityResult;
  currencySymbol: string;
  productionUnit: string;
  /** Ürün ailesi tabanı açıkken maliyet yapısı tabanları aileye göre ölçeklenir */
  familyScope?: boolean;
}

const money = (n: number, sym: string) => `${sym}${Math.round(n).toLocaleString('tr-TR')}`;
const inputCls = 'w-full border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/10 focus:border-red-650';
const labelCls = 'text-[9.5px] font-black text-slate-500 tracking-wider uppercase';

export default function QualityLossPanel({ items, onChange, result, currencySymbol, productionUnit, familyScope }: Props) {
  const [open, setOpen] = useState<QualityKind | null>(null);

  const update = (kind: QualityKind, patch: Partial<QualityItem>) => {
    const cur = items[kind] ?? emptyQualityItem(kind, productionUnit || 'Adet');
    onChange({ ...items, [kind]: { ...cur, ...patch } });
  };

  return (
    <div className="sm:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black text-slate-900 uppercase tracking-wide">Kalite Kayıpları Detayı</p>
          <p className="text-[10px] text-slate-500 font-semibold">Her başlık ayrı izlenir; kalitesizlik maliyeti bunların toplamıdır. Oranlar yalnızca aynı birimde toplanır.</p>
        </div>
        <div className="text-right">
          <p className="text-[9px] font-black text-slate-400 uppercase">Yıllık kalitesizlik maliyeti</p>
          <p className="text-sm font-black text-red-700">{result.total > 0 ? money(result.total, currencySymbol) : 'Veri yok'}</p>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {QUALITY_KINDS.map(kind => {
          const meta = QUALITY_META[kind];
          const it = items[kind] ?? emptyQualityItem(kind, productionUnit || 'Adet');
          const line = result.lines.find(l => l.kind === kind)!;
          const isOpen = open === kind;
          const summary = line.status === 'veri-yok' ? 'Veri yok'
            : line.status === 'eksik' ? `Eksik: ${line.formula}`
            : line.status === 'dahil' ? line.formula
            : money(line.amount, currencySymbol);
          const rateTag = it.method === 'oran' && line.ratePct > 0 ? `%${String(line.ratePct).replace('.', ',')} (${it.unit})` : it.method === 'tutar' ? 'Yıllık tutar' : '';
          return (
            <div key={kind}>
              <button type="button" onClick={() => setOpen(isOpen ? null : kind)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left">
                <div className="min-w-0">
                  <span className="text-xs font-black text-slate-800">{meta.label}</span>
                  {rateTag && <span className="ml-2 text-[10px] font-bold text-slate-500">{rateTag}</span>}
                  {kind === 'ret' && it.method && <span className="ml-2 text-[9px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{it.retClass === 'ayri' ? 'Ayrı maliyet' : it.retClass === 'rework' ? 'Rework içinde' : 'Hurda içinde'}</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-[11px] font-black ${line.status === 'hesaplandi' ? 'text-slate-900' : line.status === 'eksik' ? 'text-amber-600' : 'text-slate-400'}`}>{summary}</span>
                  {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-1 space-y-3 bg-slate-50/50">
                  <p className="text-[10px] text-slate-500 font-semibold italic">Oran tanımı: {meta.definition}</p>

                  {kind === 'ret' && (
                    <div className="flex flex-col gap-1">
                      <label className={labelCls}>Kalite ret sınıflaması</label>
                      <div className="flex flex-wrap gap-1.5">
                        {([['hurda', 'Hurda içinde sayılıyor'], ['rework', 'Rework içinde sayılıyor'], ['ayri', 'Ayrı maliyet']] as const).map(([v, t]) => (
                          <button key={v} type="button" onClick={() => update(kind, { retClass: v, method: it.method || (v === 'ayri' ? '' : 'oran') })}
                            className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg border ${it.retClass === v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>{t}</button>
                        ))}
                      </div>
                      <p className="text-[9.5px] text-slate-400 font-semibold">Hurda veya rework içinde zaten sayılan ret toplam kayba tekrar eklenmez; oran yalnızca bilgi olarak izlenir.</p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {([['oran', 'Oranla hesapla'], ['tutar', 'Yıllık tutar gir'], ['', 'Veri yok']] as const).map(([v, t]) => (
                      <button key={v || 'none'} type="button" onClick={() => update(kind, { method: v })}
                        className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg border ${it.method === v ? 'bg-red-700 text-white border-red-700' : 'bg-white text-slate-600 border-slate-200'}`}>{t}</button>
                    ))}
                  </div>

                  {it.method === 'oran' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="flex flex-col gap-1">
                        <label className={labelCls}>Mevcut oran (%)</label>
                        <input type="text" inputMode="decimal" value={it.ratePct} onChange={e => update(kind, { ratePct: e.target.value })} className={inputCls} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className={labelCls}>Birim (pay & payda)</label>
                        <select value={it.unit} onChange={e => update(kind, { unit: e.target.value })} className={inputCls}>
                          {QUALITY_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1 col-span-2">
                        <label className={labelCls}>Maliyet tabanı</label>
                        <select value={it.costBase} onChange={e => update(kind, { costBase: e.target.value as QualityItem['costBase'] })} className={inputCls}>
                          <option value="yapi">Maliyet yapısından: {meta.yapiFormula}</option>
                          <option value="birim">Miktar × birim maliyet</option>
                        </select>
                      </div>
                      {it.costBase === 'yapi' && (kind === 'proses' || kind === 'teknolojik') && (
                        <p className="col-span-2 sm:col-span-4 text-[9.5px] text-amber-700 font-semibold">Bu yöntem yalnızca oran malzeme tüketimiyle aynı tabanda ölçülmüşse doğrudur (örn. kg fire / kg tüketim). Değilse "Miktar × birim maliyet" seçin.</p>
                      )}
                      {it.costBase === 'birim' && (<>
                        <div className="flex flex-col gap-1 col-span-2">
                          <label className={labelCls}>Tanımlanan yıllık üretim ({it.unit})</label>
                          <input type="text" inputMode="decimal" value={it.prodQty} onChange={e => update(kind, { prodQty: e.target.value })} className={inputCls} />
                        </div>
                        <div className="flex flex-col gap-1 col-span-2">
                          <label className={labelCls}>{meta.unitCostLabel} ({currencySymbol}/{it.unit})</label>
                          <input type="text" inputMode="decimal" value={it.unitCost} onChange={e => update(kind, { unitCost: e.target.value })} className={inputCls} />
                        </div>
                      </>)}
                    </div>
                  )}

                  {it.method === 'tutar' && (
                    <div className="flex flex-col gap-1 sm:w-1/2">
                      <label className={labelCls}>Yıllık maliyet ({currencySymbol}){kind === 'rework' ? ' — ek işçilik + enerji + ek malzeme' : ''}</label>
                      <input type="text" inputMode="decimal" value={it.annualCost} onChange={e => update(kind, { annualCost: e.target.value })} className={inputCls} />
                    </div>
                  )}

                  {it.method && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="flex flex-col gap-1">
                        <label className={labelCls}>Temkinli azaltma (%)</label>
                        <input type="text" inputMode="decimal" value={it.targetLowPct} onChange={e => update(kind, { targetLowPct: e.target.value })} className={inputCls} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className={labelCls}>Güçlü azaltma (%)</label>
                        <input type="text" inputMode="decimal" value={it.targetHighPct} onChange={e => update(kind, { targetHighPct: e.target.value })} className={inputCls} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className={labelCls}>Veri kaynağı / açıklama</label>
                        <input type="text" value={it.source} onChange={e => update(kind, { source: e.target.value })} placeholder="örn. ERP fire raporu" className={inputCls} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className={labelCls}>Veri yılı</label>
                        <input type="text" inputMode="numeric" value={it.year} onChange={e => update(kind, { year: e.target.value })} placeholder="2026" className={inputCls} />
                      </div>
                    </div>
                  )}

                  {line.status === 'hesaplandi' && (
                    <p className="text-[10px] text-slate-600 font-semibold">
                      Hesap: {line.formula}
                      {line.note ? ` · ${line.note}` : ''}
                      {(line.gainLow > 0 || line.gainHigh > 0) && <> · Hedef kazanç: {money(line.gainLow, currencySymbol)} – {money(line.gainHigh, currencySymbol)}</>}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px] font-semibold text-slate-600">
        <div>
          <span className="font-black text-slate-500 uppercase text-[9px]">Fiziksel kayıp oranları</span>
          <p>{result.physical.length ? result.physical.map(p => `%${String(p.pct).replace('.', ',')} ${p.unit} bazında`).join(' · ') : 'Veri yok'}</p>
        </div>
        <div>
          <span className="font-black text-slate-500 uppercase text-[9px]">Kalitesizlik maliyeti / ciro</span>
          <p>{result.total > 0 ? `%${String(result.copqPctOfTurnover).replace('.', ',')}${familyScope ? ' (ürün ailesi cirosuna göre)' : ''}` : 'Veri yok'}</p>
        </div>
        <div>
          <span className="font-black text-slate-500 uppercase text-[9px]">Azaltma hedefi (temkinli – güçlü)</span>
          <p>{result.hasTargets ? `${money(result.targetLow, currencySymbol)} – ${money(result.targetHigh, currencySymbol)}` : 'Hedef girilmedi'}</p>
        </div>
      </div>
    </div>
  );
}
