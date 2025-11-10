/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */

define(['N/search', 'N/record', 'N/log'], function(search, record, log) {
    
    /**
     * Scheduled script entry point
     * @param {Object} context
     */
    function execute(context) {
        try {
            // Replace 'customsearch_your_saved_search_id' with your actual saved search ID
            var savedSearchId = 'customsearch1284'; // Update this with your saved search ID
            
            var vendorBillSearch = search.load({
                id: savedSearchId
            });
            
            var searchResults = vendorBillSearch.run().getRange({
                start: 0,
                end: 1000
            });
            
            log.debug('Processing Records', 'Found ' + searchResults.length + ' vendor bills to process');
            
            for (var i = 0; i < searchResults.length; i++) {
                var result = searchResults[i];
                var vendorBillId = result.getValue('internalid');
                var memo = result.getValue('memo') || '';
                
                // Extract event ID from memo (format: "string ++ EV01")
                var eventId = extractEventId(memo);
                
                if (eventId) {
                    updateVendorBillLines(vendorBillId, eventId);
                }
            }
            
        } catch (e) {
            log.error('Script Error', e.toString());
        }
    }
    
    /**
     * Extract event ID from memo field
     * @param {string} memo - The memo field content
     * @returns {string|null} - The extracted event ID or null
     */
    function extractEventId(memo) {
        if (!memo) return null;
        
        // Look for pattern "++ EV" followed by digits at the end of string
        var match = memo.match(/\+\+\s*(EV\d+)$/);
        return match ? match[1] : null;
    }
    
    /**
     * Find event record by event ID
     * @param {string} eventId - Event ID to search for (e.g., EV01, EV101)
     * @returns {string|null} - Internal ID of the event record or null if not found
     */
    function findEventRecord(eventId) {
        try {
            var eventSearch = search.create({
                type: 'customrecord436', // Update this with your actual event custom record type ID
                filters: [
                    ['id', 'is', eventId] // Assuming the event ID is stored in the 'name' field
                ],
                columns: ['internalid']
            });
            
            var searchResult = eventSearch.run().getRange({
                start: 0,
                end: 1
            });
            
            if (searchResult.length > 0) {
                return searchResult[0].getValue('internalid');
            }
            
            return null;
            
        } catch (e) {
            log.error('Error finding event record', 'Event ID: ' + eventId + ', Error: ' + e.toString());
            return null;
        }
    }
    
    /**
     * Update vendor bill expense lines with event record internal ID
     * @param {string} vendorBillId - Internal ID of the vendor bill
     * @param {string} eventId - Event ID extracted from memo
     */
    function updateVendorBillLines(vendorBillId, eventId) {
        try {
            // First, find the event record
            var eventRecordId = findEventRecord(eventId);
            
            if (!eventRecordId) {
                log.debug('Event Not Found', 'Event ID: ' + eventId + ' not found in custom records');
                return;
            }
            
            var vendorBill = record.load({
                type: record.Type.VENDOR_BILL,
                id: vendorBillId
            });
            
            var lineCount = vendorBill.getLineCount({
                sublistId: 'expense'
            });
            
            var updated = false;
            
            for (var line = 0; line < lineCount; line++) {
                // Set the custom field "Events 00" with the event record internal ID
                vendorBill.setSublistValue({
                    sublistId: 'expense',
                    fieldId: 'custcol1', // Update this with your actual custom field ID
                    line: line,
                    value: eventRecordId
                });
                updated = true;
            }
            
            if (updated) {
                vendorBill.save();
                log.debug('Updated Vendor Bill', 'Bill ID: ' + vendorBillId + ', Event ID: ' + eventId + ', Event Record ID: ' + eventRecordId);
            }
            
        } catch (e) {
            log.error('Error updating vendor bill', 'Bill ID: ' + vendorBillId + ', Error: ' + e.toString());
        }
    }
    
    return {
        execute: execute
    };
});