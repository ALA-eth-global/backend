/**
 * Validator Module
 * Valida que los parámetros de control enviados por los modelos estén dentro de rangos seguros
 */

class Validator {
    constructor(config = {}) {
        // Rangos permitidos para cada parámetro (según el contrato ALADynamicFeeHook.sol)
        // 
        // NOTA: En el framework matemático de ALA se definieron originalmente los parámetros:
        // - dynamic_fee, delta, buffer, threshold
        // 
        // En la implementación actual del hook de Solidity se usan:
        // - newFee (equivalente a dynamic_fee)
        // - targetBuffer, lowerBound, upperBound (para control de rehypothecation)
        // 
        // Los parámetros "delta" y "threshold" del framework NO están implementados en el hook.
        this.ranges = {
            newFee: {
                min: config.minFee || 0.0001,      // 0.01% mínimo
                max: config.maxFee || 0.05,        // 5% máximo
                default: 0.003                      // 0.3% default
            },
            targetBuffer: {
                min: config.minTargetBuffer || 5,  // 5% mínimo
                max: config.maxTargetBuffer || 95, // 95% máximo
                default: 15                         // 15% default (del contrato)
            },
            lowerBound: {
                min: config.minLowerBound || 0,    // 0% mínimo
                max: config.maxLowerBound || 50,   // 50% máximo
                default: 5                          // 5% default (del contrato)
            },
            upperBound: {
                min: config.minUpperBound || 10,   // 10% mínimo
                max: config.maxUpperBound || 100,  // 100% máximo
                default: 25                         // 25% default (del contrato)
            }
        };

        // Límites de rate limiting
        this.rateLimits = {
            maxSubmissionsPerMinute: config.maxSubmissionsPerMinute || 10,
            minTimeBetweenSubmissions: config.minTimeBetweenSubmissions || 1000 // 1 segundo
        };
    }

    /**
     * Valida una decisión completa de un modelo
     */
    validateDecision(decision) {
        const errors = [];
        const warnings = [];

        // Validar que todos los parámetros requeridos estén presentes
        const requiredParams = ['newFee', 'targetBuffer', 'lowerBound', 'upperBound'];
        for (const param of requiredParams) {
            if (decision[param] === undefined || decision[param] === null) {
                errors.push(`Missing required parameter: ${param}`);
            }
        }

        if (errors.length > 0) {
            return { valid: false, errors, warnings, sanitized: null };
        }

        // Sanitizar y validar cada parámetro
        const sanitized = {};

        // Validar newFee
        const feeValidation = this.validateParameter(
            'newFee', 
            decision.newFee, 
            this.ranges.newFee
        );
        if (!feeValidation.valid) {
            errors.push(...feeValidation.errors);
        }
        sanitized.newFee = feeValidation.value;
        warnings.push(...feeValidation.warnings);

        // Validar targetBuffer
        const bufferValidation = this.validateParameter(
            'targetBuffer', 
            decision.targetBuffer, 
            this.ranges.targetBuffer
        );
        if (!bufferValidation.valid) {
            errors.push(...bufferValidation.errors);
        }
        sanitized.targetBuffer = Math.round(bufferValidation.value); // uint8
        warnings.push(...bufferValidation.warnings);

        // Validar lowerBound
        const lowerValidation = this.validateParameter(
            'lowerBound', 
            decision.lowerBound, 
            this.ranges.lowerBound
        );
        if (!lowerValidation.valid) {
            errors.push(...lowerValidation.errors);
        }
        sanitized.lowerBound = Math.round(lowerValidation.value); // uint8
        warnings.push(...lowerValidation.warnings);

        // Validar upperBound
        const upperValidation = this.validateParameter(
            'upperBound', 
            decision.upperBound, 
            this.ranges.upperBound
        );
        if (!upperValidation.valid) {
            errors.push(...upperValidation.errors);
        }
        sanitized.upperBound = Math.round(upperValidation.value); // uint8
        warnings.push(...upperValidation.warnings);

        // Validaciones cruzadas
        const crossValidation = this.validateCrossConstraints(sanitized);
        if (!crossValidation.valid) {
            errors.push(...crossValidation.errors);
        }
        warnings.push(...crossValidation.warnings);

        return {
            valid: errors.length === 0,
            errors,
            warnings,
            sanitized: errors.length === 0 ? sanitized : null
        };
    }

