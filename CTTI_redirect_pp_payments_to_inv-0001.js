/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/search', 'N/record', 'N/log'], function(search, record, log) {
    
    function execute(context) {
        
        var paymentSearch = search.load({
            id: "customsearch1276"
        });
        
        paymentSearch.run().each(function(result) {
            var paymentId = result.getValue('internalid');
            var stripeInvoiceId = result.getValue('custbody_ctti_stripe_invoice');
            
            // Get base invoice ID and create first invoice ID
            var baseInvoiceId = stripeInvoiceId.split('-')[0];
            var firstStripeInvoiceId = baseInvoiceId + '-0001';
            
            // Find first invoice in NetSuite
            var firstInvoiceId = findInvoiceByStripeId(firstStripeInvoiceId);
            
            // Redirect payment
            redirectPayment(paymentId, firstInvoiceId);
            
            return true;
        });
    }
    
    function findInvoiceByStripeId(stripeInvoiceId) {
        var invoiceSearch = search.create({
            type: search.Type.INVOICE,
            filters: [['custbody_ctti_stripe_invoice', 'is', stripeInvoiceId]],
            columns: ['internalid']
        });
        
        var invoiceId = null;
        invoiceSearch.run().each(function(result) {
            invoiceId = result.getValue('internalid');
            return false;
        });
        
        return invoiceId;
    }
    
    function redirectPayment(paymentId, targetInvoiceId) {
        var paymentRecord = record.load({
            type: record.Type.CUSTOMER_PAYMENT,
            id: paymentId
        });
        
        var lineCount = paymentRecord.getLineCount({
            sublistId: 'apply'
        });
        
        var paymentAmount = 0;
        
        // Find current application and unapply
        for (var i = 0; i < lineCount; i++) {
            var isApplied = paymentRecord.getSublistValue({
                sublistId: 'apply',
                fieldId: 'apply',
                line: i
            });
            
            if (isApplied) {
                paymentAmount = paymentRecord.getSublistValue({
                    sublistId: 'apply',
                    fieldId: 'amount',
                    line: i
                });
                
                paymentRecord.setSublistValue({
                    sublistId: 'apply',
                    fieldId: 'apply',
                    line: i,
                    value: false
                });
                break;
            }
        }
        
        // Apply to target invoice
        for (var i = 0; i < lineCount; i++) {
            var invoiceId = paymentRecord.getSublistValue({
                sublistId: 'apply',
                fieldId: 'doc',
                line: i
            });
            
            if (invoiceId == targetInvoiceId) {
                paymentRecord.setSublistValue({
                    sublistId: 'apply',
                    fieldId: 'apply',
                    line: i,
                    value: true
                });
                
                paymentRecord.setSublistValue({
                    sublistId: 'apply',
                    fieldId: 'amount',
                    line: i,
                    value: paymentAmount
                });
                break;
            }
        }
        
        paymentRecord.save();
    }
    
    return {
        execute: execute
    };
});