const cds = require('@sap/cds');
const { validateRow } = require('../lib/format-validators');
const { RunLogger }   = require('../lib/run-logger');

const _pending = new Map();

class ValidateJob {

  // ── Modo async (desarrollo / setImmediate) ────────────
  static async dispatch(runId) {
    const jobId = `job-validate-${runId}`;
    _pending.set(jobId, null); // reservar slot
    setImmediate(() => ValidateJob.run(runId, jobId));
    return jobId;
  }

  static waitResult(jobId, timeoutMs = 60_000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        _pending.delete(jobId);
        reject(new Error(`Timeout esperando job ${jobId}`));
      }, timeoutMs);

      _pending.set(jobId, (result) => {
        clearTimeout(timer);
        _pending.delete(jobId);
        resolve(result);
      });
    });
  }

  // ── Modo síncrono (Job Scheduler / producción) ────────
  static async runSync(runId) {
    const jobId = `job-validate-${runId}-sync`;
    _pending.set(jobId, null);
    await ValidateJob.run(runId, jobId);
    return { success: true };
  }

  // ── Core del job ──────────────────────────────────────
  static async run(runId, jobId) {
    const db = await cds.connect.to('db');
    const { DianRunValidationLog, DianRunOutputRow } = db.entities('dian');

    let errors = 0, warnings = 0;

    const stepId = await RunLogger.startStep(runId, 'VALIDATE');

    try {
      const validationLogs = [];
      let offset = 0;

      while (true) {
        const rows = await SELECT.from(DianRunOutputRow)
          .where({ runId })
          .limit(50_000, offset);

        if (!rows.length) break;

        for (const row of rows) {
          const rowIssues = validateRow(row);
          for (const e of rowIssues) {
            validationLogs.push({
              ID:         cds.utils.uuid(),
              runId,
              formatCode: row.formatCode,
              severity:   e.severity,
              ruleId:     e.ruleId,
              entity:     'OUTPUT_ROW',
              recordKey:  `${row.nit}-${row.conceptCode}-${row.rowSeq}`,
              message:    e.message,
              fieldName:  e.field,
              fieldValue: String(row[e.field] ?? '')
            });
            if (e.severity === 'ERROR')   errors++;
            if (e.severity === 'WARNING') warnings++;
          }
        }

        offset += 50_000;
        if (rows.length < 50_000) break;
      }

      // Insertar logs en bloques de 1.000
      if (validationLogs.length) {
        const BATCH = 1_000;
        for (let i = 0; i < validationLogs.length; i += BATCH)
          await INSERT.into(DianRunValidationLog)
            .entries(validationLogs.slice(i, i + BATCH));
      }

      await RunLogger.endStep(stepId, {
        recordsIn:  offset,
        recordsOut: validationLogs.length
      });

      // Actualizar RunHeader con totales y estado final
      await RunLogger.updateRun(runId, {
        status:        errors > 0 ? 'ERROR' : 'DONE',
        totalErrors:   errors,
        totalWarnings: warnings
      });

    } catch (err) {
      errors++;
      await RunLogger.failStep(stepId, err);
      await RunLogger.updateRun(runId, { status: 'ERROR' });
    }

    // Resolver promesa siempre (modo async)
    const resolver = _pending.get(jobId);
    if (typeof resolver === 'function') resolver({ errors, warnings });
  }
}

module.exports = { ValidateJob };