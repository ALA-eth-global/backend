const express = require('express');
const Database = require('./database');
const Validator = require('./validator');
const Aggregator = require('./aggregator');
const HookUpdater = require('./hookUpdater');

/**
 * ALA Router Module
 * Maneja la recepción, validación, agregación y ejecución de decisiones de modelos
 */

class ALARouter {
    constructor(config = {}) {
        this.db = new Database(config.databasePath);
        this.validator = new Validator(config.validator);
        this.aggregator = new Aggregator(config.aggregator);
        
        // Hook updater (opcional, puede no estar configurado en desarrollo)
        this.hookUpdater = config.hookUpdater ? new HookUpdater(config.hookUpdater) : null;

        // Configuración del router
        this.config = {
            minStakeRequired: config.minStakeRequired || 0,
            autoUpdate: config.autoUpdate !== undefined ? config.autoUpdate : true,
            poolId: config.poolId || null, // Pool ID por defecto
            aggregationInterval: config.aggregationInterval || 5000, // 5 segundos
        };

        // Estado
        this.lastAggregation = 0;
        this.pendingUpdate = false;

        console.log('✅ ALA Router initialized');
        console.log('   Auto Update:', this.config.autoUpdate);
        console.log('   Min Stake Required:', this.config.minStakeRequired);
    }

