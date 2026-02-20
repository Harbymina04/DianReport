namespace dian;

using { 
cuid, 
managed, 
sap.common.CodeList } from '@sap/cds/common';

// ─────────────────────────────────────────
// TIPOS REUTILIZABLES
// ─────────────────────────────────────────
type Bukrs       : String(4);
type GJahr       : Integer;
type NIT         : String(15);
type FormatCode  : String(4);  // '1001','1003','1007','1008','1009'
type RunStatus   : String(20)  enum { CREATED; EXTRACTING; PROCESSING;
                                      VALIDATING; DONE; ERROR; CANCELLED; };
type StepName    : String(20)  enum { EXTRACT; PROCESS; VALIDATE; EXPORT; };
type Severity    : String(10)  enum { ERROR; WARNING; INFO; };
type ExtractionMode : String(10) enum { BUDAT; PERIOD; };
type BPMode      : String(15)  enum { INDIVIDUAL; BY_NIT; };

// ─────────────────────────────────────────
// 1. PARAMETRIZACIÓN
// ─────────────────────────────────────────

/** Configuración por sociedad + año gravable */
entity DianCompanyConfig : managed {
  key bukrs        : Bukrs;
  key gjahr        : GJahr;
      currency     : String(5)  default 'COP';
      dateFrom     : Date;
      dateTo       : Date;
      active       : Boolean    default true;
      notes        : String(500);

      // Relaciones
      accountRules : Composition of many DianAccountSelection
                       on accountRules.bukrs = bukrs
                       and accountRules.gjahr = gjahr;
      formats      : Composition of many DianCompanyFormat
                       on formats.bukrs = bukrs
                       and formats.gjahr = gjahr;
}

/** Formatos habilitados por sociedad/año */
entity DianCompanyFormat {
  key bukrs        : Bukrs;
  key gjahr        : GJahr;
  key formatCode   : FormatCode;
      active       : Boolean default true;
      format       : Association to DianFormatCatalog on format.formatCode = formatCode;
}

/** Catálogo maestro de formatos DIAN */
entity DianFormatCatalog {
  key formatCode   : FormatCode;
      description  : String(100);
      version      : String(10);   // ej: '2025.1'
      active       : Boolean default true;
      xmlSchema    : String(200);  // ruta/nombre del XSD
      xlsxTemplate : String(200);  // nombre de plantilla
      concepts     : Composition of many DianConceptMapping
                       on concepts.formatCode = formatCode;
}

/** Selección de cuentas contables por corrida/sociedad */
entity DianAccountSelection {
  key ID           : UUID;
      bukrs        : Bukrs;
      gjahr        : GJahr;
      formatCode   : FormatCode;
      accountFrom  : String(10);
      accountTo    : String(10);
      include      : Boolean default true;  // true=incluir, false=excluir
      notes        : String(200);
}

/** Mapping: cuenta/condición → concepto DIAN por formato */
entity DianConceptMapping {
  key ID           : UUID;
      formatCode   : FormatCode;
      conceptCode  : String(10);   // código concepto DIAN (ej: '5001')
      description  : String(200);
      conditionExpr: String(500);  // expresión evaluable (ej: 'KOART=K AND SHKZG=S')
      accountFrom  : String(10);
      accountTo    : String(10);
      taxCode      : String(5);    // opcional: filtro por clave de impuesto
      aggregation  : String(20)    // 'SUM_DMBTR' | 'SUM_HWBAS'
                     default 'SUM_DMBTR';
      validFrom    : Date;
      validTo      : Date;
      sortOrder    : Integer default 10;
}

/** Mapping BP → campos identificación DIAN */
entity DianBpMapping {
  key ID           : UUID;
      bukrs        : Bukrs;
      bpRole       : String(10);   // LFR1=proveedor, KNA1=cliente, etc.
      nitField     : String(50)    // ruta campo NIT en BP (ej: 'taxNumber1')
                     default 'taxNumber1';
      dvField      : String(50)    default 'taxNumber2';
      tipoDocField : String(50)    default 'taxType';
      razonSocField: String(50)    default 'businessPartnerFullName';
      active       : Boolean       default true;
}

// ─────────────────────────────────────────
// 2. CORRIDAS (OPERACIÓN)
// ─────────────────────────────────────────

