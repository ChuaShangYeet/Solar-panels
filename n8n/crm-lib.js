// ── SuiteCRM helper (build.py puts this at the top of the SQ-02/05/06 CRM Code nodes) ──
// crm.list / crm.get / crm.create / crm.update / crm.link — one login per execution.
const helpers = this.helpers;
const CRM_API = $env.SUITECRM_URL + '/Api';
const ASSIGNEE = '__ASSIGNEE_ID__';                 // SuiteCRM user who owns new records (build.py ASSIGNEE_ID)
const MYR = 'dbca160a-ec8a-4b11-93d4-9da8ff8910b4'; // Ringgit Malaysia currency id in SuiteCRM
const enc = encodeURIComponent;
const dayKL = (plus = 0) => new Date(Date.now() + 8 * 3600e3 + plus * 86400e3).toISOString().slice(0, 10);
const crm = (() => {
  let token = '';
  const parse = r => (typeof r === 'string' ? (r ? JSON.parse(r) : {}) : r || {});
  async function call(method, path, body) {
    if (!token) {
      const form = ['grant_type=password',
        'client_id=' + enc($env.SUITECRM_OAUTH_CLIENT_ID), 'client_secret=' + enc($env.SUITECRM_OAUTH_CLIENT_SECRET),
        'username=' + enc($env.SUITECRM_USER), 'password=' + enc($env.SUITECRM_PASS)].join('&');
      const t = parse(await helpers.httpRequest({ method: 'POST', url: CRM_API + '/access_token',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form }));
      token = t.access_token;
      if (!token) throw new Error('SuiteCRM login failed');
    }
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
