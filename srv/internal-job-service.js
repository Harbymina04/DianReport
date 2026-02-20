const cds = require('@sap/cds');
const { ExtractJob }  = require('./jobs/extract-job');
const { ProcessJob }  = require('./jobs/process-job');
const { ValidateJob } = require('./jobs/validate-job');
const { RunLogger }   = require('./lib/run-logger');

module.exports = class InternalJobService extends cds.ApplicationService {

  async init() {

    // ── Verificar que la llamada viene del Job Scheduler ──
    this.before('*', (req) => {
      // Job Scheduler envía header x-sap-job-run-id
      const isScheduler = req.headers?.['x-sap-job-run-id'];
      // En desarrollo permitir llamadas sin header
      if (!isScheduler && process.env.NODE_ENV === 'production')
        return req.error(403, 'Endpoint reservado para Job Scheduler');
    });

    // ── EXTRACT ───────────────────────────────────────────
    this.on('extract', async (req) => {
      const { runId, userId } = req.data;

      try {
        await ExtractJob.run(runId, userId);
        return { success: true };
      } catch (err) {
        // RunLogger ya actualizó el estado a ERROR
        // Re-lanzar para que Job Scheduler marque el run como fallido
        // y reintente según la política configurada
        throw err;
      }
    });

    // ── PROCESS ───────────────────────────────────────────
    this.on('process', async (req) => {
      const { runId, userId } = req.data;

      try {
        await ProcessJob.run(runId, userId);
        return { success: true };
      } catch (err) {
        throw err;
      }
    });

    // ── VALIDATE ──────────────────────────────────────────
    this.on('validate', async (req) => {
      const { runId } = req.data;

      try {
        // validate-job ya no necesita waitResult aquí
        // corre completo de forma síncrona en el job
        await ValidateJob.runSync(runId);
        return { success: true };
      } catch (err) {
        throw err;
      }
    });

    await super.init();
  }
};