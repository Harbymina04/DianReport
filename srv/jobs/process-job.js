const cds = require('@sap/cds');
const { RunLogger } = require('../lib/run-logger');

const CHUNK_SIZE = 50_000;

class ProcessJob {

  static async dispatch(runId, userId) {
    setImmediate(() => ProcessJob.run(runId, userId));
    return `job-process-${runId}`;
  }

  static async run(runId, userId) {
    const db = await cds.connect.to('db');
    const { DianRunHeader, Stg_FI_Doc, Stg_BP,
            DianConceptMapping, DianRunOutputRow } = db.entities('dian');

    await RunLogger.runStep(runId, 'PROCESS', async () => {
      const run = await SELECT.one.from(DianRunHeader).where({ runId });

      // Cargar mappings vigentes
      const mappings = await SELECT.from(DianConceptMapping)
        .where({ validFrom_le: run.dateFrom, validTo_ge: run.dateTo })
        .orderBy('sortOrder');

      // Cargar BP en memoria (mapa partnerId → bp)
      const bpList = await SELECT.from(Stg_BP).where({ runId });
      const bpMap  = {};
      for (const bp of bpList) bpMap[bp.partnerId] = bp;

      let offset = 0, totalDocs = 0, totalOutput = 0;

      // Acumulador de agregaciones: clave → { campos sumados }
      // clave: `${nitKey}|${formatCode}|${conceptCode}`
      const aggregator = new Map();

      while (true) {
        const docs = await SELECT.from(Stg_FI_Doc)
          .where({ runId, processed: false })
          .limit(CHUNK_SIZE, offset);

        if (!docs.length) break;

        for (const doc of docs) {
          const partnerId = doc.lifnr || doc.kunnr;
          const bp        = bpMap[partnerId] ?? {};

          // Normalizar signo
          const signo = doc.shkzg === 'H' ? -1 : 1;
          const dmbtr = doc.dmbtr * signo;

          // Buscar mapping aplicable
          const mapping = ProcessJob._findMapping(mappings, doc);
          if (!mapping) continue;

          // Clave de agregación según bpMode
          const nitKey = run.bpMode === 'BY_NIT'
            ? (bp.taxNumber1 ?? partnerId)
            : partnerId;

          const aggKey = `${nitKey}|${mapping.formatCode}|${mapping.conceptCode}`;

          if (!aggregator.has(aggKey)) {
            aggregator.set(aggKey, {
              runId,
              formatCode:     mapping.formatCode,
              nit:            bp.taxNumber1 ?? partnerId,
              dv:             bp.taxNumber2 ?? '',
              tipoDoc:        bp.taxType    ?? '31',
              razonSocial:    bp.fullName   ?? '',
              conceptCode:    mapping.conceptCode,
              valorBase:      0,
              valorRetencion: 0,
              valorIva:       0
            });
          }

          const agg = aggregator.get(aggKey);

          // Acumular según tipo de agregación
          const valor = mapping.aggregation === 'SUM_HWBAS'
            ? (doc.hwbas ?? 0)
            : dmbtr;

          agg.valorBase      += valor;
          agg.valorRetencion += doc.koart === 'S' ? Math.abs(dmbtr) : 0;
        }

        // Marcar docs como procesados en bloque
        const docIds = docs.map(d => d.ID);
        await UPDATE(Stg_FI_Doc)
          .set({ processed: true })
          .where({ ID: { in: docIds } });

        totalDocs += docs.length;
        await RunLogger.updateRun(runId, { totalProcessed: totalDocs });

        if (docs.length < CHUNK_SIZE) break;
        offset += CHUNK_SIZE;
      }

      // Volcar agregaciones a DianRunOutputRow
      const outputRows = [];
      let seq = 1;

      for (const [, agg] of aggregator) {
        outputRows.push({
          ID:             cds.utils.uuid(),
          rowSeq:         seq++,
          version:        '2025.1',
          exported:       false,
          payloadJson:    JSON.stringify(agg),
          checksum:       '',
          valorIva:       0,
          ...agg
        });
      }

      // Insertar en bloques de 1.000
      const BATCH = 1_000;
      for (let i = 0; i < outputRows.length; i += BATCH)
        await INSERT.into(DianRunOutputRow)
          .entries(outputRows.slice(i, i + BATCH));

      totalOutput = outputRows.length;
      await RunLogger.updateRun(runId, { totalProcessed: totalDocs });

      return { recordsIn: totalDocs, recordsOut: totalOutput };

    }, 'PROCESSING');
  }

  // ── Helpers ───────────────────────────────────────────

  static _findMapping(mappings, doc) {
    return mappings.find(m => {
      if (m.accountFrom && doc.hkont < m.accountFrom) return false;
      if (m.accountTo   && doc.hkont > m.accountTo)   return false;
      if (m.conditionExpr)
        return ProcessJob._evalCondition(m.conditionExpr, doc);
      return true;
    }) ?? null;
  }

  static _evalCondition(expr, doc) {
    return expr.split('AND').every(part => {
      const [field, value] = part.trim().split('=').map(s => s.trim());
      return doc[field.toLowerCase()] === value;
    });
  }
}

module.exports = { ProcessJob };