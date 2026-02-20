/**
 * Validadores específicos por formato DIAN 2025.
 * Cada formato exporta un array de funciones validadoras.
 * Cada función recibe (row) y retorna array de issues [{ severity, ruleId, field, message }]
 */

// ── Helper ────────────────────────────────────────────
const issue = (severity, ruleId, field, message) =>
  ({ severity, ruleId, field, message });

const isBlank  = (v) => !v || String(v).trim() === '';
const isNeg    = (v) => parseFloat(v ?? 0) < 0;
const maxLen   = (v, n) => String(v ?? '').trim().length > n;

// ─────────────────────────────────────────────────────
// REGLAS COMUNES (aplican a todos los formatos)
// ─────────────────────────────────────────────────────
const commonRules = [

  (row) => isBlank(row.nit)
    ? [issue('ERROR','C001','nit','NIT obligatorio')]
    : [],

  (row) => !isBlank(row.nit) && !/^\d+$/.test(row.nit.trim())
    ? [issue('ERROR','C002','nit','NIT debe contener solo dígitos')]
    : [],

  (row) => !isBlank(row.nit) && row.nit.trim().length > 15
    ? [issue('ERROR','C003','nit','NIT supera 15 caracteres')]
    : [],

  (row) => isBlank(row.dv)
    ? [issue('ERROR','C004','dv','Dígito verificación obligatorio')]
    : [],

  (row) => {
    const tiposValidos = ['11','12','13','21','22','31','41','42','43','44','45','46','47'];
    return !tiposValidos.includes(row.tipoDoc)
      ? [issue('ERROR','C005','tipoDoc',`Tipo documento inválido: ${row.tipoDoc}`)]
      : [];
  },

  (row) => isBlank(row.razonSocial)
    ? [issue('ERROR','C006','razonSocial','Razón social obligatoria')]
    : [],

  (row) => maxLen(row.razonSocial, 255)
    ? [issue('ERROR','C007','razonSocial','Razón social supera 255 caracteres')]
    : [],

  (row) => isBlank(row.conceptCode)
    ? [issue('ERROR','C008','conceptCode','Código concepto obligatorio')]
    : [],

  // Validación DV (algoritmo DIAN)
  (row) => {
    if (isBlank(row.nit) || isBlank(row.dv)) return [];
    const dvCalculado = calcularDV(row.nit.trim());
    return dvCalculado !== null && String(dvCalculado) !== String(row.dv).trim()
      ? [issue('ERROR','C009','dv',
          `DV incorrecto. Esperado: ${dvCalculado}, recibido: ${row.dv}`)]
      : [];
  }
];

// ─────────────────────────────────────────────────────
// FORMATO 1001 — Pagos/abonos y retenciones practicadas
// ─────────────────────────────────────────────────────
const rules1001 = [

  (row) => isNeg(row.valorBase)
    ? [issue('ERROR','F1001-001','valorBase','Valor pago no puede ser negativo')]
    : [],

  (row) => parseFloat(row.valorBase ?? 0) === 0
    ? [issue('WARNING','F1001-002','valorBase','Valor pago es cero')]
    : [],

  (row) => parseFloat(row.valorRetencion ?? 0) > parseFloat(row.valorBase ?? 0)
    ? [issue('ERROR','F1001-003','valorRetencion',
        'Retención no puede superar el valor del pago')]
    : [],

  (row) => isNeg(row.valorRetencion)
    ? [issue('ERROR','F1001-004','valorRetencion','Retención no puede ser negativa')]
    : [],

  // Concepto 1001 válidos (subset — ampliar según resolución DIAN 2025)
  (row) => {
    const conceptos1001 = [
      '5001','5002','5003','5004','5005','5006','5007','5008',
      '5009','5010','5011','5012','5013','5014','5015','5016',
      '5017','5018','5019','5020','5021','5022','5023','5024'
    ];
    return !conceptos1001.includes(row.conceptCode)
      ? [issue('ERROR','F1001-005','conceptCode',
          `Concepto ${row.conceptCode} no válido para formato 1001`)]
      : [];
  }
];

// ─────────────────────────────────────────────────────
// FORMATO 1003 — Retenciones que le practicaron
// ─────────────────────────────────────────────────────
const rules1003 = [

  (row) => isNeg(row.valorBase)
    ? [issue('ERROR','F1003-001','valorBase','Valor base no puede ser negativo')]
    : [],

  (row) => parseFloat(row.valorBase ?? 0) === 0
    ? [issue('WARNING','F1003-002','valorBase','Valor base es cero')]
    : [],

  (row) => isNeg(row.valorRetencion)
    ? [issue('ERROR','F1003-003','valorRetencion','Retención no puede ser negativa')]
    : [],

  (row) => parseFloat(row.valorRetencion ?? 0) === 0
    ? [issue('WARNING','F1003-004','valorRetencion',
        'Retención practicada es cero — verificar')]
    : [],

  (row) => {
    const conceptos1003 = [
      '5601','5602','5603','5604','5605','5606','5607','5608',
      '5609','5610','5611','5612','5613','5614','5615'
    ];
    return !conceptos1003.includes(row.conceptCode)
      ? [issue('ERROR','F1003-005','conceptCode',
          `Concepto ${row.conceptCode} no válido para formato 1003`)]
      : [];
  }
];

