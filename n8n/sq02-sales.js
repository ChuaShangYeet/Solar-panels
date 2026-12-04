// SQ-02 · Sales Records — after the quotation is built:
//   Account (the company, or the person for a home) ← Contact
//   Opportunity (quote total, 65% "Proposal/Price Quote") ← Quote
//   Lead (this WhatsApp number) → Converted, pointing at the Account, Contact and Opportunity
// Any failure here is logged in the output and never stops the PDF from being sent.
const OPP_STAGE = 'Proposal/Price Quote';
const OPP_PROBABILITY = 65;    // % shown in the CRM forecast while the customer reviews the quotation
const OPP_CLOSE_DAYS = 30;     // expected close date = today + this

const prep = $('Check & Prepare').first().json;
const built = $('Build Quote').first().json || {};
const contactId = $('Quote Payload').first().json.contact_id;
const out = { ok: false, steps: [] };
if (!built.crm_ref) return [{ json: { ...out, reason: 'no quote created' } }];
const c = prep.customer;
const step = (s) => out.steps.push(s);
try {
  const q = (await crm.get('AOS_Quotes', built.crm_ref)).attributes;

  // 1) Account: the company; a homeowner gets an account in their own name (matched with their phone).
  const isCompany = !!c.company;
  const accName = (isCompany ? c.company : c.name).slice(0, 150);
  const accQuery = `filter[name][eq]=${enc(accName)}` + (isCompany ? '' : `&filter[phone_office][eq]=${enc(c.phone)}`) +
    '&fields[Accounts]=name&page[size]=1';
  let acc = (await crm.list('Accounts', accQuery))[0];
  if (!acc) {
    acc = await crm.create('Accounts', {
      name: accName, account_type: 'Customer', phone_office: c.phone, email1: c.email,
      billing_address_street: c.address, assigned_user_id: ASSIGNEE,
      description: (isCompany ? 'Company' : 'Home customer') + ' from the WhatsApp quotation bot (n8n SQ-02)',
    });
    step('account created: ' + accName);
  } else step('account found: ' + accName);
  if (contactId) { await crm.link('Accounts', acc.id, 'contacts', 'Contacts', contactId).catch(e => step('contact link failed: ' + e.message)); }

  // 2) Opportunity for this quotation.
  const amount = +q.total_amount || +built.total || 0;
  const opp = await crm.create('Opportunities', {
    name: q.name, amount, currency_id: q.currency_id || MYR,
    weighted_amount_rm_c: +(amount * OPP_PROBABILITY / 100).toFixed(2),   // custom field: Amount × Probability
    sales_stage: OPP_STAGE, probability: OPP_PROBABILITY, date_closed: dayKL(OPP_CLOSE_DAYS),
    lead_source: 'Other', opportunity_type: isCompany ? 'New Business' : '',
    next_step: 'Customer is reviewing the quotation', assigned_user_id: ASSIGNEE,
    description: `WhatsApp quotation #${q.number} sent to ${c.name} (+${prep.to}).`,
  });
  step(`opportunity created: ${q.name} ${OPP_PROBABILITY}%`);
  await crm.link('Opportunities', opp.id, 'accounts', 'Accounts', acc.id).catch(e => step('opp-account link failed: ' + e.message));
  if (contactId) await crm.link('Opportunities', opp.id, 'contacts', 'Contacts', contactId).catch(e => step('opp-contact link failed: ' + e.message));

  // 3) Quote → account + opportunity.
  await crm.update('AOS_Quotes', built.crm_ref, { billing_account_id: acc.id, opportunity_id: opp.id });
  step('quote linked');

  // 4) Lead → Converted.
  const lead = (await crm.list('Leads', `filter[phone_mobile][eq]=${prep.to}&sort=-date_entered&page[size]=1&fields[Leads]=status`))[0];
  if (lead) {
    await crm.update('Leads', lead.id, {
      status: 'Converted', converted: 1, account_name: isCompany ? c.company : '',
      account_id: acc.id, contact_id: contactId || '', opportunity_id: opp.id, opportunity_amount: String(+q.total_amount || 0),
    });
    step('lead converted');
  } else step('no lead for +' + prep.to);
  Object.assign(out, { ok: true, account_id: acc.id, opportunity_id: opp.id, lead_id: lead?.id || '' });
} catch (e) {
  out.error = String(e.message || e).slice(0, 300);
}
return [{ json: out }];
