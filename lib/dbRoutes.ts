// ─── VERİTABANI UÇLARI (Neon / PostgreSQL) ───────────────────────────────────
// Tarayıcı veritabanına doğrudan bağlanmaz; tüm okuma/yazma bu uçlardan geçer.
// Bağlantı dizesi yalnız sunucudaki DATABASE_URL ortam değişkeninde durur.
//
// Veri koruma kuralları (veri-koruma-kontrol):
//  - Her uç firma kapsamı (companyId) ister; kapsam yoksa 400.
//  - Boş gövde yazılmaz; 400.
//  - Bulgu/teklif upsert'i, çakışan satır başka firmaya aitse yazmaz (409).
//  - Firma durumu (saveFullState) sürüm kontrollüdür: buluttaki kayıt istemcinin
//    okuduğundan yeniyse 409 {conflict}; kayıt varken sürüm gönderilmezse 409 {staleClient}.
import type { Express, Request, Response } from "express";
import pg from "pg";

// numeric sütunlar sayı olarak gelsin (Supabase REST'teki gibi)
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)) as any);

let pool: pg.Pool | null = null;
function getPool(): pg.Pool | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!pool) {
    pool = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 });
    pool.on("error", (e) => console.warn("[DB] Havuz hatası:", e.message));
  }
  return pool;
}

