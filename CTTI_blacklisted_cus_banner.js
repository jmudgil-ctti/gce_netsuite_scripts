/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/ui/serverWidget', 'N/log', 'N/ui/message'], (serverWidget, log, message) => {

    function beforeLoad(context) {
        if (context.type === 'view') {
            status = context.newRecord.getValue({ fieldId: 'entitystatus'})
            log.debug({title: status})
            if (status === '24') {
                const myMessage = message.create({
                    title: 'Blacklisted Customer',
                    message: 'This customer is blacklisted, proceed with caution.',
                    type: message.Type.ERROR
                });
                context.form.addPageInitMessage(myMessage);
            }
        }
    }

    return {
        beforeLoad
    };
});
