const cds     = require('@sap/cds');
const ExcelJS = require('exceljs');

const CHUNK_SIZE = 50_000;

// ─────────────────────────────────────────────────────
// DEFINICIÓN DE COLUMNAS POR FORMATO
// Cada formato define: { header, key, width, numFmt? }
// ─────────────────────────────────────────────────────
const FORMAT_COLUMNS = {

  '1001': [
    { header: 'NIT del informado',           key: 'nit',             width: 16 },
    { header: 'DV',                          key: 'dv',              width: 4  },
    { header: 'Tipo de documento',           key: 'tipoDoc',         width: 8  },
    { header: 'Primer apellido',             key: 'primerApellido',  width: 20 },
    { header: 'Segundo apellido',            key: 'segundoApellido', width: 20 },
    { header: 'Primer nombre',               key: 'primerNombre',    width: 20 },
    { header: 'Otros nombres',               key: 'otrosNombres',    width: 20 },
    { header: 'Razón social',                key: 'razonSocial',     width: 40 },
    { header: 'Código concepto',             key: 'conceptCode',     width: 10 },
    { header: 'Valor del pago o abono',      key: 'valorBase',       width: 18, numFmt: '#,##0' },
    { header: 'Retención en la fuente',      key: 'valorRetencion',  width: 18, numFmt: '#,##0' },
    { header: 'IVA retenido',                key: 'valorIva',        width: 18, numFmt: '#,##0' }
  ],

  '1003': [
    { header: 'NIT del informado',           key: 'nit',             width: 16 },
    { header: 'DV',                          key: 'dv',              width: 4  },
    { header: 'Tipo de documento',           key: 'tipoDoc',         width: 8  },
    { header: 'Primer apellido',             key: 'primerApellido',  width: 20 },
    { header: 'Segundo apellido',            key: 'segundoApellido', width: 20 },
    { header: 'Primer nombre',               key: 'primerNombre',    width: 20 },
    { header: 'Otros nombres',               key: 'otrosNombres',    width: 20 },
    { header: 'Razón social',                key: 'razonSocial',     width: 40 },
    { header: 'Código concepto',             key: 'conceptCode',     width: 10 },
    { header: 'Base sujeta a retención',     key: 'valorBase',       width: 18, numFmt: '#,##0' },
    { header: 'Retención practicada',        key: 'valorRetencion',  width: 18, numFmt: '#,##0' }
  ],

  '1007': [
    { header: 'NIT del informado',           key: 'nit',             width: 16 },
    { header: 'DV',                          key: 'dv',              width: 4  },
    { header: 'Tipo de documento',           key: 'tipoDoc',         width: 8  },
    { header: 'Primer apellido',             key: 'primerApellido',  width: 20 },
    { header: 'Segundo apellido',            key: 'segundoApellido', width: 20 },
    { header: 'Primer nombre',               key: 'primerNombre',    width: 20 },
    { header: 'Otros nombres',               key: 'otrosNombres',    width: 20 },
    { header: 'Razón social',                key: 'razonSocial',     width: 40 },
    { header: 'Código concepto',             key: 'conceptCode',     width: 10 },
    { header: 'Valor ingreso recibido',      key: 'valorBase',       width: 18, numFmt: '#,##0' }
  ],

  '1008': [
    { header: 'NIT del informado',           key: 'nit',             width: 16 },
    { header: 'DV',                          key: 'dv',              width: 4  },
    { header: 'Tipo de documento',           key: 'tipoDoc',         width: 8  },
    { header: 'Primer apellido',             key: 'primerApellido',  width: 20 },
    { header: 'Segundo apellido',            key: 'segundoApellido', width: 20 },
    { header: 'Primer nombre',               key: 'primerNombre',    width: 20 },
    { header: 'Otros nombres',               key: 'otrosNombres',    width: 20 },
    { header: 'Razón social',                key: 'razonSocial',     width: 40 },
    { header: 'Código concepto',             key: 'conceptCode',     width: 10 },
    { header: 'Saldo cartera',               key: 'valorBase',       width: 18, numFmt: '#,##0' }
  ],

  '1009': [
    { header: 'NIT del informado',           key: 'nit',             width: 16 },
    { header: 'DV',                          key: 'dv',              width: 4  },
    { header: 'Tipo de documento',           key: 'tipoDoc',         width: 8  },
    { header: 'Primer apellido',             key: 'primerApellido',  width: 20 },
    { header: 'Segundo apellido',            key: 'segundoApellido', width: 20 },
    { header: 'Primer nombre',               key: 'primerNombre',    width: 20 },
    { header: 'Otros nombres',               key: 'otrosNombres',    width: 20 },
    { header: 'Razón social',                key: 'razonSocial',     width: 40 },
    { header: 'Código concepto',             key: 'conceptCode',     width: 10 },
    { header: 'Saldo pasivo',                key: 'valorBase',       width: 18, numFmt: '#,##0' }
  ]
};

// ─────────────────────────────────────────────────────
// DEFINICIÓN XML POR FORMATO
// Cada formato define qué campos van en el XML
// ─────────────────────────────────────────────────────
const FORMAT_XML_FIELDS = {
  '1001': ['nit','dv','tipoDoc','razonSocial','conceptCode',
           'valorBase','valorRetencion','valorIva'],
  '1003': ['nit','dv','tipoDoc','razonSocial','conceptCode',
           'valorBase','valorRetencion'],
  '1007': ['nit','dv','tipoDoc','razonSocial','conceptCode','valorBase'],
  '1008': ['nit','dv','tipoDoc','razonSocial','conceptCode','valorBase'],
  '1009': ['nit','dv','tipoDoc','razonSocial','conceptCode','valorBase']
};

