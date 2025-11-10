/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/search', 'N/record'], function(search, record) {
    
    function execute(context) {
        try {
            // Run your saved search
            var savedSearchId = 'customsearch_ctti_stripe_pp_inv_delete';
            var searchResults = search.load({
                id: savedSearchId
            });
            
            var recordsToDelete = [];
            
            // Collect all record IDs
            searchResults.run().each(function(result) {
                recordsToDelete.push({
                    type: result.recordType,
                    id: result.id
                });
                return true; // Continue processing
            });
            
            // Delete records in batches
            var batchSize = 100;
            for (var i = 0; i < recordsToDelete.length; i += batchSize) {
                var batch = recordsToDelete.slice(i, i + batchSize);
                
                batch.forEach(function(recordInfo) {
                    try {
                        record.delete({
                            type: recordInfo.type,
                            id: recordInfo.id
                        });
                        log.debug('Deleted', 'Record ID: ' + recordInfo.id);
                    } catch (deleteError) {
                        log.error('Delete Failed', 'Record ID: ' + recordInfo.id + ', Error: ' + deleteError.message);
                    }
                });
            }
            
            log.audit('Cleanup Complete', 'Processed ' + recordsToDelete.length + ' records');
            
        } catch (error) {
            log.error('Script Error', error.message);
        }
    }
    
    return {
        execute: execute
    };
});