    /**
     * Valida un parámetro individual
     */
    validateParameter(name, value, range) {
        const errors = [];
        const warnings = [];
        let sanitizedValue = value;

        // Verificar que sea un número
        if (typeof value !== 'number' || isNaN(value) || !isFinite(value)) {
            errors.push(`${name} must be a valid number`);
            return { valid: false, value: range.default, errors, warnings };
        }

        // Verificar rango
        if (value < range.min) {
            warnings.push(`${name} ${value} is below minimum ${range.min}, clamping to minimum`);
            sanitizedValue = range.min;
        } else if (value > range.max) {
            warnings.push(`${name} ${value} is above maximum ${range.max}, clamping to maximum`);
            sanitizedValue = range.max;
        }

        // Advertencia si está muy lejos del default
        const deviation = Math.abs(value - range.default) / range.default;
        if (deviation > 0.5) {
            warnings.push(`${name} deviates significantly from default (${(deviation * 100).toFixed(1)}%)`);
        }

        return {
            valid: errors.length === 0,
            value: sanitizedValue,
            errors,
            warnings
        };
    }

    /**
     * Valida restricciones entre parámetros
     */
    validateCrossConstraints(params) {
        const errors = [];
        const warnings = [];

        // lowerBound debe ser menor que targetBuffer
        if (params.lowerBound >= params.targetBuffer) {
            errors.push(
                `lowerBound (${params.lowerBound}%) must be less than targetBuffer (${params.targetBuffer}%)`
            );
        }

        // targetBuffer debe ser menor que upperBound
        if (params.targetBuffer >= params.upperBound) {
            errors.push(
                `targetBuffer (${params.targetBuffer}%) must be less than upperBound (${params.upperBound}%)`
            );
        }

        // lowerBound debe ser menor que upperBound
        if (params.lowerBound >= params.upperBound) {
            errors.push(
                `lowerBound (${params.lowerBound}%) must be less than upperBound (${params.upperBound}%)`
            );
        }

        // Si targetBuffer es muy bajo, advertir sobre riesgo de liquidación en farming
        if (params.targetBuffer < 10) {
            warnings.push(
                `Low targetBuffer (${params.targetBuffer}%) increases rehypothecation risk. ` +
                `Most capital will be in vault.`
            );
        }

        // Si el rango es muy estrecho, habrá rebalances frecuentes
        const range = params.upperBound - params.lowerBound;
        if (range < 10) {
            warnings.push(
                `Narrow rebalance range (${range}%) may trigger frequent rebalances and high gas costs`
            );
        }

        // Si fee es muy alto, advertir
        if (params.newFee > 0.01) {
            warnings.push(
                `High fee (${(params.newFee * 100).toFixed(3)}%) may result in poor routing probability`
            );
        }

        return { valid: errors.length === 0, errors, warnings };
    }

    /**
     * Valida que el modelo no esté haciendo spam
     */
    validateRateLimit(lastSubmissionTimestamp) {
        const now = Date.now();
        const timeSinceLastSubmission = now - lastSubmissionTimestamp;

        if (timeSinceLastSubmission < this.rateLimits.minTimeBetweenSubmissions) {
            return {
                valid: false,
                error: `Rate limit exceeded. Minimum ${this.rateLimits.minTimeBetweenSubmissions}ms between submissions`,
                waitTime: this.rateLimits.minTimeBetweenSubmissions - timeSinceLastSubmission
            };
        }

        return { valid: true };
    }

    /**
     * Calcula una métrica de "riesgo" de la decisión
     */
    calculateRiskScore(params) {
        let risk = 0;

        // Riesgo por fee alta
        const feeRisk = (params.newFee - this.ranges.newFee.default) / 
                       this.ranges.newFee.default;
        risk += Math.abs(feeRisk) * 0.4;

        // Riesgo por buffer bajo (más capital en farming)
        const bufferRisk = (this.ranges.targetBuffer.default - params.targetBuffer) / 
                          this.ranges.targetBuffer.default;
        risk += Math.max(0, bufferRisk) * 0.3;

        // Riesgo por rango estrecho (más rebalances)
        const range = params.upperBound - params.lowerBound;
        const idealRange = 20; // 20% es un rango razonable
        const rangeRisk = Math.abs(range - idealRange) / idealRange;
        risk += rangeRisk * 0.3;

        return Math.min(1.0, Math.max(0, risk));
    }
}

module.exports = Validator;

