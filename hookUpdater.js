const { ethers } = require('ethers');

/**
 * Hook Updater Module
 * Maneja la actualización de parámetros en el hook de Uniswap V4
 */

class HookUpdater {
    constructor(config) {
        this.privateKey = config.privateKey;
        this.rpcUrl = config.rpcUrl || 'http://localhost:8545';
        this.hookAddress = config.hookAddress;
        this.hookABI = config.hookABI || this.getDefaultABI();
        
        // Inicializar wallet y provider
        this.provider = new ethers.JsonRpcProvider(this.rpcUrl);
        this.wallet = new ethers.Wallet(this.privateKey, this.provider);
        
        // Inicializar contrato
        if (this.hookAddress) {
            this.contract = new ethers.Contract(
                this.hookAddress,
                this.hookABI,
                this.wallet
            );
        }

        console.log('✅ HookUpdater initialized');
        console.log('🔑 Signer Address:', this.wallet.address);
    }

    /**
     * ABI por defecto para el hook
     * El hook debe tener una función que reciba poolId y hookData (bytes)
     */
    getDefaultABI() {
        return [
            // Función para actualizar parámetros del hook con datos firmados
            // Similar a como funciona el hook de fees dinámicos
            {
                "name": "updateParameters",
                "type": "function",
                "stateMutability": "nonpayable",
                "inputs": [
                    { "name": "poolId", "type": "bytes32" },
                    { "name": "hookData", "type": "bytes" }
                ],
                "outputs": []
            },
            // Función alternativa si el hook acepta parámetros directos (sin firma)
            {
                "name": "updateParametersDirect",
                "type": "function",
                "stateMutability": "nonpayable",
                "inputs": [
                    { "name": "poolId", "type": "bytes32" },
                    { "name": "newFee", "type": "uint24" },
                    { "name": "targetBuffer", "type": "uint8" },
                    { "name": "lowerBound", "type": "uint8" },
                    { "name": "upperBound", "type": "uint8" }
                ],
                "outputs": []
            },
            // Función para obtener parámetros actuales
            {
                "name": "getParameters",
                "type": "function",
                "stateMutability": "view",
                "inputs": [
                    { "name": "poolId", "type": "bytes32" }
                ],
                "outputs": [
                    { "name": "newFee", "type": "uint24" },
                    { "name": "targetBuffer", "type": "uint8" },
                    { "name": "lowerBound", "type": "uint8" },
                    { "name": "upperBound", "type": "uint8" }
                ]
            }
        ];
    }

    /**
     * Convierte parámetros de formato decimal a formato on-chain
     * Coincide con la struct FeeData del hook ALADynamicFeeHook.sol:
     * 
     * struct FeeData {
     *     uint24 newFee;          // Fee dinámico en pips (1 pip = 0.0001%)
     *     uint8 targetBuffer;     // % objetivo de capital en hook vs vault
     *     uint8 lowerBound;       // % mínimo para trigger rebalance (withdraw from vault)
     *     uint8 upperBound;       // % máximo para trigger rebalance (deposit to vault)
     *     uint256 deadline;       // Timestamp de expiración
     *     bytes signature;        // Firma ECDSA del TRUSTED_SIGNER
     * }
     * 
     * NOTA: Los parámetros "delta" (modificación de precio) y "threshold" (monto mínimo USD)
     * del framework teórico NO están implementados en el hook actual de Solidity.
     */
    encodeParameters(params) {
        // newFee: de decimal (0.003) a pips (uint24)
        // En Uniswap, 1 pip = 0.0001% = 0.000001
        // Entonces 0.3% = 3000 pips
        const newFee = Math.round(params.newFee * 1000000);
        
        // targetBuffer: porcentaje como uint8 (15 = 15%)
        const targetBuffer = Math.round(params.targetBuffer);
        
        // lowerBound: porcentaje como uint8 (5 = 5%)
        const lowerBound = Math.round(params.lowerBound);
        
        // upperBound: porcentaje como uint8 (25 = 25%)
        const upperBound = Math.round(params.upperBound);

        return {
            newFee,
            targetBuffer,
            lowerBound,
            upperBound
        };
    }

    /**
     * Crea y firma un mensaje para actualizar el hook
     * Coincide EXACTAMENTE con el contrato ALADynamicFeeHook.sol
     */
    async createSignedUpdate(poolId, params) {
        const encoded = this.encodeParameters(params);
        const deadline = Math.floor(Date.now() / 1000) + 300; // Expira en 5 minutos
        const chainId = (await this.provider.getNetwork()).chainId;

        // Construir el mensaje a firmar (EIP-191)
        // Debe coincidir EXACTAMENTE con el abi.encodePacked de Solidity:
        // keccak256(abi.encodePacked(poolId, newFee, targetBuffer, lowerBound, upperBound, deadline, chainId))
        const messageHash = ethers.solidityPackedKeccak256(
            ["bytes32", "uint24", "uint8", "uint8", "uint8", "uint256", "uint256"],
            [
                poolId,
                encoded.newFee,
                encoded.targetBuffer,
                encoded.lowerBound,
                encoded.upperBound,
                deadline,
                chainId
            ]
        );

        // Firmar
        // messageHash ya es un bytes32. wallet.signMessage agrega automáticamente el prefijo "\x19Ethereum Signed Message:\n32"
        const signature = await this.wallet.signMessage(ethers.getBytes(messageHash));

        // Empaquetar hookData para enviar al contrato
        // struct FeeData { uint24 newFee; uint8 targetBuffer; uint8 lowerBound; uint8 upperBound; uint256 deadline; bytes signature; }
        const abiCoder = new ethers.AbiCoder();
        const hookData = abiCoder.encode(
            ["tuple(uint24 newFee, uint8 targetBuffer, uint8 lowerBound, uint8 upperBound, uint256 deadline, bytes signature)"],
            [[
                encoded.newFee,
                encoded.targetBuffer,
                encoded.lowerBound,
                encoded.upperBound,
                deadline,
                signature
            ]]
        );

        console.log(`[HookUpdater] Firmado: Fee=${(encoded.newFee/10000).toFixed(4)}% | Buffer=${encoded.targetBuffer}% (${encoded.lowerBound}%-${encoded.upperBound}%)`);

        return {
            poolId,
            params: encoded,
            deadline,
            signature,
            hookData,
            chainId
        };
    }

