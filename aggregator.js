/**
 * Decision Aggregator Module
 * Agrega decisiones de múltiples modelos en una decisión final
 */

class Aggregator {
    constructor(config = {}) {
        this.config = {
            // Método de agregación: 'weighted_average', 'median', 'stake_weighted'
            method: config.method || 'stake_weighted',
            
            // Mínimo número de modelos para tomar decisión
            minModels: config.minModels || 1,
            
            // Ventana de tiempo para considerar decisiones (segundos)
            timeWindow: config.timeWindow || 60,
            
            // Umbral de cambio mínimo para actualizar parámetros (evitar cambios triviales)
            minChangeThreshold: {
                newFee: config.minFeeChange || 0.0001,          // 0.01%
                targetBuffer: config.minBufferChange || 1,       // 1%
                lowerBound: config.minLowerChange || 1,          // 1%
                upperBound: config.minUpperChange || 1           // 1%
            },
            
            // Peso por defecto si no hay stake
            defaultWeight: config.defaultWeight || 1.0
        };
    }

    /**
     * Agrega múltiples decisiones en una decisión final
     */
    aggregate(decisions, currentState) {
        if (!decisions || decisions.length === 0) {
            return {
                success: false,
                message: 'No decisions to aggregate',
                aggregated: null
            };
        }

        if (decisions.length < this.config.minModels) {
            return {
                success: false,
                message: `Insufficient models: ${decisions.length} < ${this.config.minModels}`,
                aggregated: null
            };
        }

        // Filtrar decisiones dentro de la ventana de tiempo
        const now = Math.floor(Date.now() / 1000);
        const validDecisions = decisions.filter(d => {
            const age = now - d.timestamp;
            return age <= this.config.timeWindow;
        });

        if (validDecisions.length === 0) {
            return {
                success: false,
                message: 'All decisions are too old',
                aggregated: null
            };
        }

        // Agregar según el método configurado
        let aggregated;
        switch (this.config.method) {
            case 'weighted_average':
                aggregated = this.weightedAverage(validDecisions);
                break;
            case 'median':
                aggregated = this.median(validDecisions);
                break;
            case 'stake_weighted':
                aggregated = this.stakeWeighted(validDecisions);
                break;
            default:
                aggregated = this.stakeWeighted(validDecisions);
        }

        // Verificar si el cambio es significativo
        const shouldUpdate = this.shouldUpdateParameters(currentState, aggregated);

        return {
            success: true,
            shouldUpdate,
            aggregated,
            metadata: {
                method: this.config.method,
                numModels: validDecisions.length,
                totalStake: validDecisions.reduce((sum, d) => sum + (d.stake_amount || 0), 0)
            }
        };
    }

    /**
     * Agregación por promedio ponderado (pesos iguales)
     */
    weightedAverage(decisions) {
        const n = decisions.length;
        const sum = decisions.reduce((acc, d) => {
            return {
                newFee: acc.newFee + d.newFee,
                targetBuffer: acc.targetBuffer + d.targetBuffer,
                lowerBound: acc.lowerBound + d.lowerBound,
                upperBound: acc.upperBound + d.upperBound
            };
        }, { newFee: 0, targetBuffer: 0, lowerBound: 0, upperBound: 0 });

        return {
            newFee: sum.newFee / n,
            targetBuffer: Math.round(sum.targetBuffer / n),
            lowerBound: Math.round(sum.lowerBound / n),
            upperBound: Math.round(sum.upperBound / n)
        };
    }

    /**
     * Agregación por mediana (más robusta a outliers)
     */
    median(decisions) {
        const getMedian = (values) => {
            const sorted = [...values].sort((a, b) => a - b);
            const mid = Math.floor(sorted.length / 2);
            return sorted.length % 2 === 0
                ? (sorted[mid - 1] + sorted[mid]) / 2
                : sorted[mid];
        };

        return {
            newFee: getMedian(decisions.map(d => d.newFee)),
            targetBuffer: Math.round(getMedian(decisions.map(d => d.targetBuffer))),
            lowerBound: Math.round(getMedian(decisions.map(d => d.lowerBound))),
            upperBound: Math.round(getMedian(decisions.map(d => d.upperBound)))
        };
    }

