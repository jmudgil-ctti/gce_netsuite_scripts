/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 * @NModuleScope SameAccount
 */

define(['N/search', 'N/record', 'N/runtime', 'N/log'], 
    (search, record, runtime, log) => {

    /**
     * Definition of the Scheduled script trigger point
     * @param {Object} scriptContext
     * @param {string} scriptContext.type - Script execution context
     */
    const execute = (scriptContext) => {
        try {
            // Replace with your actual saved search ID
            const SAVED_SEARCH_ID = 'customsearch1303'; // Update this
            
            const scriptObj = runtime.getCurrentScript();
            
            // Load and run the saved search
            const invoiceSearch = search.load({
                id: SAVED_SEARCH_ID
            });

            let processedCount = 0;

            invoiceSearch.run().each((result) => {
                // Check governance
                if (scriptObj.getRemainingUsage() < 100) {
                    log.error('Governance Limit', 'Script stopping due to governance limits');
                    return false;
                }

                try {
                    const invoiceId = result.getValue('internalid');
                    const chargeId = result.getValue('custbody_suitesync_authorization_code'); // Update field ID
                    const subscriptionId = result.getValue('custbody_ctti_stripe_sub'); // Update field ID
                    
                    // Process this invoice
                    if (processInvoiceReallocation(invoiceId, chargeId, subscriptionId)) {
                        processedCount++;
                    }

                } catch (error) {
                    log.error('Error Processing Invoice', {
                        invoiceId: result.getValue('internalid'),
                        error: error.message
                    });
                }

                return true; // Continue processing
            });

            log.audit('Script Completed', `Processed ${processedCount} invoices`);

        } catch (error) {
            log.error('Script Error', error.message);
        }
    };

    /**
     * Process individual invoice reallocation
     * @param {string} invoiceId - Internal ID of invoice to delete
     * @param {string} chargeId - Stripe charge ID
     * @param {string} subscriptionId - Stripe subscription ID
     * @returns {boolean} Success status
     */
    const processInvoiceReallocation = (invoiceId, chargeId, subscriptionId) => {
        try {
            // Step 1: Find the main invoice for this subscription
            const mainInvoiceId = findMainInvoice(subscriptionId);
            if (!mainInvoiceId) {
                log.error('Main Invoice Not Found', `Subscription: ${subscriptionId}`);
                return false;
            }

            // Step 2: Find and reapply payment records
            const paymentIds = findPaymentRecords(chargeId);
            
            paymentIds.forEach(paymentId => {
                try {
                    reapplyPayment(paymentId, invoiceId, mainInvoiceId);
                } catch (error) {
                    log.error('Payment Reapplication Failed', `Payment: ${paymentId}, Error: ${error.message}`);
                }
            });

            // Step 3: Delete the secondary invoice
            record.delete({
                type: record.Type.INVOICE,
                id: invoiceId
            });

            log.audit('Invoice Processed', `Deleted: ${invoiceId}, Payments moved to: ${mainInvoiceId}`);
            return true;

        } catch (error) {
            log.error('processInvoiceReallocation Error', `Invoice: ${invoiceId}, Error: ${error.message}`);
            return false;
        }
    };

    /**
     * Find the main invoice for a subscription
     * @param {string} subscriptionId - Stripe subscription ID
     * @returns {string|null} Internal ID of main invoice
     */
    const findMainInvoice = (subscriptionId) => {
        const invoiceSearch = search.create({
            type: search.Type.INVOICE,
            filters: [
                ['custbody_stripe_subscription_id', 'is', subscriptionId], // Update field ID
                'AND',
                ['custbody_payment_plan', 'is', 'T'], // Update field ID
                'AND',
                ['mainline', 'is', 'T']
            ],
            columns: ['internalid']
        });

        let mainInvoiceId = null;
        invoiceSearch.run().each((result) => {
            mainInvoiceId = result.getValue('internalid');
            return false; // Stop after first result
        });

        return mainInvoiceId;
    };

    /**
     * Find payment records by charge ID
     * @param {string} chargeId - Stripe charge ID
     * @returns {Array} Array of payment internal IDs
     */
    const findPaymentRecords = (chargeId) => {
        const paymentSearch = search.create({
            type: search.Type.CUSTOMER_PAYMENT,
            filters: [
                ['custbody_stripe_charge_id', 'is', chargeId] // Update field ID
            ],
            columns: ['internalid']
        });

        const paymentIds = [];
        paymentSearch.run().each((result) => {
            paymentIds.push(result.getValue('internalid'));
            return true;
        });

        return paymentIds;
    };

    /**
     * Reapply payment from one invoice to another
     * @param {string} paymentId - Payment record ID
     * @param {string} oldInvoiceId - Current invoice ID
     * @param {string} newInvoiceId - Target invoice ID
     */
    const reapplyPayment = (paymentId, oldInvoiceId, newInvoiceId) => {
        try {
            // Load the payment record in dynamic mode
            const paymentRecord = record.load({
                type: record.Type.CUSTOMER_PAYMENT,
                id: paymentId,
                isDynamic: true
            });

            const lineCount = paymentRecord.getLineCount({ sublistId: 'apply' });
            let amountToReapply = 0;

            for (let i = 0; i < lineCount; i++) {
                const docId = paymentRecord.getSublistValue({
                    sublistId: 'apply',
                    fieldId: 'doc',
                    line: i
                });

                // Remove application from old invoice
                if (docId == oldInvoiceId) {
                    const isApplied = paymentRecord.getSublistValue({
                        sublistId: 'apply',
                        fieldId: 'apply',
                        line: i
                    });

                    if (isApplied) {
                        amountToReapply = paymentRecord.getSublistValue({
                            sublistId: 'apply',
                            fieldId: 'amount',
                            line: i
                        });

                        paymentRecord.selectLine({ sublistId: 'apply', line: i });
                        paymentRecord.setCurrentSublistValue({
                            sublistId: 'apply',
                            fieldId: 'apply',
                            value: false
                        });
                        paymentRecord.commitLine({ sublistId: 'apply' });
                    }
                }

                // Apply to new invoice
                if (docId == newInvoiceId && amountToReapply > 0) {
                    paymentRecord.selectLine({ sublistId: 'apply', line: i });
                    paymentRecord.setCurrentSublistValue({
                        sublistId: 'apply',
                        fieldId: 'apply',
                        value: true
                    });
                    paymentRecord.setCurrentSublistValue({
                        sublistId: 'apply',
                        fieldId: 'amount',
                        value: amountToReapply
                    });
                    paymentRecord.commitLine({ sublistId: 'apply' });
                }
            }

            // Save the payment record
            paymentRecord.save({
                enableSourcing: true,
                ignoreMandatoryFields: false
            });

            log.audit('Payment Reapplied', `Payment ${paymentId}: ${oldInvoiceId} -> ${newInvoiceId}, Amount: ${amountToReapply}`);

        } catch (error) {
            log.error('reapplyPayment Error', `Payment: ${paymentId}, Error: ${error.message}`);
            throw error;
        }
    };

    return {
        execute: execute
    };
});