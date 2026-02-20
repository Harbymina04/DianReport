const cds = require('@sap/cds');
const { createHash } = require('crypto');
const { ExtractJob } = require('./jobs/extract-job');
const { ProcessJob } = require('./jobs/process-job');
const { ValidateJob } = require('./jobs/validate-job');
const { ExportService } = require('./export/export-service');

module.exports = class DianRunService extends cds.ApplicationService {

    async init() {

        const { DianRunHeader, DianRunStepLog } = this.entities;

        // ── createRun ────────────────────────────────────────
        this.on('createRun', async (req) => {
            const { bukrs, gjahr, extractionMode, bpMode,
                dateFrom, dateTo, periods, formatCodes } = req.data;

            if (!bukrs || !gjahr || !dateFrom || !dateTo)
                return req.error(400, 'Faltan parámetros obligatorios');

            if (!formatCodes?.length)
                return req.error(400, 'Debe seleccionar al menos un formato');

            const paramsHash = createHash('sha256')
                .update(`${bukrs}${gjahr}${dateFrom}${dateTo}${periods}${bpMode}`)
                .digest('hex');

            const existing = await SELECT.one.from(DianRunHeader)
                .where({ paramsHash, status: { '!=': 'DONE' }, bukrs, gjahr });

            if (existing)
                return req.error(409, `Ya existe corrida activa: ${existing.runId}`);

            const runId = cds.utils.uuid();
            await INSERT.into(DianRunHeader).entries({
                runId, bukrs, gjahr, extractionMode, bpMode,
                dateFrom, dateTo, periods, paramsHash,
                status: 'CREATED',
                createdBy: req.user.id,
                createdAt: new Date()
            });

            return { runId, status: 'CREATED', message: 'Corrida creada exitosamente' };
        });

        // ── cloneRun ─────────────────────────────────────────
        this.on('cloneRun', async (req) => {
            const { runId } = req.data;
            const original = await SELECT.one.from(DianRunHeader).where({ runId });
            if (!original) return req.error(404, 'Corrida no encontrada');

            const newRunId = cds.utils.uuid();
            await INSERT.into(DianRunHeader).entries({
                ...original,
                runId: newRunId,
                status: 'CREATED',
                clonedFrom: runId,
                totalExtracted: 0,
                totalProcessed: 0,
                totalErrors: 0,
                totalWarnings: 0,
                createdBy: req.user.id,
                createdAt: new Date()
            });

            return { newRunId, message: 'Corrida clonada exitosamente' };
        });

        // ── cancelRun ────────────────────────────────────────
        this.on('cancelRun', async (req) => {
            const { runId } = req.data;
            const run = await SELECT.one.from(DianRunHeader).where({ runId });
            if (!run) return req.error(404, 'Corrida no encontrada');
            if (run.status === 'DONE')
                return req.error(409, 'No se puede cancelar una corrida completada');

            await UPDATE(DianRunHeader).set({ status: 'CANCELLED' }).where({ runId });
            return { success: true, message: 'Corrida cancelada' };
        });

        // ── startExtract ─────────────────────────────────────
        this.on('startExtract', async (req) => {
            const { runId } = req.data;
            await this._validateRunTransition(req, runId, ['CREATED']);

            await UPDATE(DianRunHeader).set({ status: 'EXTRACTING' }).where({ runId });
            const jobId = await ExtractJob.dispatch(runId, req.user.id);

            return { success: true, jobId, message: 'Extracción iniciada' };
        });

        // ── startProcess ─────────────────────────────────────
        this.on('startProcess', async (req) => {
            const { runId } = req.data;
            await this._validateRunTransition(req, runId, ['EXTRACTING']);

            await UPDATE(DianRunHeader).set({ status: 'PROCESSING' }).where({ runId });
            const jobId = await ProcessJob.dispatch(runId, req.user.id);

            return { success: true, jobId, message: 'Procesamiento iniciado' };
        });

        // ── startValidate ────────────────────────────────────
        this.on('startValidate', async (req) => {
            const { runId } = req.data;
            await this._validateRunTransition(req, runId, ['PROCESSING']);

            await UPDATE(DianRunHeader).set({ status: 'VALIDATING' }).where({ runId });
            const jobId = await ValidateJob.dispatch(runId);

            const result = await ValidateJob.waitResult(jobId, 60_000);

            await UPDATE(DianRunHeader).set({
                status: result.errors > 0 ? 'ERROR' : 'DONE',
                totalErrors: result.errors,
                totalWarnings: result.warnings
            }).where({ runId });

            return {
                success: true,
                totalErrors: result.errors,
                totalWarnings: result.warnings,
                message: result.errors > 0
                    ? `Validación con ${result.errors} errores`
                    : 'Validación exitosa'
            };
        });

        this.on('exportXlsx', async (req) => {
            const { runId, formatCode } = req.data;
            await this._checkExportReady(req, runId);

            const buffer = formatCode
                ? await ExportService.generateXlsx(runId, formatCode)
                : await ExportService.generateAllXlsx(runId); // todos los formatos

            await ExportService.markExported(runId, formatCode ?? '*');
            return buffer;
        });

        this.on('exportXml', async (req) => {
            const { runId, formatCode } = req.data;
            await this._checkExportReady(req, runId);

            const buffer = formatCode
                ? await ExportService.generateXml(runId, formatCode)
                : await ExportService.generateAllXml(runId);

            await ExportService.markExported(runId, formatCode ?? '*');
            return buffer;
        });

        // ── getRunStatus ─────────────────────────────────────
        this.on('getRunStatus', async (req) => {
            const { runId } = req.data;
            const run = await SELECT.one.from(DianRunHeader).where({ runId });
            if (!run) return req.error(404, 'Corrida no encontrada');

            const lastStep = await SELECT.one.from(DianRunStepLog)
                .where({ runId }).orderBy({ startedAt: 'desc' });

            const pctMap = {
                CREATED: 0, EXTRACTING: 25, PROCESSING: 50,
                VALIDATING: 75, DONE: 100, ERROR: -1
            };

            return {
                runId,
                status: run.status,
                currentStep: lastStep?.stepName ?? 'NONE',
                pct: pctMap[run.status] ?? 0,
                totalExtracted: run.totalExtracted,
                totalProcessed: run.totalProcessed,
                totalErrors: run.totalErrors,
                totalWarnings: run.totalWarnings,
                lastUpdated: run.modifiedAt
            };
        });

        await super.init();
    }

    // ── Helpers privados ──────────────────────────────────
    async _validateRunTransition(req, runId, allowedFrom) {
        const run = await SELECT.one.from('dian.DianRunHeader').where({ runId });
        if (!run) return req.error(404, 'Corrida no encontrada');
        if (!allowedFrom.includes(run.status))
            return req.error(409,
                `Estado inválido: ${run.status}. Se esperaba: ${allowedFrom.join(' | ')}`
            );
    }

    async _checkExportReady(req, runId) {
        const run = await SELECT.one.from('dian.DianRunHeader').where({ runId });
        if (!run) return req.error(404, 'Corrida no encontrada');
        if (!['DONE', 'ERROR'].includes(run.status))
            return req.error(409, 'La corrida debe estar en estado DONE o ERROR para exportar');
    }
};