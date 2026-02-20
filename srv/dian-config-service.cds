using { dian } from '../db/schema';

service DianConfigService @(requires: ['DIAN_ADMIN']) {

  entity CompanyConfig    as projection on dian.DianCompanyConfig;
  entity FormatCatalog    as projection on dian.DianFormatCatalog;
  entity AccountSelection as projection on dian.DianAccountSelection;
  entity ConceptMapping   as projection on dian.DianConceptMapping;
  entity BpMapping        as projection on dian.DianBpMapping;
  entity CompanyFormat    as projection on dian.DianCompanyFormat;

  // ── Actions ──────────────────────────────────────────

  /** Activar / desactivar un formato por sociedad/año */
  action toggleFormat(
    bukrs      : String(4),
    gjahr      : Integer,
    formatCode : String(4),
    active     : Boolean
  ) returns {
    success : Boolean;
    message : String(200);
  };

  /** Copiar mappings de conceptos de un año a otro */
  action copyMappings(
    bukrs      : String(4),
    fromGjahr  : Integer,
    toGjahr    : Integer,
    formatCode : String(4)   // opcional: si vacío copia todos
  ) returns {
    success : Boolean;
    copied  : Integer;
    message : String(200);
  };

  /** Validar configuración antes de crear corrida */
  action validateConfig(
    bukrs  : String(4),
    gjahr  : Integer
  ) returns {
    valid   : Boolean;
    message : String(200);
    issues  : array of {
      severity : String(10);
      message  : String(300);
    };
  };
}