/** Cabecera de cada corrida de generación */
entity DianRunHeader : managed {
  key runId           : UUID;
      bukrs           : Bukrs;
      gjahr           : GJahr;
      extractionMode  : ExtractionMode  default 'BUDAT';
      bpMode          : BPMode          default 'INDIVIDUAL';
      dateFrom        : Date;
      dateTo          : Date;
      periods         : String(50);     // '1,2,3,...,12' si modo PERIOD
      paramsHash      : String(64);     // SHA256 de parámetros → detectar duplicados
      status          : RunStatus       default 'CREATED';
      totalExtracted  : Integer64       default 0;
      totalProcessed  : Integer64       default 0;
      totalErrors     : Integer         default 0;
      totalWarnings   : Integer         default 0;
      clonedFrom      : UUID;           // si es reintento/clon

      // Relaciones
      steps           : Composition of many DianRunStepLog
                          on steps.runId = runId;
      validations     : Composition of many DianRunValidationLog
                          on validations.runId = runId;
      outputRows      : Composition of many DianRunOutputRow
                          on outputRows.runId = runId;
}

/** Log de pasos del pipeline */
entity DianRunStepLog {
  key ID          : UUID;
      runId       : UUID;
      stepName    : StepName;
      startedAt   : Timestamp;
      endedAt     : Timestamp;
      status      : String(10)  enum { RUNNING; DONE; ERROR; SKIPPED; };
      recordsIn   : Integer64   default 0;
      recordsOut  : Integer64   default 0;
      errorMsg    : String(500);
      retryCount  : Integer     default 0;
}

/** Log de validaciones por corrida */
entity DianRunValidationLog {
  key ID          : UUID;
      runId       : UUID;
      formatCode  : FormatCode;
      severity    : Severity;
      ruleId      : String(50);
      entity      : String(50);   // 'BP' | 'FI_DOC' | 'OUTPUT_ROW'
      recordKey   : String(100);  // NIT + doc + concepto
      message     : String(500);
      fieldName   : String(50);
      fieldValue  : String(200);
}

/** Filas de salida listas para export (una por formato/tercero/concepto) */
entity DianRunOutputRow {
  key ID          : UUID;
      runId       : UUID;
      formatCode  : FormatCode;
      rowSeq      : Integer64;
      // Campos comunes DIAN
      nit         : NIT;
      dv          : String(1);
      tipoDoc     : String(2);
      razonSocial : String(255);
      conceptCode : String(10);
      // Valores
      valorBase   : Decimal(23,2);
      valorRetencion: Decimal(23,2);
      valorIva    : Decimal(23,2);
      // Payload completo (por si el formato tiene campos adicionales)
      payloadJson : LargeString;
      checksum    : String(64);
      version     : String(10);
      exported    : Boolean default false;
}

// ─────────────────────────────────────────
// 3. STAGING (ALTO VOLUMEN — vistas/tablas HDI)
// ─────────────────────────────────────────

/** Landing RAW de documentos FI desde S/4 */
entity Stg_FI_Doc {
  key ID          : UUID;
      bukrs       : Bukrs;
      gjahr       : GJahr;
      belnr       : String(10);   // número documento
      buzei       : String(3);    // posición
      budat       : Date;
      bldat       : Date;
      monat       : String(2);    // período
      koart       : String(1);    // clase de cuenta (K/D/S)
      hkont       : String(10);   // cuenta mayor
      lifnr       : String(10);   // proveedor
      kunnr       : String(10);   // cliente
      shkzg       : String(1);    // H/S (haber/debe)
      dmbtr       : Decimal(23,2);
      hwbas       : Decimal(23,2);
      mwskz       : String(2);    // clave impuesto
      xblnr       : String(16);   // referencia externa
      bschl       : String(2);    // clave contabilización
      loadedAt    : Timestamp;
      runId       : UUID;
      processed   : Boolean default false;
}

/** Landing RAW de Business Partners */
entity Stg_BP {
  key ID            : UUID;
      partnerId     : String(10);
      taxNumber1    : NIT;         // NIT
      taxNumber2    : String(2);   // DV
      taxType       : String(4);   // tipo documento
      fullName      : String(255);
      firstName     : String(100);
      lastName      : String(100);
      searchTerm    : String(50);
      country       : String(3);
      loadedAt      : Timestamp;
      runId         : UUID;
}

/** Dirección curada de BP */
entity Stg_Address {
  key ID            : UUID;
      partnerId     : String(10);
      addressType   : String(10);
      street        : String(200);
      city          : String(100);
      region        : String(3);   // departamento DANE
      postalCode    : String(10);
      phone         : String(30);
      email         : String(100);
      loadedAt      : Timestamp;
}
