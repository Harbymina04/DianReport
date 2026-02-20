const cds      = require('@sap/cds');
const s4Client = require('../lib/s4-client');
const { RunLogger } = require('../lib/run-logger');

class ExtractJob {

  static async dispatch(runId, userId) {
    setImmediate(() => ExtractJob.run(runId, userId));
    return `job-extract-${runId}`;
  }

  static async run(runId, userId) {
    const db = await cds.connect.to('db');
    const { Stg_FI_Doc, Stg_BP, Stg_Address, DianRunHeader } = db.entities('dian');

    await RunLogger.runStep(runId, 'EXTRACT', async () => {
      const run = await SELECT.one.from(DianRunHeader).where({ runId });
      let totalLoaded = 0;

      // ── Extraer documentos FI ────────────────────────
      await s4Client.extractFiDocs(
        {
          bukrs:    run.bukrs,
          gjahr:    run.gjahr,
          dateFrom: run.dateFrom,
          dateTo:   run.dateTo,
          periods:  run.periods,
          mode:     run.extractionMode
        },
        10_000,
        async (docs) => {
          const rows = docs.map(d => ({
            ID:        cds.utils.uuid(),
            bukrs:     d.CompanyCode,
            gjahr:     parseInt(d.FiscalYear),
            belnr:     d.AccountingDocument,
            buzei:     d.LedgerGLLineItem,
            budat:     d.PostingDate,
            bldat:     d.DocumentDate,
            monat:     d.FiscalPeriod,
            hkont:     d.GLAccount,
            lifnr:     d.Supplier,
            kunnr:     d.Customer,
            shkzg:     d.DebitCreditCode,
            dmbtr:     parseFloat(d.AmountInCompanyCodeCurrency ?? 0),
            mwskz:     d.TaxCode,
            koart:     d.AccountType,
            xblnr:     d.DocumentReferenceID,
            bschl:     d.PostingKey,
            runId,
            loadedAt:  new Date(),
            processed: false
          }));

          await INSERT.into(Stg_FI_Doc).entries(rows);
          totalLoaded += rows.length;
          await RunLogger.updateRun(runId, { totalExtracted: totalLoaded });
        }
      );

      // ── Extraer BP únicos ────────────────────────────
      const lifnrs = await SELECT.distinct.from(Stg_FI_Doc)
        .columns('lifnr as id')
        .where({ runId, lifnr: { '!=': null } });

      const kunnrs = await SELECT.distinct.from(Stg_FI_Doc)
        .columns('kunnr as id')
        .where({ runId, kunnr: { '!=': null } });

      const partnerIds = [
        ...lifnrs.map(r => r.id),
        ...kunnrs.map(r => r.id)
      ].filter(Boolean);

      // ── Cargar BP y direcciones ──────────────────────
      if (partnerIds.length) {
        const bps       = await s4Client.extractBusinessPartners(partnerIds);
        const addresses = await s4Client.extractBpAddresses(partnerIds);

        if (bps.length)
          await INSERT.into(Stg_BP).entries(bps.map(bp => ({
            ID:         cds.utils.uuid(),
            partnerId:  bp.BusinessPartner,
            taxNumber1: bp.TaxNumber1,
            taxNumber2: bp.TaxNumber2,
            taxType:    bp.TaxNumberType,
            fullName:   bp.BusinessPartnerFullName,
            searchTerm: bp.SearchTerm1,
            runId,
            loadedAt:   new Date()
          })));

        if (addresses.length)
          await INSERT.into(Stg_Address).entries(addresses.map(a => ({
            ID:          cds.utils.uuid(),
            partnerId:   a.BusinessPartner,
            addressType: a.AddressID,
            street:      a.StreetName,
            city:        a.CityName,
            region:      a.Region,
            postalCode:  a.PostalCode,
            phone:       a.PhoneNumber,
            email:       a.EmailAddress,
            loadedAt:    new Date()
          })));
      }

      return { recordsIn: 0, recordsOut: totalLoaded };

    }, 'EXTRACTING'); // estado RunHeader al terminar
  }
}

module.exports = { ExtractJob };