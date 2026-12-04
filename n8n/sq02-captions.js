// SQ-02 · Captions — WhatsApp text that goes with the PDF (or the apology)
const b = $('Check & Prepare').first().json;
const q = $('Build Quote').first().json || {};
const ref = q.track_no || '';
const total = 'RM' + Number(q.grand || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const L = {
  ok: {
    en: `Here is your quotation (Ref ${ref}, total ${total}). If you are happy with it, reply ACCEPT to confirm and receive your invoice. Reply here if you have any questions.`,
    ms: `Ini sebut harga anda (Ruj ${ref}, jumlah ${total}). Jika anda bersetuju, balas ACCEPT untuk mengesahkan dan menerima invois. Balas di sini jika ada soalan.`,
    zh: `这是您的报价单（编号 ${ref}，总额 ${total}）。如确认无误，请回复 ACCEPT 确认并接收发票。有任何问题请直接回复。`,
  },
  fail: {
    en: 'Sorry, I could not generate your quotation right now. Please try again later, or reply "agent" to talk to our team.',
    ms: 'Maaf, sebut harga anda tidak dapat dijana sekarang. Sila cuba lagi nanti, atau balas "ejen" untuk bercakap dengan pasukan kami.',
    zh: '抱歉，暂时无法生成报价单。请稍后再试，或回复“人工”联系我们的团队。',
  },
};
return [{ json: {
  ok_text: L.ok[b.lang] || L.ok.en,
  fail_text: L.fail[b.lang] || L.fail.en,
  file_name: `Quotation-${ref || 'draft'}.pdf`,
} }];
