const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const crypto = require('crypto');

class Database {
    constructor(dbPath = './ala_models.db') {
        this.db = new sqlite3.Database(dbPath, (err) => {
            if (err) {
                console.error('❌ Error opening database:', err.message);
            } else {
                console.log('✅ Connected to SQLite database');
                this.initialize();
            }
        });
    }

    initialize() {
        // Tabla de modelos registrados
        this.db.run(`
            CREATE TABLE IF NOT EXISTS models (
                model_id TEXT PRIMARY KEY,
                api_key TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                stake_amount REAL DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                created_at INTEGER DEFAULT (strftime('%s', 'now')),
                last_submission INTEGER DEFAULT 0
            )
        `, (err) => {
            if (err) console.error('Error creating models table:', err);
        });

        // Tabla de decisiones históricas
        // Parámetros según ALADynamicFeeHook.sol:
        // - newFee: Fee dinámico (0.003 = 0.3%)
        // - targetBuffer: % objetivo de capital en hook (15 = 15%)
        // - lowerBound: % mínimo antes de rebalance (5 = 5%)
        // - upperBound: % máximo antes de rebalance (25 = 25%)
        this.db.run(`
            CREATE TABLE IF NOT EXISTS decisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                model_id TEXT NOT NULL,
                timestamp INTEGER DEFAULT (strftime('%s', 'now')),
                newFee REAL,
                targetBuffer INTEGER,
                lowerBound INTEGER,
                upperBound INTEGER,
                was_applied INTEGER DEFAULT 0,
                FOREIGN KEY (model_id) REFERENCES models(model_id)
            )
        `, (err) => {
            if (err) console.error('Error creating decisions table:', err);
        });

        // Tabla de estado actual de parámetros
        this.db.run(`
            CREATE TABLE IF NOT EXISTS current_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                newFee REAL DEFAULT 0.003,
                targetBuffer INTEGER DEFAULT 15,
                lowerBound INTEGER DEFAULT 5,
                upperBound INTEGER DEFAULT 25,
                last_updated INTEGER DEFAULT (strftime('%s', 'now')),
                update_count INTEGER DEFAULT 0
            )
        `, (err) => {
            if (err) console.error('Error creating current_state table:', err);
            else {
                // Insertar estado inicial si no existe (defaults del contrato)
                this.db.run(`
                    INSERT OR IGNORE INTO current_state (id, newFee, targetBuffer, lowerBound, upperBound)
                    VALUES (1, 0.003, 15, 5, 25)
                `);
            }
        });
    }

    // Generar API Key única
    generateApiKey() {
        return crypto.randomBytes(32).toString('hex');
    }

    // Registrar nuevo modelo
    registerModel(modelId, name, stakeAmount = 0) {
        return new Promise((resolve, reject) => {
            const apiKey = this.generateApiKey();
            this.db.run(
                `INSERT INTO models (model_id, api_key, name, stake_amount) VALUES (?, ?, ?, ?)`,
                [modelId, apiKey, name, stakeAmount],
                function(err) {
                    if (err) {
                        reject(err);
                    } else {
                        resolve({ modelId, apiKey, name, stakeAmount });
                    }
                }
            );
        });
    }

    // Validar API Key
    validateApiKey(apiKey) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT * FROM models WHERE api_key = ? AND is_active = 1`,
                [apiKey],
                (err, row) => {
                    if (err) {
                        reject(err);
                    } else if (!row) {
                        resolve({ valid: false, model: null });
                    } else {
                        resolve({ valid: true, model: row });
                    }
                }
            );
        });
    }

    // Validar que el modelo tiene stake suficiente
    validateStake(modelId, minimumStake = 0) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT stake_amount FROM models WHERE model_id = ?`,
                [modelId],
                (err, row) => {
                    if (err) {
                        reject(err);
                    } else if (!row) {
                        resolve({ valid: false, stake: 0 });
                    } else {
                        resolve({ 
                            valid: row.stake_amount >= minimumStake, 
                            stake: row.stake_amount 
                        });
                    }
                }
            );
        });
    }

    // Guardar decisión
    saveDecision(modelId, params) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT INTO decisions (model_id, newFee, targetBuffer, lowerBound, upperBound) 
                 VALUES (?, ?, ?, ?, ?)`,
                [modelId, params.newFee, params.targetBuffer, params.lowerBound, params.upperBound],
                function(err) {
                    if (err) {
                        reject(err);
                    } else {
                        resolve(this.lastID);
                    }
                }
            );
        });
    }

    // Obtener decisiones recientes (últimos N minutos)
    getRecentDecisions(minutes = 5) {
        return new Promise((resolve, reject) => {
            const cutoffTime = Math.floor(Date.now() / 1000) - (minutes * 60);
            this.db.all(
                `SELECT d.*, m.name, m.stake_amount 
                 FROM decisions d
                 JOIN models m ON d.model_id = m.model_id
                 WHERE d.timestamp > ? AND m.is_active = 1
                 ORDER BY d.timestamp DESC`,
                [cutoffTime],
                (err, rows) => {
                    if (err) {
                        reject(err);
                    } else {
                        resolve(rows || []);
                    }
                }
            );
        });
    }

    // Obtener estado actual
    getCurrentState() {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT * FROM current_state WHERE id = 1`,
                (err, row) => {
                    if (err) {
                        reject(err);
                    } else {
                        resolve(row);
                    }
                }
            );
        });
    }

    // Actualizar estado actual
    updateCurrentState(params) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE current_state 
                 SET newFee = ?, targetBuffer = ?, lowerBound = ?, upperBound = ?,
                     last_updated = strftime('%s', 'now'),
                     update_count = update_count + 1
                 WHERE id = 1`,
                [params.newFee, params.targetBuffer, params.lowerBound, params.upperBound],
                function(err) {
                    if (err) {
                        reject(err);
                    } else {
                        resolve({ changes: this.changes });
                    }
                }
            );
        });
    }

    // Marcar decisión como aplicada
    markDecisionApplied(decisionId) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE decisions SET was_applied = 1 WHERE id = ?`,
                [decisionId],
                (err) => {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });
    }

    // Actualizar último timestamp de submission
    updateLastSubmission(modelId) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE models SET last_submission = strftime('%s', 'now') WHERE model_id = ?`,
                [modelId],
                (err) => {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });
    }

    // Listar todos los modelos
    listModels() {
        return new Promise((resolve, reject) => {
            this.db.all(
                `SELECT model_id, name, stake_amount, is_active, created_at, last_submission 
                 FROM models ORDER BY stake_amount DESC`,
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });
    }

    close() {
        this.db.close((err) => {
            if (err) {
                console.error('Error closing database:', err.message);
            } else {
                console.log('Database connection closed');
            }
        });
    }
}

module.exports = Database;

