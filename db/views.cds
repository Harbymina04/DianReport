using {dian} from './schema';

context views {
    // Resumen de corrida para Fiori App 2
    view DianRunSummary as
        select from dian.DianRunHeader {
            runId,
            bukrs,
            gjahr,
            status,
            extractionMode,
            bpMode,
            dateFrom,
            dateTo,
            totalExtracted,
            totalProcessed,
            totalErrors,
            totalWarnings,
            createdAt,
            createdBy,
            modifiedAt
        };

    // Errores activos por corrida (para consola validación)
    view DianActiveErrors as
        select from dian.DianRunValidationLog {
            runId,
            formatCode,
            severity,
            ruleId,
            recordKey,
            message,
            fieldName,
            fieldValue
        }
        where
            severity = 'ERROR';

    // Output listo para export por formato
    view DianExportReady as
        select from dian.DianRunOutputRow {
            runId,
            formatCode,
            rowSeq,
            nit,
            dv,
            tipoDoc,
            razonSocial,
            conceptCode,
            valorBase,
            valorRetencion,
            valorIva,
            payloadJson
        }
        where
            exported = false;

}
