// ── SuiteCRM helper (build.py puts this at the top of the SQ-02/05/06 CRM Code nodes) ──
// crm.list / crm.get / crm.create / crm.update / crm.link. The login happens in the "CRM Token" node before this one
// (credential "SQ SuiteCRM"), so no password is ever in the code. Address and ids: the SQ Settings data table.
const helpers = this.helpers;
const CRM_API = CFG.crm_url + '/Api';
const ASSIGNEE = CFG.assignee_id || '';   // SuiteCRM user who owns new records ('' = unassigned)
const MYR = CFG.currency_id || '-99';     // id of the quotation currency (RM) in SuiteCRM; -99 = the CRM's default currency
const enc = encodeURIComponent;
const dayKL = (plus = 0) => new Date(Date.now() + 8 * 3600e3 + plus * 86400e3).toISOString().slice(0, 10);
const crm = (() => {
  const token = ($('CRM Token').first().json || {}).access_token;
  const parse = r => (typeof r === 'string' ? (r ? JSON.parse(r) : {}) : r || {});
  async function call(method, path, body) {
    if (!token) throw new Error('SuiteCRM login failed: check the "SQ SuiteCRM" credential and crm_url in SQ Settings');
    const opt = { method, url: CRM_API + path, headers: { Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.api+json', 'Content-Type': 'application/vnd.api+json' } };
    if (body !== undefined) opt.body = JSON.stringify(body);
    return parse(await helpers.httpRequest(opt));
  }
  return {
    call,
    list: async (module, query) => (await call('GET', `/V8/module/${module}?${query}`)).data || [],
    get: async (module, id) => (await call('GET', `/V8/module/${module}/${id}`)).data,
    create: async (type, attributes) => (await call('POST', '/V8/module', { data: { type, attributes } })).data,
    update: async (type, id, attributes) => (await call('PATCH', '/V8/module', { data: { type, id, attributes } })).data,
    link: (module, id, linkName, type, relId) =>
      call('POST', `/V8/module/${module}/${id}/relationships/${linkName}`, { data: { type, id: relId } }),
  };
})();
const splitName = full => {
  const p = String(full || '').trim().split(/\s+/).filter(Boolean);
  return p.length > 1 ? { first_name: p[0], last_name: p.slice(1).join(' ') } : { first_name: '', last_name: p[0] || '' };
};
// ── end of helper ──
