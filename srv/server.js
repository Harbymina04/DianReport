const cds = require('@sap/cds');
const { JobSchedulerClient } = require('./jobs/job-scheduler-client');
const { JOB_DEFINITIONS }    = require('./jobs/job-definitions');

// Hook al evento bootstrap de CAP
cds.on('served', async () => {
  if (process.env.NODE_ENV !== 'production') return;

  try {
    for (const job of JOB_DEFINITIONS) {
      await JobSchedulerClient.registerJob(job);
      console.log(`[JobScheduler] Job registrado: ${job.name}`);
    }
  } catch (err) {
    // Si el job ya existe el scheduler retorna 409 — ignorar
    if (!err.message?.includes('409'))
      console.error('[JobScheduler] Error registrando jobs:', err.message);
  }
});