class HttpError extends Error {
  constructor(public status: number, public body: Record<string, unknown>) {
    super(String(body.error || "error"));
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const nonEmpty = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const toIso = (v: unknown, fallback: string) => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : fallback;
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

/** Uç sarmalayıcı: DB yoksa 503, HttpError'ı durum koduna çevirir */
function route(fn: (db: pg.Pool, req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    const db = getPool();
    if (!db) return res.status(503).json({ error: "Veritabanı yapılandırılmamış (DATABASE_URL yok)." });
    try {
      const out = await fn(db, req, res);
      if (!res.headersSent) res.json(out ?? { ok: true });
    } catch (e: any) {
      if (e instanceof HttpError) return res.status(e.status).json(e.body);
      console.warn("[DB] Uç hatası:", req.method, req.path, e?.message);
      res.status(500).json({ error: "Veritabanı hatası." });
    }
  };
}

async function tx<T>(db: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

function requireId(v: unknown, name = "companyId"): string {
  if (!nonEmpty(v)) throw new HttpError(400, { error: `${name} gerekli.` });
  return (v as string).trim();
}

// ── Satır yazıcıları ──
function companyParams(id: string, c: Record<string, any>, updatedAt: string) {
  return [id, str(c.companyName).trim(), str(c.sector) || "Genel İmalat", str(c.location), str(c.consultant),
    str(c.visitDate), str(c.status) || "Active", updatedAt];
}
const UPSERT_COMPANY = `
  insert into companies (company_id, company_name, sector, location, consultant, visit_date, status, updated_at)
  values ($1,$2,$3,$4,$5,$6,$7,$8)
  on conflict (company_id) do update set company_name = excluded.company_name, sector = excluded.sector,
    location = excluded.location, consultant = excluded.consultant, visit_date = excluded.visit_date,
    status = excluded.status, updated_at = excluded.updated_at`;

async function upsertOperation(c: pg.PoolClient, id: string, op: Record<string, any>, createdAt: string) {
  const data = { ...op, companyId: id };
  await c.query(
    `insert into operation_data (company_id, turnover_lira, copq_rate, oee, scrap_rate, rework_rate, overtime_rate,
       lead_time, covered_area, operators_count, data_json, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     on conflict (company_id) do update set turnover_lira = excluded.turnover_lira, copq_rate = excluded.copq_rate,
       oee = excluded.oee, scrap_rate = excluded.scrap_rate, rework_rate = excluded.rework_rate,
       overtime_rate = excluded.overtime_rate, lead_time = excluded.lead_time, covered_area = excluded.covered_area,
       operators_count = excluded.operators_count, data_json = excluded.data_json, created_at = excluded.created_at`,
    [id, str(op.turnoverLira), str(op.copqRate), str(op.oee), str(op.scrapRate), str(op.reworkRate),
      str(op.overtimeRate), str(op.leadTime), str(op.coveredArea), str(op.operatorsCount), JSON.stringify(data), createdAt]
  );
}

export function registerDbRoutes(app: Express) {
  // ─── Ortak ayarlar ───
  app.get("/api/db/settings/:key", route(async (db, req) => {
    const key = requireId(req.params.key, "key");
    const r = await db.query("select value from app_settings where key = $1", [key]);
    return { value: r.rows[0]?.value ?? null };
  }));

  app.put("/api/db/settings/:key", route(async (db, req) => {
    const key = requireId(req.params.key, "key");
    if (!isObj(req.body) || req.body.value === undefined || req.body.value === null) {
      throw new HttpError(400, { error: "value gerekli." });
    }
    await db.query(
      `insert into app_settings (key, value, updated_at) values ($1, $2, now())
       on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`,
      [key, JSON.stringify(req.body.value)]
    );
    return { ok: true };
  }));

  // ─── Tüm firmalar + ilişkili tablolar (panel eşitlemesi) ───
  app.get("/api/db/companies", route(async (db) => {
    const [companies, operations, assessments, observations] = await Promise.all([
      db.query("select * from companies order by updated_at desc"),
      db.query("select * from operation_data"),
      db.query("select * from assessments"),
      db.query("select * from observations"),
    ]);
    return {
      companies: companies.rows,
      operations: operations.rows,
      assessments: assessments.rows,
      observations: observations.rows,
    };
  }));

  // ─── Tek firma ayrıntısı ───
  app.get("/api/db/companies/:id", route(async (db, req) => {
    const id = requireId(req.params.id);
    const [company, operation, assessment, observations] = await Promise.all([
      db.query("select * from companies where company_id = $1", [id]),
      db.query("select * from operation_data where company_id = $1", [id]),
      db.query("select * from assessments where company_id = $1", [id]),
      db.query("select * from observations where company_id = $1", [id]),
    ]);
    return {
      company: company.rows[0] ?? null,
      operation: operation.rows[0] ?? null,
      assessment: assessment.rows[0] ?? null,
      observations: observations.rows,
    };
  }));

  app.get("/api/db/companies/:id/updated-at", route(async (db, req) => {
    const id = requireId(req.params.id);
    const r = await db.query("select updated_at from companies where company_id = $1", [id]);
    return { updatedAt: r.rows[0]?.updated_at ?? null };
  }));

  // ─── Yeni firma: firma + boş ölçüm kaydı tek işlemde ───
  app.post("/api/db/companies/:id", route(async (db, req) => {
    const id = requireId(req.params.id);
    const { company, operation } = req.body ?? {};
    if (!isObj(company) || !nonEmpty(company.companyName) || !isObj(operation)) {
      throw new HttpError(400, { error: "company (companyName ile) ve operation gerekli." });
    }
    const now = new Date().toISOString();
    await tx(db, async (c) => {
      const exists = await c.query("select 1 from companies where company_id = $1", [id]);
      if (exists.rowCount) throw new HttpError(409, { error: "Bu kimlikle firma zaten var.", conflict: true });
      await c.query(UPSERT_COMPANY, companyParams(id, company, toIso(company.updatedDate, now)));
      await upsertOperation(c, id, operation, now);
    });
    return { ok: true };
  }));

  // ─── Firma durumu (arşivle / geri yükle): yalnız status alanı ───
  app.patch("/api/db/companies/:id/status", route(async (db, req) => {
    const id = requireId(req.params.id);
    const status = req.body?.status;
    if (!["Draft", "Active", "Completed", "Archived"].includes(status)) {
      throw new HttpError(400, { error: "Geçersiz status." });
    }
    const updatedAt = toIso(req.body?.updatedAt, new Date().toISOString());
    const r = await db.query("update companies set status = $2, updated_at = $3 where company_id = $1", [id, status, updatedAt]);
    if (!r.rowCount) throw new HttpError(404, { error: "Firma bulunamadı." });
    return { ok: true };
  }));

  // ─── Firma tam durumu: firma + ölçüm + değerlendirme, sürüm kontrollü ───
  app.put("/api/db/companies/:id/state", route(async (db, req) => {
    const id = requireId(req.params.id);
    const { company, operation, assessment, updatedAt, expectedUpdatedAt } = req.body ?? {};
    if (!isObj(company) || !nonEmpty(company.companyName) || !isObj(operation) || !isObj(assessment)) {
      throw new HttpError(400, { error: "company (companyName ile), operation ve assessment gerekli." });
    }
    if (!nonEmpty(assessment.assessmentId)) throw new HttpError(400, { error: "assessmentId gerekli." });
    const now = toIso(updatedAt, new Date().toISOString());

    return tx(db, async (c) => {
      const cur = await c.query("select updated_at from companies where company_id = $1 for update", [id]);
      if (cur.rowCount) {
        const remote = new Date(cur.rows[0].updated_at).getTime();
        const expected = typeof expectedUpdatedAt === "number" ? expectedUpdatedAt : NaN;
        if (!Number.isFinite(expected) || expected <= 0) {
          throw new HttpError(409, { error: "Kayıt sürümü gönderilmedi.", staleClient: true, updatedAt: remote });
        }
        // 1 sn tolerans: istemci saatleriyle yazılan damgalar
        if (remote > expected + 1000) {
          throw new HttpError(409, { error: "Kayıt başka bir cihazda güncellenmiş.", conflict: true, updatedAt: remote });
        }
      }
      await c.query(UPSERT_COMPANY, companyParams(id, company, now));
      await upsertOperation(c, id, operation, now);
      const a = await c.query(
        `insert into assessments (assessment_id, company_id, overall_score, potential_saving, investment_need,
           payback_period, notes, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8)
         on conflict (company_id) do update set overall_score = excluded.overall_score,
           potential_saving = excluded.potential_saving, investment_need = excluded.investment_need,
           payback_period = excluded.payback_period, notes = excluded.notes
         where assessments.company_id = excluded.company_id`,
        [str(assessment.assessmentId), id, num(assessment.overallScore), num(assessment.potentialSaving),
          num(assessment.investmentNeed), num(assessment.paybackPeriod), str(assessment.notes),
          toIso(assessment.createdDate, now)]
      ).catch((e: any) => {
        // assessment_id başka firmaya aitse (unique ihlali) yazma
        if (e?.code === "23505") throw new HttpError(409, { error: "assessmentId başka bir firmaya ait.", conflict: true });
        throw e;
      });
      void a;
      return { ok: true, updatedAt: Date.parse(now) };
    });
  }));

  // ─── Firma silme (kalıcı; bağlı satırlar ON DELETE CASCADE ile gider) ───
  app.delete("/api/db/companies/:id", route(async (db, req) => {
    const id = requireId(req.params.id);
    const r = await db.query("delete from companies where company_id = $1", [id]);
    return { ok: true, deleted: r.rowCount };
  }));

  // ─── Teklif/kazanım listesi (firma kapsamlı) ───
  app.put("/api/db/companies/:id/proposals", route(async (db, req) => {
    const id = requireId(req.params.id);
    const list = req.body?.proposals;
    if (!Array.isArray(list) || list.length === 0 || list.length > 200) {
      throw new HttpError(400, { error: "proposals 1–200 öğelik dizi olmalı." });
    }
    const now = new Date().toISOString();
    await tx(db, async (c) => {
      for (const s of list) {
        if (!isObj(s) || !nonEmpty(s.savingId)) throw new HttpError(400, { error: "Her öğede savingId gerekli." });
        const r = await c.query(
          `insert into proposals (proposal_id, company_id, selected_option, budget_try, annual_gain_min,
             annual_gain_max, roi_min, roi_max, created_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           on conflict (proposal_id) do update set selected_option = excluded.selected_option,
             budget_try = excluded.budget_try, annual_gain_min = excluded.annual_gain_min,
             annual_gain_max = excluded.annual_gain_max, roi_min = excluded.roi_min, roi_max = excluded.roi_max,
             created_at = excluded.created_at
           where proposals.company_id = excluded.company_id`,
          [str(s.savingId), id, str(s.savingType), num(s.currentCost), num(s.annualSaving), num(s.futureCost),
            num(s.roi), num(s.payback), toIso(s.createdDate, now)]
        );
        if (!r.rowCount) throw new HttpError(409, { error: "Teklif kimliği başka bir firmaya ait.", conflict: true });
      }
    });
    return { ok: true };
  }));

  // ─── Saha bulguları ───
  app.put("/api/db/observations/:obsId", route(async (db, req) => {
    const obsId = requireId(req.params.obsId, "observationId");
    const o = req.body?.observation;
    if (!isObj(o)) throw new HttpError(400, { error: "observation gerekli." });
    const companyId = requireId(o.companyId);
    const r = await db.query(
      `insert into observations (observation_id, company_id, category, finding, improvement, priority, impact, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       on conflict (observation_id) do update set category = excluded.category, finding = excluded.finding,
         improvement = excluded.improvement, priority = excluded.priority, impact = excluded.impact
       where observations.company_id = excluded.company_id`,
      [obsId, companyId, str(o.category), str(o.finding), str(o.improvement), str(o.priority), str(o.impact),
        toIso(o.createdDate, new Date().toISOString())]
    ).catch((e: any) => {
      if (e?.code === "23503") throw new HttpError(404, { error: "Firma bulunamadı." });
      throw e;
    });
    if (!r.rowCount) throw new HttpError(409, { error: "Bulgu başka bir firmaya ait.", conflict: true });
    return { ok: true };
  }));

  app.delete("/api/db/observations/:obsId", route(async (db, req) => {
    const obsId = requireId(req.params.obsId, "observationId");
    const companyId = requireId(req.query.companyId);
    const r = await db.query("delete from observations where observation_id = $1 and company_id = $2", [obsId, companyId]);
    return { ok: true, deleted: r.rowCount };
  }));
}