// ─────────────────────────────────────────────────────
// XML TAG MAP — nombre de campo → tag XML DIAN
// ─────────────────────────────────────────────────────
const XML_TAG_MAP = {
  nit:            'NumeroIdentificacion',
  dv:             'DigitoVerificacion',
  tipoDoc:        'TipoDocumento',
  razonSocial:    'RazonSocial',
  conceptCode:    'CodigoConcepto',
  valorBase:      'ValorBase',
  valorRetencion: 'ValorRetencion',
  valorIva:       'ValorIVA'
};

// ─────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────

/** Descompone razonSocial en apellidos/nombres si es persona natural */
function desglosarNombre(row) {
  const payload = row.payloadJson ? JSON.parse(row.payloadJson) : {};
  return {
    primerApellido:  payload.primerApellido  ?? '',
    segundoApellido: payload.segundoApellido ?? '',
    primerNombre:    payload.primerNombre    ?? '',
    otrosNombres:    payload.otrosNombres    ?? '',
    razonSocial:     row.razonSocial         ?? ''
  };
}

function escapeXml(str) {
  return (str ?? '')
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&apos;');
}

// ─────────────────────────────────────────────────────
// EXPORT SERVICE
// ─────────────────────────────────────────────────────
class ExportService {

  // ── XLSX ─────────────────────────────────────────────
  static async generateXlsx(runId, formatCode) {
    const columns = FORMAT_COLUMNS[formatCode];
    if (!columns)
      throw new Error(`Formato ${formatCode} no tiene definición de columnas XLSX`);

    const buffers  = [];
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      useStyles: true,
      stream:    { write: (chunk) => buffers.push(chunk) }
    });

    const sheet = workbook.addWorksheet(`F${formatCode}`);

    // Definir columnas
    sheet.columns = columns.map(c => ({
      header: c.header,
      key:    c.key,
      width:  c.width
    }));

    // Estilo cabecera
    sheet.getRow(1).eachCell(cell => {
      cell.font      = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill      = { type: 'pattern', pattern: 'solid',
                         fgColor: { argb: 'FF1F4E79' } };
      cell.alignment = { horizontal: 'center' };
    });

    // Aplicar formato numérico a columnas que lo tengan
    columns.forEach((c, idx) => {
      if (c.numFmt) sheet.getColumn(idx + 1).numFmt = c.numFmt;
    });

    // Datos en chunks
    let offset = 0;
    while (true) {
      const rows = await SELECT.from('dian.DianRunOutputRow')
        .where({ runId, formatCode })
        .orderBy('rowSeq')
        .limit(CHUNK_SIZE, offset);

      if (!rows.length) break;

      for (const row of rows) {
        const nombres = desglosarNombre(row);
        const data    = { ...row, ...nombres };
        sheet.addRow(columns.reduce((acc, c) => {
          acc[c.key] = data[c.key] ?? '';
          return acc;
        }, {}));
      }

      await sheet.commit();
      offset += CHUNK_SIZE;
      if (rows.length < CHUNK_SIZE) break;
    }

    await workbook.commit();
    return Buffer.concat(buffers);
  }

  // ── XML ──────────────────────────────────────────────
  static async generateXml(runId, formatCode) {
    const fields = FORMAT_XML_FIELDS[formatCode];
    if (!fields)
      throw new Error(`Formato ${formatCode} no tiene definición XML`);

    const parts = [];
    parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
    parts.push(`<InformacionExogena>`);
    parts.push(`  <Formato codigo="${formatCode}" año="2025">`);

    let offset = 0, totalRows = 0;

    while (true) {
      const rows = await SELECT.from('dian.DianRunOutputRow')
        .where({ runId, formatCode })
        .orderBy('rowSeq')
        .limit(CHUNK_SIZE, offset);

      if (!rows.length) break;

      for (const row of rows) {
        const nombres = desglosarNombre(row);
        const data    = { ...row, ...nombres };

        parts.push(`    <Registro>`);
        for (const field of fields) {
          const tag   = XML_TAG_MAP[field] ?? field;
          const value = escapeXml(String(data[field] ?? ''));
          parts.push(`      <${tag}>${value}</${tag}>`);
        }
        parts.push(`    </Registro>`);
        totalRows++;
      }

      offset += CHUNK_SIZE;
      if (rows.length < CHUNK_SIZE) break;
    }

    parts.push(`  </Formato>`);
    parts.push(`  <Totales>`);
    parts.push(`    <TotalRegistros>${totalRows}</TotalRegistros>`);
    parts.push(`  </Totales>`);
    parts.push(`</InformacionExogena>`);

    return Buffer.from(parts.join('\n'), 'utf-8');
  }

  // ── MULTI-FORMATO: genera todos los formatos de una corrida ──
  static async generateAllXlsx(runId) {
    const formats = await SELECT.distinct
      .from('dian.DianRunOutputRow')
      .columns('formatCode')
      .where({ runId });

    const results = {};
    for (const { formatCode } of formats) {
      results[formatCode] = await ExportService.generateXlsx(runId, formatCode);
    }
    return results; // { '1001': Buffer, '1003': Buffer, ... }
  }

  static async generateAllXml(runId) {
    const formats = await SELECT.distinct
      .from('dian.DianRunOutputRow')
      .columns('formatCode')
      .where({ runId });

    const results = {};
    for (const { formatCode } of formats) {
      results[formatCode] = await ExportService.generateXml(runId, formatCode);
    }
    return results;
  }

  // ── Marcar como exportado ─────────────────────────────
  static async markExported(runId, formatCode) {
    await UPDATE('dian.DianRunOutputRow')
      .set({ exported: true })
      .where({ runId, formatCode });
  }
}

module.exports = { ExportService };