    /**
     * Agregación ponderada por stake (modelos con más stake tienen más peso)
     */
    stakeWeighted(decisions) {
        // Calcular peso de cada decisión basado en stake
        const weights = decisions.map(d => {
            const stake = d.stake_amount || 0;
            return stake > 0 ? stake : this.config.defaultWeight;
        });

        const totalWeight = weights.reduce((sum, w) => sum + w, 0);

        if (totalWeight === 0) {
            // Fallback a promedio simple si no hay stakes
            return this.weightedAverage(decisions);
        }

        // Normalizar pesos
        const normalizedWeights = weights.map(w => w / totalWeight);

        // Calcular promedio ponderado
        const aggregated = {
            newFee: 0,
            targetBuffer: 0,
            lowerBound: 0,
            upperBound: 0
        };

        decisions.forEach((d, i) => {
            aggregated.newFee += d.newFee * normalizedWeights[i];
            aggregated.targetBuffer += d.targetBuffer * normalizedWeights[i];
            aggregated.lowerBound += d.lowerBound * normalizedWeights[i];
            aggregated.upperBound += d.upperBound * normalizedWeights[i];
        });

        // Redondear valores enteros
        aggregated.targetBuffer = Math.round(aggregated.targetBuffer);
        aggregated.lowerBound = Math.round(aggregated.lowerBound);
        aggregated.upperBound = Math.round(aggregated.upperBound);

        return aggregated;
    }

    /**
     * Determina si los parámetros deben actualizarse
     */
    shouldUpdateParameters(currentState, newParams) {
        if (!currentState) return true;

        // Verificar cada parámetro contra su umbral de cambio mínimo
        const changes = {
            dynamic_fee: Math.abs(newParams.dynamic_fee - currentState.dynamic_fee),
            delta: Math.abs(newParams.delta - currentState.delta),
            buffer: Math.abs(newParams.buffer - currentState.buffer),
            threshold: Math.abs(newParams.threshold - currentState.threshold)
        };

        // Si al menos un parámetro cambió significativamente, actualizar
        for (const [param, change] of Object.entries(changes)) {
            if (change >= this.config.minChangeThreshold[param]) {
                return true;
            }
        }

        return false;
    }

    /**
     * Calcula métricas de consenso entre modelos
     */
    calculateConsensus(decisions) {
        if (decisions.length < 2) {
            return { consensus: 1.0, variance: {} };
        }

        const params = ['newFee', 'targetBuffer', 'lowerBound', 'upperBound'];
        const variance = {};

        params.forEach(param => {
            const values = decisions.map(d => d[param]);
            const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
            const squaredDiffs = values.map(v => Math.pow(v - mean, 2));
            const avgSquaredDiff = squaredDiffs.reduce((sum, v) => sum + v, 0) / values.length;
            const stdDev = Math.sqrt(avgSquaredDiff);
            
            // Coeficiente de variación (CV) normalizado
            variance[param] = mean !== 0 ? stdDev / Math.abs(mean) : 0;
        });

        // Consenso global (1 = consenso perfecto, 0 = máxima dispersión)
        const avgVariance = Object.values(variance).reduce((sum, v) => sum + v, 0) / params.length;
        const consensus = Math.max(0, 1 - avgVariance);

        return { consensus, variance };
    }

    /**
     * Detecta outliers entre las decisiones
     */
    detectOutliers(decisions) {
        if (decisions.length < 3) return [];

        const outliers = [];
        const params = ['newFee', 'targetBuffer', 'lowerBound', 'upperBound'];

        params.forEach(param => {
            const values = decisions.map((d, i) => ({ value: d[param], index: i }));
            const sorted = [...values].sort((a, b) => a.value - b.value);
            
            // Método IQR (Interquartile Range)
            const q1Index = Math.floor(sorted.length * 0.25);
            const q3Index = Math.floor(sorted.length * 0.75);
            const q1 = sorted[q1Index].value;
            const q3 = sorted[q3Index].value;
            const iqr = q3 - q1;
            
            const lowerBoundIQR = q1 - 1.5 * iqr;
            const upperBoundIQR = q3 + 1.5 * iqr;

            values.forEach(({ value, index }) => {
                if (value < lowerBoundIQR || value > upperBoundIQR) {
                    outliers.push({
                        modelId: decisions[index].model_id,
                        param,
                        value,
                        bounds: { lower: lowerBoundIQR, upper: upperBoundIQR }
                    });
                }
            });
        });

        return outliers;
    }
}

module.exports = Aggregator;

