const cds = require('@sap/cds');

module.exports = class DianConfigService extends cds.ApplicationService {

  async init() {

    const {
      DianCompanyConfig,
      DianFormatCatalog,
      DianAccountSelection,
      DianConceptMapping,
      DianBpMapping,
      DianCompanyFormat
    } = this.entities;

    // ─────────────────────────────────────────────────
    // BEFORE handlers — validaciones antes de persistir
    // ─────────────────────────────────────────────────

    // CompanyConfig — validar fechas
    this.before(['CREATE', 'UPDATE'], 'CompanyConfig', (req) => {
      const { dateFrom, dateTo, gjahr } = req.data;

      if (dateFrom && dateTo && dateFrom > dateTo)
        return req.error(400, 'dateFrom no puede ser mayor que dateTo');

      if (gjahr && (gjahr < 2000 || gjahr > 2100))
        return req.error(400, 'Año gravable inválido');
    });

    // ConceptMapping — validar rango de cuentas y fechas
    this.before(['CREATE', 'UPDATE'], 'ConceptMapping', (req) => {
      const { accountFrom, accountTo, validFrom, validTo, formatCode } = req.data;

      if (accountFrom && accountTo && accountFrom > accountTo)
        return req.error(400, 'accountFrom no puede ser mayor que accountTo');

      if (validFrom && validTo && validFrom > validTo)
        return req.error(400, 'validFrom no puede ser mayor que validTo');

      const formatsValidos = ['1001','1003','1007','1008','1009'];
      if (formatCode && !formatsValidos.includes(formatCode))
        return req.error(400, `Formato ${formatCode} no válido. Válidos: ${formatsValidos.join(', ')}`);
    });

    // AccountSelection — validar rango cuentas
    this.before(['CREATE', 'UPDATE'], 'AccountSelection', (req) => {
      const { accountFrom, accountTo } = req.data;
      if (accountFrom && accountTo && accountFrom > accountTo)
        return req.error(400, 'accountFrom no puede ser mayor que accountTo');
    });

    // ─────────────────────────────────────────────────
    // AFTER handlers — enriquecimiento al leer
    // ─────────────────────────────────────────────────

    // Enriquecer CompanyConfig con cantidad de formatos activos
    this.after('READ', 'CompanyConfig', (results) => {
      if (!results) return;
      const rows = Array.isArray(results) ? results : [results];
      for (const row of rows) {
        row.activeFormats = row.formats
          ? row.formats.filter(f => f.active).length
          : 0;
      }
    });

    // ─────────────────────────────────────────────────
    // ACTIONS
    // ─────────────────────────────────────────────────

    /**
     * Activa o desactiva un formato para una sociedad/año.
     * Si no existe el registro en DianCompanyFormat lo crea.
     */
    this.on('toggleFormat', async (req) => {
      const { bukrs, gjahr, formatCode, active } = req.data;

      // Verificar que el formato existe en el catálogo
      const catalog = await SELECT.one.from(DianFormatCatalog)
        .where({ formatCode, active: true });

      if (!catalog)
        return req.error(404, `Formato ${formatCode} no existe o no está activo en el catálogo`);

      // Verificar que existe la CompanyConfig
      const config = await SELECT.one.from(DianCompanyConfig)
        .where({ bukrs, gjahr });

      if (!config)
        return req.error(404, `No existe configuración para sociedad ${bukrs} / año ${gjahr}`);

      // Upsert en DianCompanyFormat
      const existing = await SELECT.one.from(DianCompanyFormat)
        .where({ bukrs, gjahr, formatCode });

      if (existing) {
        await UPDATE(DianCompanyFormat)
          .set({ active })
          .where({ bukrs, gjahr, formatCode });
      } else {
        await INSERT.into(DianCompanyFormat).entries({
          bukrs, gjahr, formatCode, active
        });
      }

      return {
        success: true,
        message: `Formato ${formatCode} ${active ? 'activado' : 'desactivado'} ` +
                 `para ${bukrs} / ${gjahr}`
      };
    });

    /**
     * Copia los mappings de conceptos de un año a otro.
     * Útil para iniciar un nuevo año gravable.
     */
    this.on('copyMappings', async (req) => {
      const { fromGjahr, toGjahr, bukrs, formatCode } = req.data;

      if (fromGjahr === toGjahr)
        return req.error(400, 'El año origen y destino no pueden ser iguales');

      // Buscar mappings origen
      const filter = { validFrom_ge: `${fromGjahr}-01-01` };
      if (formatCode) filter.formatCode = formatCode;

      const source = await SELECT.from(DianConceptMapping).where(filter);

      if (!source.length)
        return req.error(404, `No hay mappings para el año ${fromGjahr}`);

      // Verificar que no existan ya en destino
      const existing = await SELECT.from(DianConceptMapping)
        .where({ validFrom_ge: `${toGjahr}-01-01`,
                 validTo_le:   `${toGjahr}-12-31` });

      if (existing.length)
        return req.error(409,
          `Ya existen ${existing.length} mappings para el año ${toGjahr}. ` +
          `Elimínalos primero.`
        );

      // Copiar ajustando fechas al año destino
      const newMappings = source.map(m => ({
        ...m,
        ID:        cds.utils.uuid(),
        validFrom: `${toGjahr}-01-01`,
        validTo:   `${toGjahr}-12-31`
      }));

      const BATCH = 500;
      for (let i = 0; i < newMappings.length; i += BATCH)
        await INSERT.into(DianConceptMapping)
          .entries(newMappings.slice(i, i + BATCH));

      return {
        success: true,
        copied:  newMappings.length,
        message: `${newMappings.length} mappings copiados de ${fromGjahr} a ${toGjahr}`
      };
    });

    /**
     * Valida la configuración completa de una sociedad/año
     * antes de crear una corrida. Devuelve lista de problemas.
     */
    this.on('validateConfig', async (req) => {
      const { bukrs, gjahr } = req.data;
      const issues = [];

      // 1. Existe CompanyConfig
      const config = await SELECT.one.from(DianCompanyConfig)
        .where({ bukrs, gjahr, active: true });

      if (!config) {
        issues.push({
          severity: 'ERROR',
          message:  `No existe configuración activa para ${bukrs} / ${gjahr}`
        });
        return { valid: false, issues };
      }

      // 2. Tiene al menos un formato activo
      const formats = await SELECT.from(DianCompanyFormat)
        .where({ bukrs, gjahr, active: true });

      if (!formats.length)
        issues.push({
          severity: 'ERROR',
          message:  'No hay formatos activos para esta sociedad/año'
        });

      // 3. Cada formato activo tiene mappings vigentes
      for (const fmt of formats) {
        const mappings = await SELECT.from(DianConceptMapping)
          .where({
            formatCode: fmt.formatCode,
            validFrom_le: config.dateTo,
            validTo_ge:   config.dateFrom
          });

        if (!mappings.length)
          issues.push({
            severity: 'ERROR',
            message:  `Formato ${fmt.formatCode} no tiene mappings de conceptos vigentes`
          });
      }

      // 4. Existe al menos una regla de selección de cuentas
      const accounts = await SELECT.from(DianAccountSelection)
        .where({ bukrs, gjahr });

      if (!accounts.length)
        issues.push({
          severity: 'WARNING',
          message:  'No hay reglas de selección de cuentas — se extraerán todas'
        });

      // 5. Existe configuración de BP mapping
      const bpMapping = await SELECT.from(DianBpMapping)
        .where({ bukrs, active: true });

      if (!bpMapping.length)
        issues.push({
          severity: 'WARNING',
          message:  'No hay reglas de mapping de BP — se usarán valores por defecto'
        });

      const hasErrors = issues.some(i => i.severity === 'ERROR');

      return {
        valid:  !hasErrors,
        issues,
        message: hasErrors
          ? `Configuración incompleta: ${issues.filter(i => i.severity === 'ERROR').length} error(es)`
          : 'Configuración válida'
      };
    });

    await super.init();
  }
};