/**
 * Script para enviar una decisión de prueba al router
 */

const axios = require('axios');

// Configuración
const API_URL = process.env.API_URL || 'http://localhost:3000';
const API_KEY = process.argv[2];

async function sendTestDecision() {
    if (!API_KEY) {
        console.error('❌ Error: API key is required');
        console.log('Usage: node test-decision.js YOUR_API_KEY');
        console.log('\nTo get an API key, first run: node setup-test-models.js');
        process.exit(1);
    }

    console.log('🧪 Sending test decision to ALA Router...\n');

    // Generar decisión de prueba con variación aleatoria
    // Basado en los defaults del contrato: DEFAULT_BUFFER=15, DEFAULT_LOWER=5, DEFAULT_UPPER=25
    const baseDecision = {
        newFee: 0.003,          // 0.3%
        targetBuffer: 15,       // 15%
        lowerBound: 5,          // 5%
        upperBound: 25          // 25%
    };

    const testDecision = {
        newFee: baseDecision.newFee * (0.9 + Math.random() * 0.2), // ±10%
        targetBuffer: Math.round(baseDecision.targetBuffer + (Math.random() - 0.5) * 6), // ±3
        lowerBound: Math.round(baseDecision.lowerBound + (Math.random() - 0.5) * 4), // ±2
        upperBound: Math.round(baseDecision.upperBound + (Math.random() - 0.5) * 6) // ±3
    };

    // Asegurar que lowerBound < targetBuffer < upperBound
    testDecision.lowerBound = Math.max(0, Math.min(testDecision.lowerBound, testDecision.targetBuffer - 2));
    testDecision.upperBound = Math.max(testDecision.targetBuffer + 2, testDecision.upperBound);

    console.log('📤 Decision parameters:');
    console.log(`   New Fee: ${(testDecision.newFee * 100).toFixed(4)}%`);
    console.log(`   Target Buffer: ${testDecision.targetBuffer}%`);
    console.log(`   Lower Bound: ${testDecision.lowerBound}%`);
    console.log(`   Upper Bound: ${testDecision.upperBound}%`);
    console.log('');

    try {
        const response = await axios.post(
            `${API_URL}/api/ala/submit-decision`,
            testDecision,
            {
                headers: {
                    'Content-Type': 'application/json',
                    'X-API-Key': API_KEY
                }
            }
        );

        if (response.data.success) {
            console.log('✅ Decision accepted!\n');
            console.log('📊 Response:');
            console.log(`   Decision ID: ${response.data.decisionId}`);
            console.log(`   Model: ${response.data.model.name} (${response.data.model.id})`);
            console.log(`   Stake: $${response.data.model.stake}`);
            console.log(`   Risk Score: ${(response.data.riskScore * 100).toFixed(1)}%`);

            if (response.data.warnings && response.data.warnings.length > 0) {
                console.log('\n⚠️  Warnings:');
                response.data.warnings.forEach(warning => {
                    console.log(`   - ${warning}`);
                });
            }

            if (response.data.aggregation) {
                console.log('\n🔄 Aggregation:');
                if (response.data.aggregation.success) {
                    console.log(`   ✓ Aggregated ${response.data.aggregation.metadata.numModels} model(s)`);
                    console.log(`   ✓ Total Stake: $${response.data.aggregation.metadata.totalStake}`);
                    console.log(`   ✓ Consensus: ${(response.data.aggregation.consensus.consensus * 100).toFixed(1)}%`);
                    
                    if (response.data.aggregation.shouldUpdate) {
                        console.log(`   ✓ Parameters updated`);
                    } else {
                        console.log(`   ℹ️  No significant change, update skipped`);
                    }

                    if (response.data.aggregation.hookUpdate) {
                        if (response.data.aggregation.hookUpdate.success) {
                            console.log(`   ✓ Hook updated on-chain`);
                            console.log(`   TX: ${response.data.aggregation.hookUpdate.txHash}`);
                        } else {
                            console.log(`   ✗ Hook update failed: ${response.data.aggregation.hookUpdate.error}`);
                        }
                    }
                } else {
                    console.log(`   ✗ ${response.data.aggregation.message}`);
                }
            }
        } else {
            console.log('❌ Decision rejected!\n');
            console.log('Error:', response.data.error);
            if (response.data.errors) {
                response.data.errors.forEach(error => {
                    console.log(`   - ${error}`);
                });
            }
        }

    } catch (error) {
        console.error('❌ Error sending decision:');
        
        if (error.response) {
            console.error(`   Status: ${error.response.status}`);
            console.error(`   Error: ${error.response.data.error || error.response.data.message}`);
            
            if (error.response.data.errors) {
                console.error('   Details:');
                error.response.data.errors.forEach(err => {
                    console.error(`     - ${err}`);
                });
            }
        } else if (error.request) {
            console.error('   No response from server. Is the server running?');
            console.error(`   Try: npm start`);
        } else {
            console.error('   ', error.message);
        }
    }
}

// Ejecutar
sendTestDecision();