    /**
     * Actualiza los parámetros en el hook on-chain
     * Envía hookData firmado, igual que en /api/quote-fee
     */
    async updateHook(poolId, params, options = {}) {
        if (!this.contract) {
            throw new Error('Hook contract not initialized. Please provide hookAddress in config.');
        }

        try {
            // Crear y firmar la actualización
            const signedUpdate = await this.createSignedUpdate(poolId, params);

            console.log('📤 Sending transaction to update hook...');
            console.log('   Pool ID:', poolId);
            console.log('   New Fee:', params.newFee, `(${signedUpdate.params.newFee} pips = ${(signedUpdate.params.newFee / 10000).toFixed(4)}%)`);
            console.log('   Target Buffer:', `${params.targetBuffer}%`);
            console.log('   Lower Bound:', `${params.lowerBound}%`);
            console.log('   Upper Bound:', `${params.upperBound}%`);
            console.log('   Deadline:', new Date(signedUpdate.deadline * 1000).toISOString());

            // Intentar usar la función con hookData (recomendado)
            let tx;
            let gasEstimate;

            try {
                // Primero intentar con hookData (como en el ejemplo)
                gasEstimate = await this.contract.updateParameters.estimateGas(
                    poolId,
                    signedUpdate.hookData
                );

                console.log('   Gas Estimate:', gasEstimate.toString());

                tx = await this.contract.updateParameters(
                    poolId,
                    signedUpdate.hookData,
                    {
                        gasLimit: gasEstimate * 120n / 100n, // +20% margen
                        ...options
                    }
                );

            } catch (estimateError) {
                console.log('   ⚠️  Función con hookData no disponible, intentando con parámetros directos...');
                
                // Fallback: intentar con updateParametersDirect
                gasEstimate = await this.contract.updateParametersDirect.estimateGas(
                    poolId,
                    signedUpdate.params.newFee,
                    signedUpdate.params.targetBuffer,
                    signedUpdate.params.lowerBound,
                    signedUpdate.params.upperBound
                );

                console.log('   Gas Estimate:', gasEstimate.toString());

                tx = await this.contract.updateParametersDirect(
                    poolId,
                    signedUpdate.params.newFee,
                    signedUpdate.params.targetBuffer,
                    signedUpdate.params.lowerBound,
                    signedUpdate.params.upperBound,
                    {
                        gasLimit: gasEstimate * 120n / 100n,
                        ...options
                    }
                );
            }

            console.log('   Transaction Hash:', tx.hash);
            console.log('⏳ Waiting for confirmation...');

            const receipt = await tx.wait();

            console.log('✅ Transaction confirmed!');
            console.log('   Block:', receipt.blockNumber);
            console.log('   Gas Used:', receipt.gasUsed.toString());

            return {
                success: true,
                txHash: tx.hash,
                receipt,
                params: signedUpdate.params,
                hookData: signedUpdate.hookData,
                signature: signedUpdate.signature,
                deadline: signedUpdate.deadline
            };

        } catch (error) {
            console.error('❌ Error updating hook:', error.message);
            return {
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Obtiene los parámetros actuales del hook
     */
    async getCurrentParameters(poolId) {
        if (!this.contract) {
            throw new Error('Hook contract not initialized');
        }

        try {
            const params = await this.contract.getParameters(poolId);
            
            // Decodificar de on-chain a formato decimal
            return {
                newFee: Number(params[0]) / 1000000,
                targetBuffer: Number(params[1]),
                lowerBound: Number(params[2]),
                upperBound: Number(params[3])
            };
        } catch (error) {
            console.error('Error getting current parameters:', error.message);
            return null;
        }
    }

    /**
     * Estima el costo de gas de una actualización
     */
    async estimateUpdateCost(poolId, params) {
        if (!this.contract) {
            return { estimatedGas: 0, estimatedCostUSD: 0 };
        }

        try {
            const encoded = this.encodeParameters(params);
            
            const gasEstimate = await this.contract.updateParameters.estimateGas(
                poolId,
                encoded.feePips,
                encoded.deltaScaled,
                encoded.bufferScaled,
                encoded.thresholdScaled
            );

            // Obtener precio de gas actual
            const feeData = await this.provider.getFeeData();
            const gasPriceWei = feeData.gasPrice || feeData.maxFeePerGas || 0n;
            
            const costWei = gasEstimate * gasPriceWei;
            const costETH = Number(ethers.formatEther(costWei));

            // Estimar costo en USD (asumiendo ETH a ~$2000, esto debería venir de un oracle)
            const ethPriceUSD = 2000;
            const costUSD = costETH * ethPriceUSD;

            return {
                estimatedGas: gasEstimate.toString(),
                gasPriceGwei: Number(ethers.formatUnits(gasPriceWei, 'gwei')),
                costETH,
                costUSD
            };
        } catch (error) {
            console.error('Error estimating gas:', error.message);
            return null;
        }
    }
}

module.exports = HookUpdater;

