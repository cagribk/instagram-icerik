// Şablonlar için ortak yardımcılar.
// Metinde *kelime* -> vurgulu (italik/renkli), **kelime** -> kalın.
window.esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
window.fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
window.$ = (sel, root = document) => root.querySelector(sel);
window.setHTML = (sel, html, root) => { const el = $(sel, root); if (el) el.innerHTML = html; };

// Taşma kontrolü: her .content kutusu kendi alanına sığıyor mu?
window.checkOverflow = () => {
  const out = [];
  document.querySelectorAll('.slide').forEach((slide, i) => {
    slide.querySelectorAll('.content').forEach((c) => {
      if (c.scrollHeight > c.clientHeight + 2) out.push(`kare ${i + 1}: içerik ${c.scrollHeight - c.clientHeight}px taşıyor`);
    });
  });
  return out;
};
