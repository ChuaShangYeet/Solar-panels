// ── Tiny PDF writer (build.py puts this at the top of the SQ-06/SQ-07 Code nodes that make PDFs) ──
// n8n Code nodes can't load PDF libraries, so this writes a one-page A4 PDF by hand:
// Helvetica text, lines and filled boxes. Text is plain ASCII (other characters become '?').
// Company on the invoice and receipt PDFs: company_name / company_line in SQ Settings (same name as the bot's QUOTE_COMPANY).
const SELLER = { name: CFG.company_name || 'Your Company', line: CFG.company_line || '' };
const pdfDoc = () => {
  const ops = [];
  const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
    1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
    333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const clean = s => String(s ?? '').replace(/[‐-―]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7e]/g, '?');
  const width = (s, size, bold) => clean(s).split('').reduce((a, ch) => a + (W[ch.charCodeAt(0) - 32] || 556), 0) * size / 1000 * (bold ? 1.05 : 1);
  const rgb = hex => { const n = parseInt(String(hex || '#000000').slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); };
  const Y = y => (842 - y).toFixed(2);   // callers measure y from the top of the page
  const api = {
    width,
    text(x, y, s, { size = 10, bold = false, color = '#222222', align = 'left' } = {}) {
      const t = clean(s);
      const dx = align === 'right' ? -width(t, size, bold) : align === 'center' ? -width(t, size, bold) / 2 : 0;
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${(x + dx).toFixed(2)} ${Y(y)} Td (${t.replace(/([\\()])/g, '\\$1')}) Tj ET`);
      return api;
    },
    // Wraps text to maxWidth; returns the y below the last line.
    para(x, y, s, maxWidth, opt = {}) {
      const size = opt.size || 10, lh = opt.lh || size * 1.35;
      for (const raw of String(s ?? '').split('\n')) {
        let line = '';
        for (const w of raw.split(/\s+/)) {
          const tryLine = line ? line + ' ' + w : w;
          if (line && width(tryLine, size, opt.bold) > maxWidth) { api.text(x, y, line, opt); y += lh; line = w; } else line = tryLine;
        }
        api.text(x, y, line, opt); y += lh;
      }
      return y;
    },
    line(x1, y1, x2, y2, { color = '#cccccc', w = 0.8 } = {}) {
      ops.push(`${rgb(color)} RG ${w} w ${x1} ${Y(y1)} m ${x2} ${Y(y2)} l S`); return api;
    },
    box(x, y, w, h, color) { ops.push(`${rgb(color)} rg ${x} ${(842 - y - h).toFixed(2)} ${w} ${h} re f`); return api; },
    base64() {
      const stream = ops.join('\n');
      const objs = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ];
      let out = '%PDF-1.4\n';
      const offs = [];
      objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xref = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
      out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      return typeof Buffer !== 'undefined' ? Buffer.from(out, 'latin1').toString('base64') : btoa(out);
    },
  };
  return api;
};
const rm = n => 'RM' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Shared page frame: seller header, document title on the right, footer.
const pdfFrame = (title, sub) => {
  const d = pdfDoc();
  d.box(0, 0, 595, 6, '#f2a900');
  d.text(48, 58, SELLER.name, { size: 18, bold: true, color: '#111111' });
  d.text(48, 76, SELLER.line, { size: 9, color: '#666666' });
  d.text(547, 58, title, { size: 20, bold: true, color: '#111111', align: 'right' });
  if (sub) d.text(547, 76, sub, { size: 9, color: '#666666', align: 'right' });
  d.line(48, 92, 547, 92);
  d.text(297.5, 808, 'Computer generated document. No signature is required.', { size: 8, color: '#999999', align: 'center' });
  return d;
};
// ── end of PDF writer ──
