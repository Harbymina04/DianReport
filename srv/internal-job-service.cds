/**
 * Servicio interno — solo llamado por Job Scheduler.
 * No expuesto a usuarios finales.
 */
@protocol: 'rest'
@path:     '/internal'
service InternalJobService {

  action extract (runId: UUID, userId: String) returns { success: Boolean; };
  action process (runId: UUID, userId: String) returns { success: Boolean; };
  action validate(runId: UUID)                 returns { success: Boolean; };
}