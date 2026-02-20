/**
 * Definiciones de jobs para registrar en BTP Job Scheduler.
 * El scheduler llama estos endpoints HTTP en el CAP.
 */
const JOB_DEFINITIONS = [
  {
    name:        'dian-extract',
    description: 'Extracción de documentos FI desde S/4',
    httpMethod:  'POST',
    action:      '/internal/jobs/extract',
    active:      true,
    startTime:   new Date().toISOString(),
    schedules: [
      {
        description: 'Manual trigger only',
        data:        '{}',
        type:        'one-time',
        active:      false  // solo se activa al hacer trigger manual
      }
    ]
  },
  {
    name:        'dian-process',
    description: 'Procesamiento y agregación de documentos FI',
    httpMethod:  'POST',
    action:      '/internal/jobs/process',
    active:      true,
    startTime:   new Date().toISOString(),
    schedules: [
      {
        description: 'Manual trigger only',
        data:        '{}',
        type:        'one-time',
        active:      false
      }
    ]
  },
  {
    name:        'dian-validate',
    description: 'Validación de output rows DIAN',
    httpMethod:  'POST',
    action:      '/internal/jobs/validate',
    active:      true,
    startTime:   new Date().toISOString(),
    schedules: [
      {
        description: 'Manual trigger only',
        data:        '{}',
        type:        'one-time',
        active:      false
      }
    ]
  }
];

module.exports = { JOB_DEFINITIONS };