// ─────────────────────────────────────────────────────
// FORMATO 1007 — Ingresos recibidos
// ─────────────────────────────────────────────────────
const rules1007 = [

  (row) => isNeg(row.valorBase)
    ? [issue('ERROR','F1007-001','valorBase','Valor ingreso no puede ser negativo')]
    : [],

  (row) => parseFloat(row.valorBase ?? 0) === 0
    ? [issue('WARNING','F1007-002','valorBase','Valor ingreso es cero')]
    : [],

  // 1007 no reporta retención — debe ser 0
  (row) => parseFloat(row.valorRetencion ?? 0) !== 0
    ? [issue('ERROR','F1007-003','valorRetencion',
        'Formato 1007 no reporta retención — debe ser 0')]
    : [],

  (row) => {
    const conceptos1007 = [
      '4001','4002','4003','4004','4005','4006','4007','4008',
      '4009','4010','4011','4012','4013','4014','4015','4016'
    ];
    return !conceptos1007.includes(row.conceptCode)
      ? [issue('ERROR','F1007-004','conceptCode',
          `Concepto ${row.conceptCode} no válido para formato 1007`)]
      : [];
  }
];

// ─────────────────────────────────────────────────────
// FORMATO 1008 — Cuentas por cobrar
// ─────────────────────────────────────────────────────
const rules1008 = [

  (row) => isNeg(row.valorBase)
    ? [issue('ERROR','F1008-001','valorBase','Saldo CxC no puede ser negativo')]
    : [],

  (row) => parseFloat(row.valorBase ?? 0) === 0
    ? [issue('WARNING','F1008-002','valorBase','Saldo CxC es cero — verificar')]
    : [],

  // 1008 no reporta retención
  (row) => parseFloat(row.valorRetencion ?? 0) !== 0
    ? [issue('ERROR','F1008-003','valorRetencion',
        'Formato 1008 no reporta retención — debe ser 0')]
    : [],

  (row) => {
    const conceptos1008 = [
      '1301','1302','1303','1304','1305','1306','1307','1308'
    ];
    return !conceptos1008.includes(row.conceptCode)
      ? [issue('ERROR','F1008-004','conceptCode',
          `Concepto ${row.conceptCode} no válido para formato 1008`)]
      : [];
  }
];

// ─────────────────────────────────────────────────────
// FORMATO 1009 — Pasivos
// ─────────────────────────────────────────────────────
const rules1009 = [

  (row) => isNeg(row.valorBase)
    ? [issue('ERROR','F1009-001','valorBase','Saldo pasivo no puede ser negativo')]
    : [],

  (row) => parseFloat(row.valorBase ?? 0) === 0
    ? [issue('WARNING','F1009-002','valorBase','Saldo pasivo es cero — verificar')]
    : [],

  // 1009 no reporta retención
  (row) => parseFloat(row.valorRetencion ?? 0) !== 0
    ? [issue('ERROR','F1009-003','valorRetencion',
        'Formato 1009 no reporta retención — debe ser 0')]
    : [],

  (row) => {
    const conceptos1009 = [
      '2201','2202','2203','2204','2205','2206','2207','2208',
      '2209','2210','2211','2212','2213','2214','2215'
    ];
    return !conceptos1009.includes(row.conceptCode)
      ? [issue('ERROR','F1009-004','conceptCode',
          `Concepto ${row.conceptCode} no válido para formato 1009`)]
      : [];
  }
];

// ─────────────────────────────────────────────────────
// MAPA DE VALIDADORES POR FORMATO
// ─────────────────────────────────────────────────────
const formatRules = {
  '1001': rules1001,
  '1003': rules1003,
  '1007': rules1007,
  '1008': rules1008,
  '1009': rules1009
};

// ─────────────────────────────────────────────────────
// ALGORITMO DV — DIAN oficial
// ─────────────────────────────────────────────────────
function calcularDV(nit) {
  if (!nit || !/^\d+$/.test(nit)) return null;

  const primos = [71, 67, 59, 53, 47, 43, 41, 37, 29, 23, 19, 17, 13, 7, 3];
  const digits = nit.trim().split('').reverse();

  let suma = 0;
  for (let i = 0; i < digits.length; i++) {
    suma += parseInt(digits[i]) * primos[i];
  }

  const residuo = suma % 11;
  if (residuo === 0 || residuo === 1) return residuo;
  return 11 - residuo;
}

// ─────────────────────────────────────────────────────
// FUNCIÓN PRINCIPAL — validar una fila
// ─────────────────────────────────────────────────────
function validateRow(row) {
  const specific = formatRules[row.formatCode] ?? [];
  const allRules = [...commonRules, ...specific];

  return allRules.flatMap(rule => {
    try { return rule(row); }
    catch (e) { return [issue('ERROR','SYS-001','*', `Error en regla: ${e.message}`)]; }
  });
}

// ─────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────
module.exports = { validateRow, calcularDV, formatRules };