// SQ-02 · Quote Payload — picks the CRM contact id (found or just created)
const b = $('Check & Prepare').first().json;
let contactId = '';
if ($('Create Contact').isExecuted) contactId = $('Create Contact').first().json.data?.id || '';
else contactId = $('Find Contact').first().json.data?.[0]?.id || '';

return [{ json: {
  contact_id: contactId,
  body: {
    items: b.items,
    lang: b.lang,
    mode: 'quote',
    title_prefix: '[WA]',
    customer: {
      contact_id: contactId,
      name: b.customer.name,
      phone: b.customer.phone,
      email: b.customer.email,
      address: b.customer.address,
    },
  },
} }];
