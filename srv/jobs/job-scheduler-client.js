const cds = require('@sap/cds');

/**
 * Cliente para BTP Job Scheduling Service.
 * Crea y dispara jobs HTTP que llaman endpoints internos del CAP.
 */
class JobSchedulerClient {

  static async _getClient() {
    return cds.connect.to('DianReport-job-scheduler');
  }

  /**
   * Registra un job en el scheduler (solo se hace una vez por tipo).
   * En práctica se registran al startup de la app.
   */
  static async registerJob(jobDef) {
    const scheduler = await JobSchedulerClient._getClient();
    return scheduler.post('/scheduler/jobs', jobDef);
  }

  /**
   * Dispara una ejecución inmediata de un job registrado.
   * @param {string} jobName  - nombre del job registrado
   * @param {object} payload  - datos que recibirá el endpoint
   */
  static async triggerJob(jobName, payload) {
    const scheduler = await JobSchedulerClient._getClient();

    return scheduler.post(`/scheduler/jobs/${jobName}/runs`, {
      data: payload
    });
  }
}

module.exports = { JobSchedulerClient };