const cds = require('@sap/cds');

/**
 * Helper centralizado para logging de pasos del pipeline.
 * Evita repetir el patrón INSERT/UPDATE de DianRunStepLog en cada job.
 */
class RunLogger {

  /**
   * Inicia un paso y retorna el stepId.
   * @param {string} runId
   * @param {string} stepName - EXTRACT | PROCESS | VALIDATE | EXPORT
   * @returns {string} stepId
   */
  static async startStep(runId, stepName) {
    const db     = await cds.connect.to('db');
    const { DianRunStepLog } = db.entities('dian');

    const stepId = cds.utils.uuid();

    await INSERT.into(DianRunStepLog).entries({
      ID:        stepId,
      runId,
      stepName,
      startedAt: new Date(),
      status:    'RUNNING',
      retryCount: 0
    });

    return stepId;
  }

  /**
   * Marca el paso como exitoso.
   * @param {string} stepId
   * @param {object} metrics - { recordsIn, recordsOut }
   */
  static async endStep(stepId, metrics = {}) {
    const db = await cds.connect.to('db');
    const { DianRunStepLog } = db.entities('dian');

    await UPDATE(DianRunStepLog).set({
      status:     'DONE',
      endedAt:    new Date(),
      recordsIn:  metrics.recordsIn  ?? 0,
      recordsOut: metrics.recordsOut ?? 0
    }).where({ ID: stepId });
  }

  /**
   * Marca el paso como fallido.
   * @param {string} stepId
   * @param {Error}  err
   */
  static async failStep(stepId, err) {
    const db = await cds.connect.to('db');
    const { DianRunStepLog } = db.entities('dian');

    await UPDATE(DianRunStepLog).set({
      status:   'ERROR',
      endedAt:  new Date(),
      errorMsg: err?.message?.substring(0, 500) ?? 'Error desconocido'
    }).where({ ID: stepId });
  }

  /**
   * Actualiza el estado de la corrida (DianRunHeader).
   * @param {string} runId
   * @param {object} fields - campos a actualizar
   */
  static async updateRun(runId, fields) {
    const db = await cds.connect.to('db');
    const { DianRunHeader } = db.entities('dian');
    await UPDATE(DianRunHeader).set(fields).where({ runId });
  }

  /**
   * Wrapper completo: ejecuta una función y loguea inicio/fin/error automáticamente.
   * @param {string}   runId
   * @param {string}   stepName
   * @param {function} fn - async () => { return { recordsIn, recordsOut } }
   * @param {string}   statusOnSuccess - estado a poner en RunHeader al terminar
   */
  static async runStep(runId, stepName, fn, statusOnSuccess) {
    const stepId = await RunLogger.startStep(runId, stepName);
    try {
      const metrics = await fn(stepId);
      await RunLogger.endStep(stepId, metrics ?? {});
      if (statusOnSuccess)
        await RunLogger.updateRun(runId, { status: statusOnSuccess });
      return { success: true, stepId, metrics };
    } catch (err) {
      await RunLogger.failStep(stepId, err);
      await RunLogger.updateRun(runId, { status: 'ERROR' });
      throw err; // re-lanza para que el job lo capture
    }
  }
}

module.exports = { RunLogger };