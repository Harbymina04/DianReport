const cds = require('@sap/cds');

/**
 * Cliente centralizado para llamadas a S/4.
 * Maneja paginación, reintentos y logging.
 */
class S4Client {

  constructor() {
    this._s4 = null;
    this._bp = null;
  }

  async getFiService() {
    if (!this._s4)
      this._s4 = await cds.connect.to('S4_PRIVATE_DIAN');
    return this._s4;
  }

  async getBpService() {
    if (!this._bp)
      this._bp = await cds.connect.to('S4_BP');
    return this._bp;
  }

  /**
   * Extrae documentos FI con paginación automática.
   * @param {object} params - { bukrs, gjahr, dateFrom, dateTo, periods, mode }
   * @param {number} pageSize
   * @param {function} onPage - callback por cada página: async (rows) => {}
   */
  async extractFiDocs(params, pageSize = 10_000, onPage) {
    const svc = await this.getFiService();
    const { API_JOURNALENTRYITEMBASIC } = svc.entities;

    const baseFilter = {
      CompanyCode: params.bukrs,
      FiscalYear:  String(params.gjahr)
    };

    const dateFilter = params.mode === 'BUDAT'
      ? { PostingDate_ge: params.dateFrom, PostingDate_le: params.dateTo }
      : { FiscalPeriod_in: params.periods.split(',') };

    let skip = 0, totalFetched = 0, hasMore = true;

    while (hasMore) {
      let rows;
      let attempt = 0;

      // Reintento con backoff
      while (attempt < 3) {
        try {
          rows = await svc.run(
            SELECT.from(API_JOURNALENTRYITEMBASIC)
              .where({ ...baseFilter, ...dateFilter })
              .limit(pageSize, skip)
              .columns(
                'CompanyCode','FiscalYear','AccountingDocument',
                'LedgerGLLineItem','PostingDate','DocumentDate',
                'FiscalPeriod','GLAccount','Supplier','Customer',
                'DebitCreditCode','AmountInCompanyCodeCurrency',
                'CompanyCodeCurrency','TaxCode','AccountType',
                'DocumentReferenceID','PostingKey'
              )
          );
          break; // éxito
        } catch (err) {
          attempt++;
          if (attempt === 3) throw err;
          await S4Client._wait(attempt * 2000); // 2s, 4s
        }
      }

      if (!rows?.length) break;

      await onPage(rows);

      totalFetched += rows.length;
      skip += pageSize;
      hasMore = rows.length === pageSize;
    }

    return totalFetched;
  }

  /**
   * Extrae Business Partners por lista de IDs.
   * Pagina en bloques de 100 (límite OData S/4).
   */
  async extractBusinessPartners(partnerIds) {
    if (!partnerIds?.length) return [];
    const svc = await this.getBpService();
    const { API_BUSINESS_PARTNER } = svc.entities;

    const result = [];
    const BLOCK  = 100;

    for (let i = 0; i < partnerIds.length; i += BLOCK) {
      const block = partnerIds.slice(i, i + BLOCK);
      const rows  = await svc.run(
        SELECT.from(API_BUSINESS_PARTNER.A_BusinessPartner)
          .where({ BusinessPartner: { in: block } })
          .columns(
            'BusinessPartner','BusinessPartnerFullName',
            'TaxNumber1','TaxNumber2','TaxNumberType',
            'BusinessPartnerType','SearchTerm1'
          )
      );
      result.push(...rows);
    }

    return result;
  }

  /**
   * Extrae direcciones de BP.
   */
  async extractBpAddresses(partnerIds) {
    if (!partnerIds?.length) return [];
    const svc = await this.getBpService();
    const { API_BUSINESS_PARTNER } = svc.entities;

    const result = [];
    const BLOCK  = 100;

    for (let i = 0; i < partnerIds.length; i += BLOCK) {
      const block = partnerIds.slice(i, i + BLOCK);
      const rows  = await svc.run(
        SELECT.from(API_BUSINESS_PARTNER.A_BusinessPartnerAddress)
          .where({ BusinessPartner: { in: block } })
      );
      result.push(...rows);
    }

    return result;
  }

  static _wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Singleton
module.exports = new S4Client();