    /**
     * Crea los endpoints de Express
     */
    createRoutes() {
        const router = express.Router();

        // POST /submit-decision - Endpoint principal para recibir decisiones
        router.post('/submit-decision', async (req, res) => {
            try {
                const result = await this.handleDecisionSubmission(req.body, req.headers);
                
                if (result.success) {
                    res.json(result);
                } else {
                    res.status(result.statusCode || 400).json(result);
                }
            } catch (error) {
                console.error('Error handling decision:', error);
                res.status(500).json({
                    success: false,
                    error: 'Internal server error',
                    message: error.message
                });
            }
        });

        // GET /current-state - Obtener estado actual de parámetros
        router.get('/current-state', async (req, res) => {
            try {
                const state = await this.db.getCurrentState();
                const onChainState = this.hookUpdater && this.config.poolId
                    ? await this.hookUpdater.getCurrentParameters(this.config.poolId)
                    : null;

                res.json({
                    success: true,
                    offChain: state,
                    onChain: onChainState
                });
            } catch (error) {
                console.error('Error getting current state:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // GET /models - Listar todos los modelos registrados
        router.get('/models', async (req, res) => {
            try {
                const models = await this.db.listModels();
                res.json({ success: true, models });
            } catch (error) {
                console.error('Error listing models:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // POST /register-model - Registrar un nuevo modelo
        router.post('/register-model', async (req, res) => {
            try {
                const { modelId, name, stakeAmount } = req.body;

                if (!modelId || !name) {
                    return res.status(400).json({
                        success: false,
                        error: 'modelId and name are required'
                    });
                }

                const result = await this.db.registerModel(modelId, name, stakeAmount || 0);
                
                res.json({
                    success: true,
                    message: 'Model registered successfully',
                    model: result
                });
            } catch (error) {
                console.error('Error registering model:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // GET /recent-decisions - Ver decisiones recientes
        router.get('/recent-decisions', async (req, res) => {
            try {
                const minutes = parseInt(req.query.minutes) || 5;
                const decisions = await this.db.getRecentDecisions(minutes);
                
                res.json({
                    success: true,
                    decisions,
                    count: decisions.length
                });
            } catch (error) {
                console.error('Error getting recent decisions:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // POST /trigger-aggregation - Forzar agregación manual
        router.post('/trigger-aggregation', async (req, res) => {
            try {
                const result = await this.performAggregation();
                res.json(result);
            } catch (error) {
                console.error('Error triggering aggregation:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // GET /estimate-gas - Estimar costo de actualización
        router.get('/estimate-gas', async (req, res) => {
            try {
                if (!this.hookUpdater) {
                    return res.status(503).json({
                        success: false,
                        error: 'Hook updater not configured'
                    });
                }

                const state = await this.db.getCurrentState();
                const poolId = req.query.poolId || this.config.poolId;

                if (!poolId) {
                    return res.status(400).json({
                        success: false,
                        error: 'poolId is required'
                    });
                }

                const estimate = await this.hookUpdater.estimateUpdateCost(poolId, state);
                
                res.json({
                    success: true,
                    estimate
                });
            } catch (error) {
                console.error('Error estimating gas:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // GET /get-signed-params - Obtener parámetros actuales firmados para el hook
        // Similar a /api/quote-fee, devuelve hookData listo para enviar al contrato
        router.get('/get-signed-params', async (req, res) => {
            try {
                if (!this.hookUpdater) {
                    return res.status(503).json({
                        success: false,
                        error: 'Hook updater not configured'
                    });
                }

                const poolId = req.query.poolId || this.config.poolId;

                if (!poolId) {
                    return res.status(400).json({
                        success: false,
                        error: 'poolId is required'
                    });
                }

                // Obtener estado actual de parámetros
                const state = await this.db.getCurrentState();

                // Crear y firmar hookData
                const signedUpdate = await this.hookUpdater.createSignedUpdate(poolId, state);

                console.log(`[Router] Signed params for pool ${poolId}`);
                console.log(`   Fee: ${(signedUpdate.params.newFee / 10000).toFixed(4)}%`);
                console.log(`   Target Buffer: ${state.targetBuffer}%`);
                console.log(`   Lower Bound: ${state.lowerBound}%`);
                console.log(`   Upper Bound: ${state.upperBound}%`);

                res.json({
                    success: true,
                    poolId: poolId,
                    parameters: {
                        newFee: signedUpdate.params.newFee,
                        newFeeLabel: `${(signedUpdate.params.newFee / 10000).toFixed(4)}%`,
                        targetBuffer: state.targetBuffer,
                        lowerBound: state.lowerBound,
                        upperBound: state.upperBound
                    },
                    deadline: signedUpdate.deadline,
                    signature: signedUpdate.signature,
                    hookData: signedUpdate.hookData, // Esto es lo que se envía al contrato
                    chainId: signedUpdate.chainId
                });

            } catch (error) {
                console.error('Error signing parameters:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        return router;
    }

    /**
     * Maneja la sumisión de una decisión
     */
    async handleDecisionSubmission(body, headers) {
        // 1. Validar API Key
        const apiKey = headers['x-api-key'] || body.apiKey;
        
        if (!apiKey) {
            return {
                success: false,
                statusCode: 401,
                error: 'API key required',
                message: 'Provide API key in X-API-Key header or apiKey field'
            };
        }

        const authResult = await this.db.validateApiKey(apiKey);
        
        if (!authResult.valid) {
            return {
                success: false,
                statusCode: 401,
                error: 'Invalid API key'
            };
        }

        const model = authResult.model;

        // 2. Validar Stake
        if (model.stake_amount < this.config.minStakeRequired) {
            return {
                success: false,
                statusCode: 403,
                error: 'Insufficient stake',
                required: this.config.minStakeRequired,
                current: model.stake_amount
            };
        }

        // 3. Validar Rate Limit
        const rateLimitResult = this.validator.validateRateLimit(model.last_submission * 1000);
        
        if (!rateLimitResult.valid) {
            return {
                success: false,
                statusCode: 429,
                error: rateLimitResult.error,
                waitTime: rateLimitResult.waitTime
            };
        }

        // 4. Validar Decisión
        // Parámetros según struct FeeData del hook ALADynamicFeeHook.sol:
        // - newFee: Fee dinámico en decimal (se convierte a pips)
        // - targetBuffer: % objetivo de capital en el hook (resto en vault)
        // - lowerBound: % mínimo antes de retirar del vault
        // - upperBound: % máximo antes de depositar en vault
        //
        // NOTA: El parámetro "delta" para modificar precio efectivo NO está implementado
        // en el hook actual. Solo se usa newFee para controlar el fee del pool.
        const decision = {
            newFee: body.newFee,
            targetBuffer: body.targetBuffer,
            lowerBound: body.lowerBound,
            upperBound: body.upperBound
        };

        const validationResult = this.validator.validateDecision(decision);

        if (!validationResult.valid) {
            return {
                success: false,
                statusCode: 400,
                error: 'Invalid decision parameters',
                errors: validationResult.errors,
                warnings: validationResult.warnings
            };
        }

        // 5. Guardar Decisión
        const decisionId = await this.db.saveDecision(model.model_id, validationResult.sanitized);
        await this.db.updateLastSubmission(model.model_id);

        // 6. Calcular métricas
        const riskScore = this.validator.calculateRiskScore(validationResult.sanitized);

        console.log(`📥 Decision received from ${model.name} (${model.model_id})`);
        console.log(`   Fee: ${(validationResult.sanitized.newFee * 100).toFixed(4)}%`);
        console.log(`   Target Buffer: ${validationResult.sanitized.targetBuffer}%`);
        console.log(`   Range: ${validationResult.sanitized.lowerBound}% - ${validationResult.sanitized.upperBound}%`);
        console.log(`   Risk Score: ${(riskScore * 100).toFixed(1)}%`);

        if (validationResult.warnings.length > 0) {
            console.log(`   ⚠️  Warnings:`, validationResult.warnings);
        }

        // 7. Trigger agregación si es automático
        let aggregationResult = null;
        if (this.config.autoUpdate) {
            const now = Date.now();
            if (now - this.lastAggregation >= this.config.aggregationInterval) {
                aggregationResult = await this.performAggregation();
                this.lastAggregation = now;
            }
        }

        return {
            success: true,
            message: 'Decision accepted',
            decisionId,
            model: {
                id: model.model_id,
                name: model.name,
                stake: model.stake_amount
            },
            sanitized: validationResult.sanitized,
            riskScore,
            warnings: validationResult.warnings,
            aggregation: aggregationResult
        };
    }

    /**
     * Realiza la agregación de decisiones y actualiza el hook si es necesario
     */
    async performAggregation() {
        try {
            console.log('🔄 Performing aggregation...');

            // 1. Obtener decisiones recientes
            const recentDecisions = await this.db.getRecentDecisions(1); // último minuto

            if (recentDecisions.length === 0) {
                return {
                    success: false,
                    message: 'No recent decisions to aggregate'
                };
            }

            // 2. Obtener estado actual
            const currentState = await this.db.getCurrentState();

            // 3. Agregar decisiones
            const aggregationResult = this.aggregator.aggregate(recentDecisions, currentState);

            if (!aggregationResult.success) {
                return aggregationResult;
            }

            console.log(`   Aggregated ${aggregationResult.metadata.numModels} model(s)`);
            console.log(`   Total Stake: ${aggregationResult.metadata.totalStake}`);

            // 4. Calcular consenso
            const consensus = this.aggregator.calculateConsensus(recentDecisions);
            console.log(`   Consensus: ${(consensus.consensus * 100).toFixed(1)}%`);

            // 5. Detectar outliers
            const outliers = this.aggregator.detectOutliers(recentDecisions);
            if (outliers.length > 0) {
                console.log(`   ⚠️  Detected ${outliers.length} outlier(s)`);
            }

            // 6. Si debe actualizar, proceder
            if (!aggregationResult.shouldUpdate) {
                console.log('   ℹ️  No significant change detected, skipping update');
                return {
                    success: true,
                    message: 'Aggregation complete, no update needed',
                    aggregated: aggregationResult.aggregated,
                    currentState,
                    consensus,
                    outliers
                };
            }

            // 7. Actualizar estado en DB
            await this.db.updateCurrentState(aggregationResult.aggregated);
            console.log('   ✅ Database state updated');

            // 8. Actualizar hook on-chain si está configurado
            let hookUpdateResult = null;
            if (this.hookUpdater && this.config.poolId && this.config.autoUpdate) {
                console.log('   🔗 Updating on-chain hook...');
                hookUpdateResult = await this.hookUpdater.updateHook(
                    this.config.poolId,
                    aggregationResult.aggregated
                );

                if (hookUpdateResult.success) {
                    console.log('   ✅ Hook updated on-chain');
                    console.log('   TX Hash:', hookUpdateResult.txHash);
                } else {
                    console.log('   ❌ Failed to update hook:', hookUpdateResult.error);
                }
            }

            return {
                success: true,
                message: 'Aggregation and update complete',
                aggregated: aggregationResult.aggregated,
                previousState: currentState,
                consensus,
                outliers,
                metadata: aggregationResult.metadata,
                hookUpdate: hookUpdateResult
            };

        } catch (error) {
            console.error('❌ Error performing aggregation:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Cierra las conexiones
     */
    close() {
        this.db.close();
    }
}

module.exports = ALARouter;

