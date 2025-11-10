/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */

define(['N/record', 'N/search', 'N/log', 'N/runtime'], 
    (record, search, log, runtime) => {

    const execute = (context) => {
        const scriptObj = runtime.getCurrentScript();

        const invoiceSearch = search.load({
            id: 'customsearch_ctti_stripe_invoices_unedit'
        });

        invoiceSearch.run().each((result) => {
            if (runtime.getCurrentScript().getRemainingUsage() < 100) {
                return false;
            }

            const invoiceId = result.getValue('internalid');
            log.debug('Processing Invoice', `Invoice ID: ${invoiceId}`);
            
            // Load invoice
            const invoiceRec = record.load({
                type: record.Type.INVOICE,
                id: invoiceId,
                isDynamic: true
            });

            // Parse memo field - format: ITEMNAME_PRICELEVEL_XXX
            const memoText = invoiceRec.getValue('custbody_ctti_stripe_item_details');
            log.debug('Memo Field', `Invoice ${invoiceId}: ${memoText}`);

            // Split by + to get individual items
            const itemStrings = memoText.split(' + ');
            const itemsToAdd = [];            

            // Parse each item
            for (let itemString of itemStrings) {
                const parts = itemString.trim().split('_');
                if (parts.length >= 2) {
                    const itemName = parts[0];
                    const priceLevel = parts[1];
                    
                    log.debug('Parsed Item', `Item: ${itemName}, Price Level: ${priceLevel}`);
                    
                    // Find item ID
                    const itemSearch = search.create({
                        type: search.Type.ITEM,
                        filters: [['name', 'is', itemName]],
                        columns: ['internalid']
                    });
                    
                    let itemId = null;
                    itemSearch.run().each((res) => {
                        itemId = res.getValue('internalid');
                        return false;
                    });
                    
                    if (itemId) {
                        log.debug('Item Found', `Item Name: ${itemName}, Item ID: ${itemId}`);
                        
                        // Price level mapping
                        const priceLevelMap = {
                            "PP1": 1,
                            "OTP": 8,
                            "SUB": 9
                        };
                        
                        const priceLevelId = priceLevelMap[priceLevel];
                        
                        itemsToAdd.push({
                            itemId: itemId,
                            priceLevelId: priceLevelId,
                            itemName: itemName,
                            priceLevel: priceLevel
                        });
                    } else {
                        log.error('Item Not Found', `Item ${itemName} not found`);
                    }
                }
            }


            // Remove all lines
            const lineCount = invoiceRec.getLineCount({ sublistId: 'item' });
            log.debug('Removing Lines', `Removing ${lineCount} existing lines`);

            for (let i = lineCount - 1; i >= 0; i--) {
                invoiceRec.removeLine({ sublistId: 'item', line: i });
            }

            // Add new lines for each parsed item
            for (let item of itemsToAdd) {
                invoiceRec.selectNewLine({ sublistId: 'item' });
                invoiceRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'item', value: item.itemId });
                invoiceRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'item', value: item.priceLevelId || -1 });               
                invoiceRec.commitLine({ sublistId: 'item' });
                log.debug('Line Added', `Added item ${item.itemId} (${item.itemName})`);
            }

            // Check stripe Item Updated checkbox
            invoiceRec.setValue({
                fieldId: 'custbody1',
                value: true
            });

            // Save
            const savedId = invoiceRec.save();
            log.debug('Invoice Saved', `Successfully saved invoice ${savedId}`);            
            return true;
        });
    };

    return { execute };
});