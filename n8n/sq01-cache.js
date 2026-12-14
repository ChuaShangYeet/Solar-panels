// SQ-01 · CRM Cache
// The SuiteCRM login token and the product list are kept for 10 minutes in this workflow's memory
// (static data), so most messages skip the two CRM calls (about 0.6 s). A price changed in the CRM
// shows in the chat within 10 minutes. Changing crm_url in SQ Settings refreshes at once.
const c = $getWorkflowStaticData('global').crm || {};
const url = $('Config').first().json.crm_url;
const fresh = c.url === url && !!c.token && Array.isArray(c.catalog) && c.catalog.length > 0 && Date.now() < (c.until || 0);
return [{ json: { refresh: !fresh } }];
