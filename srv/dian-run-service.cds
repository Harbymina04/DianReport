using { dian } from '../db/schema';
using { views } from '../db/views';


service DianRunService @(requires: ['DIAN_ADMIN','DIAN_ACCOUNTANT']) {

  // Entidades principales
  entity RunHeader       as projection on dian.DianRunHeader;
  entity RunStepLog      as projection on dian.DianRunStepLog;

  @cds.redirection.target
  entity RunValidation   as projection on dian.DianRunValidationLog;
  @cds.redirection.target
  entity OutputRow       as projection on dian.DianRunOutputRow;

  // Vistas
  entity RunSummary      as projection on views.DianRunSummary;
  entity ActiveErrors    as projection on views.DianActiveErrors;
  entity ExportReady     as projection on views.DianExportReady;

  // ── ACTIONS ──────────────────────────────────────────

  /** Crear nueva corrida con parámetros */
  action createRun(
    bukrs          : String(4),
    gjahr          : Integer,
    extractionMode : String(10),
    bpMode         : String(15),
    dateFrom       : Date,
    dateTo         : Date,
    periods        : String(50),
    formatCodes    : array of String(4)
  ) returns {
    runId   : UUID;
    status  : String(20);
    message : String(200);
  };

  /** Clonar corrida existente (reintento / variante) */
  action cloneRun(runId: UUID) returns {
    newRunId : UUID;
    message  : String(200);
  };

  /** Cancelar corrida en curso */
  action cancelRun(runId: UUID) returns {
    success : Boolean;
    message : String(200);
  };

  /** Disparar paso de extracción desde S/4 */
  action startExtract(runId: UUID) returns {
    success    : Boolean;
    jobId      : String(100);
    message    : String(200);
  };

  /** Disparar paso de procesamiento/transformación */
  action startProcess(runId: UUID) returns {
    success : Boolean;
    jobId   : String(100);
    message : String(200);
  };

  /** Disparar paso de validación DIAN */
  action startValidate(runId: UUID) returns {
    success       : Boolean;
    totalErrors   : Integer;
    totalWarnings : Integer;
    message       : String(200);
  };

  /** Exportar XLSX (streaming) */
  action exportXlsx(
    runId      : UUID,
    formatCode : String(4)
  ) returns LargeBinary;  // stream devuelto como blob

  /** Exportar XML según anexo DIAN */
  action exportXml(
    runId      : UUID,
    formatCode : String(4)
  ) returns LargeBinary;

  /** Estado actual de la corrida + último step */
  function getRunStatus(runId: UUID) returns {
    runId         : UUID;
    status        : String(20);
    currentStep   : String(20);
    pct           : Integer;      // % estimado completado
    totalExtracted: Integer64;
    totalProcessed: Integer64;
    totalErrors   : Integer;
    totalWarnings : Integer;
    lastUpdated   : Timestamp;
  };

  
  // Acceso de solo lectura para auditor
  @(requires: 'DIAN_AUDITOR')
  @readonly entity AuditRuns as projection on dian.DianRunHeader;
  
}