using { dian } from './schema';

// Anotaciones para generar índices en HDI deploy
annotate dian.Stg_FI_Doc with @(
  Indexes: [
    { name: 'IDX_FI_BUKRS_GJAHR_BUDAT', columns: ['bukrs','gjahr','budat'] },
    { name: 'IDX_FI_LIFNR',             columns: ['bukrs','gjahr','lifnr'] },
    { name: 'IDX_FI_KUNNR',             columns: ['bukrs','gjahr','kunnr'] },
    { name: 'IDX_FI_HKONT',             columns: ['bukrs','gjahr','hkont'] },
    { name: 'IDX_FI_PROCESSED',         columns: ['runId','processed']     }
  ]
);

annotate dian.DianRunOutputRow with @(
  Indexes: [
    { name: 'IDX_OUT_RUN_FORMAT', columns: ['runId','formatCode','rowSeq'] },
    { name: 'IDX_OUT_NIT',        columns: ['runId','nit','conceptCode']   }
  ]
);

annotate dian.DianRunValidationLog with @(
  Indexes: [
    { name: 'IDX_VAL_RUN_SEV', columns: ['runId','severity','formatCode'] }
  ]
);