/**
 * Script para inicializar modelos de prueba en la base de datos
 */

const Database = require('./database');

async function setupTestModels() {
    console.log('🔧 Setting up test models...\n');
    
    const db = new Database('./ala_models.db');

    try {
        // Esperar a que la base de datos se inicialice
        await new Promise(resolve => setTimeout(resolve, 500));

        // Registrar modelos de prueba
        const testModels = [
            {
                modelId: 'lstm_volatility_v1',
                name: 'LSTM Volatility Predictor',
                stakeAmount: 1000
            },
            {
                modelId: 'transformer_price_v1',
                name: 'Transformer Price Predictor',
                stakeAmount: 2500
            },
            {
                modelId: 'gbm_volume_v1',
                name: 'GBM Volume Analyzer',
                stakeAmount: 500
            },
            {
                modelId: 'ensemble_v1',
                name: 'Ensemble Model',
                stakeAmount: 3000
            }
        ];

        console.log(`Registering ${testModels.length} test models...\n`);

        for (const model of testModels) {
            try {
                const result = await db.registerModel(
                    model.modelId,
                    model.name,
                    model.stakeAmount
                );

                console.log(`✅ ${model.name}`);
                console.log(`   Model ID: ${result.modelId}`);
                console.log(`   API Key: ${result.apiKey}`);
                console.log(`   Stake: $${result.stakeAmount}`);
                console.log('');

            } catch (error) {
                if (error.message.includes('UNIQUE constraint failed')) {
                    console.log(`⚠️  ${model.name} already exists, skipping...`);
                } else {
                    console.error(`❌ Error registering ${model.name}:`, error.message);
                }
            }
        }

        // Listar todos los modelos
        console.log('\n📋 All registered models:');
        const allModels = await db.listModels();
        
        console.log('\n┌─────────────────────────────┬────────────────────────┬───────────┬────────────┐');
        console.log('│ Model ID                    │ Name                   │ Stake     │ Active     │');
        console.log('├─────────────────────────────┼────────────────────────┼───────────┼────────────┤');
        
        allModels.forEach(model => {
            const id = model.model_id.padEnd(27);
            const name = model.name.substring(0, 22).padEnd(22);
            const stake = `$${model.stake_amount}`.padEnd(9);
            const active = model.is_active ? '✓' : '✗';
            console.log(`│ ${id} │ ${name} │ ${stake} │ ${active.padEnd(10)} │`);
        });
        
        console.log('└─────────────────────────────┴────────────────────────┴───────────┴────────────┘\n');

        console.log('✅ Test models setup complete!');
        console.log('\n💡 To use these models, copy the API keys from above and use them in your requests.');
        console.log('   Example:');
        console.log('   curl -X POST http://localhost:3000/api/ala/submit-decision \\');
        console.log('     -H "Content-Type: application/json" \\');
        console.log('     -H "X-API-Key: YOUR_API_KEY_HERE" \\');
        console.log('     -d \'{"dynamic_fee": 0.003, "delta": 1.0, "buffer": 0.5, "threshold": 100}\'');

    } catch (error) {
        console.error('❌ Error setting up test models:', error);
    } finally {
        db.close();
    }
}

// Ejecutar si se llama directamente
if (require.main === module) {
    setupTestModels();
}

module.exports = setupTestModels;

