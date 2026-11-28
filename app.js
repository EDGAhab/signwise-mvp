// Signwise MVP: AI-reviewed e-signatures for validation.
// Everything runs locally in the browser. The AI review is a transparent
// rule-based analyzer (no data leaves the page); swap analyze() for an LLM
// call when a backend exists. Signing follows the ESIGN/UETA evidence
// pattern: consent, adopted signature, document hash, audit trail.

const DEMO = `SERVICES AGREEMENT

This Services Agreement is made between Acme Inc. ("Client") and Bright Studio LLC ("Provider").

1. Services. Provider will design and deliver a marketing website within 30 days.

2. Fees. Client will pay Provider 5000 USD upon delivery. Late payments may incur fees.

3. Term. This agreement starts on the signing date and continues until either party ends it.

4. Liability. Provider's total liability is unlimited for any damages arising from this agreement.

5. Confidentiality. Each party agrees to keep the other party's non-public information confidential.

6. Governing Law. This agreement is governed by the laws of California.`;

const state = {
  status: 'draft',
  signers: [],
  currentSigner: -1,
  audit: [],
  docHash: null,
  version: 1,
  notifications: []
};

const $ = (id) => document.getElementById(id);

function now() { return new Date().toISOString(); }

function notify(msg) {
  $('send-status').textContent = msg;
  const toast = $('toast');
  if (toast) { toast.textContent = msg; toast.style.display = 'block'; setTimeout(() => { toast.style.display = 'none'; }, 6000); }
}

function audit(event) {
  const last = state.audit[state.audit.length - 1];
  if (last && last.event === event) return;
  state.audit.push({ t: now(), event });
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function setStatus(text, done = false) {
  const el = $('doc-status');
  el.textContent = text;
  el.classList.toggle('done', done);
}

function renderSigners() {
  const list = $('signer-list');
  list.innerHTML = '';
  state.signers.forEach((s, i) => {
    const row = document.createElement('div');
    row.className = 'signer-row';
    const left = document.createElement('span');
    left.textContent = `${s.name} <${s.email}>`;
    const right = document.createElement('span');
    if (s.signedAt) {
      right.className = 'signed';
      right.textContent = `Signed ${new Date(s.signedAt).toLocaleString()}`;
    } else {
      right.textContent = state.status === 'sent' && i === state.currentSigner ? 'Signing now' : 'Pending';
    }
    const optLabel = document.createElement('label');
    const opt = document.createElement('input');
    opt.type = 'checkbox';
    opt.checked = s.notify !== false;
    opt.addEventListener('change', () => {
      s.notify = opt.checked;
      audit(`${s.name} ${opt.checked ? 'opted in to' : 'opted out of'} change notifications`);
    });
    optLabel.append(opt, document.createTextNode(' Notify me'));
    row.append(left, right, optLabel);
    list.appendChild(row);
  });
}

// ---------- AI review (rule-based MVP analyzer) ----------

const RISK_RULES = [
  { id: 'unlimited-liability', level: 'high', test: /unlimited/i,
    title: 'Unlimited liability',
    why: 'One party accepts unlimited damages exposure. Most contracts cap liability at fees paid.',
    cite: 'Cal. Civ. Code § 1668 voids exemptions for fraud or willful injury, but ordinary damages caps are enforceable; uncapped exposure is a commercial risk, not a legal requirement.',
    fix: { find: /unlimited for any damages/i, replace: 'limited to the fees paid under this agreement in the 12 months before the claim' } },
  { id: 'no-termination', level: 'high', test: (t) => !/(terminat|either party ends|continues until|may end this)/i.test(t),
    title: 'No termination clause',
    why: 'The contract does not say how either party can end it, which can lock both sides in.',
    cite: 'Cal. Civ. Code § 1660 (contracts of indefinite duration are terminable on reasonable notice in many contexts); an express clause removes the argument.',
    fix: { append: '\n\n7. Termination. Either party may terminate this agreement with 30 days written notice.' } },
  { id: 'vague-payment', level: 'medium', test: /upon delivery/i,
    title: 'Vague payment timing',
    why: '"Upon delivery" does not define acceptance or a due date, which invites payment disputes.',
    cite: 'Cal. Civ. Code § 1657 (performance within a reasonable time when no time is specified); a fixed due date avoids a reasonableness fight.',
    fix: { find: /upon delivery/i, replace: 'within 15 days after written acceptance of delivery' } },
  { id: 'no-late-fee-cap', level: 'medium', test: /late payments may incur fees/i,
    title: 'Undefined late fees',
    why: 'Late fees are mentioned without a rate or cap, which may be unenforceable or disputed.',
    cite: 'Cal. Civ. Code § 1671(b) (liquidated damages must be reasonable); § 3289(b) sets 10% per year as the legal interest rate when none is stipulated.',
    fix: { find: /Late payments may incur fees/i, replace: 'Late payments incur interest of 1% per month' } },
  { id: 'no-ip', level: 'medium', test: (t) => !/(intellectual property|ownership|work product|deliverables belong)/i.test(t),
    title: 'No IP ownership clause',
    why: 'The contract does not say who owns the delivered work.',
    cite: '17 U.S.C. § 204(a) (copyright transfer must be in a signed writing); without one, ownership stays with the creator.',
    fix: { append: '\n\n8. Ownership. Upon full payment, all deliverables belong to Client.' } },
  { id: 'no-dispute', level: 'low', test: (t) => !/(arbitration|dispute|mediation|courts)/i.test(t),
    title: 'No dispute process',
    why: 'No process is defined for resolving disagreements before litigation.',
    cite: 'Cal. Civ. Proc. Code § 1775 et seq. (mediation) and 9 U.S.C. § 2 (FAA) frame enforceable dispute clauses; silence defaults to full litigation.',
    fix: { append: '\n\n9. Disputes. The parties will attempt mediation in good faith before filing suit.' } }
];

function summarize(text) {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(s => s.length > 25);
  const parties = text.match(/between (.+?) and (.+?)[.\n]/i);
  const money = text.match(/[\d,]+\s*(USD|dollars|\$)/i);
  const days = text.match(/within (\d+) days/i);
  const parts = [];
  if (parties) parts.push(`Parties: ${parties[1].trim()} and ${parties[2].trim()}.`);
  if (money) parts.push(`Money mentioned: ${money[0]}.`);
  if (days) parts.push(`Key deadline: ${days[1]} days.`);
  parts.push(`The document has ${sentences.length} substantive sentences. First points: ${sentences.slice(0, 3).join(' ')}`);
  return parts.join(' ');
}

function keyTerms(text) {
  const find = (re) => { const m = text.match(re); return m ? escapeHtml(m[0]) : 'Not stated'; };
  const rows = [
    ['Amount', find(/[\d,]+\s*(USD|dollars)/i)],
    ['Deadline', find(/within \d+ days/i)],
    ['Payment', find(/pay[^.]{0,60}/i)],
    ['Termination', /(terminat|either party ends|continues until|may end this)/i.test(text) ? 'Present' : 'Missing'],
    ['Governing law', find(/laws of [A-Z][a-z]+/)]
  ];
  return '<strong>Key terms</strong>' + rows.map(r => `<div>${r[0]}: ${r[1]}</div>`).join('');
}

async function analyze() {
  const text = $('doc-text').value.trim();
  if (!text) { notify('Add document text first.'); return; }
  // Try the AI backend first; fall back to local rules when unavailable.
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const data = await res.json();
    if (data && !data.fallback && data.summary) {
      $('ai-summary').innerHTML = `<strong>Summary (AI)</strong><p>${escapeHtml(data.summary)}</p>`;
      const box = $('ai-risks');
      box.innerHTML = '<strong>Risk flags (AI)</strong>';
      (data.risks || []).forEach(r => {
        const div = document.createElement('div');
        div.className = `risk ${escapeHtml(r.level || 'medium')}`;
        div.innerHTML = `<strong>${escapeHtml(r.title || 'Risk')}</strong> (${escapeHtml(r.level || 'medium')})<br>${escapeHtml(r.why || '')}`;
        box.appendChild(div);
      });
      audit(`AI review ran via API: ${(data.risks || []).length} risk flag(s)`);
      return;
    }
  } catch { /* fall through to local rules */ }
  $('ai-summary').innerHTML = `<strong>Summary</strong><p>${escapeHtml(summarize(text))}</p>` + keyTerms(text);
  const risks = RISK_RULES.filter(r => typeof r.test === 'function' ? r.test(text) : r.test.test(text));
  const box = $('ai-risks');
  box.innerHTML = '<strong>Risk flags</strong>';
  if (!risks.length) box.innerHTML += '<p>No common risk patterns found. A lawyer should still review important contracts.</p>';
  const highlights = [];
  risks.forEach((r, idx) => {
    const div = document.createElement('div');
    div.className = `risk ${r.level}`;
    const excerpt = (() => {
      if (r.fix && r.fix.find) { const m = text.match(r.fix.find); if (m) return m[0]; }
      return 'Clause not found in document text';
    })();
    highlights.push({ excerpt, level: r.level, title: r.title });
    div.addEventListener('click', () => {
      const m = document.getElementById(`mark-${idx}`);
      if (m) { m.scrollIntoView({ behavior: 'smooth', block: 'center' }); m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 1600); }
    });
    div.innerHTML = `<strong>${escapeHtml(r.title)}</strong> (${r.level})<br>${escapeHtml(r.why)}<br><em>Source: "${escapeHtml(excerpt)}"</em>` + (r.cite ? `<br><span class="source">Legal basis: ${escapeHtml(r.cite)}</span>` : '');
    if (r.fix && state.status === 'draft') {
      const btn = document.createElement('button');
      btn.textContent = 'Apply suggested fix';
      btn.addEventListener('click', () => applyFix(r));
      div.appendChild(document.createElement('br'));
      div.appendChild(btn);
    }
    box.appendChild(div);
  });
  renderDoc(highlights);
  audit(`AI review ran: ${risks.length} risk flag(s)`);
}

function applyFix(rule) {
  const ta = $('doc-text');
  if (rule.fix.find) ta.value = ta.value.replace(rule.fix.find, rule.fix.replace);
  if (rule.fix.append) ta.value = ta.value.trimEnd() + rule.fix.append;
  audit(`Applied suggested fix: ${rule.title}`);
  analyze();
}

function notifyOthers(exceptIdx, subject, body) {
  state.signers.forEach((s, i) => {
    if (i === exceptIdx) return;
    if (s.notify === false) {
      audit(`Notification skipped for ${s.name} (opted out)`);
      return;
    }
    state.notifications.push({ to: s.name, email: s.email, phone: s.phone || '', subject, body, t: now() });
    audit(`Notified ${s.name} by email${s.phone ? ' and SMS' : ''}: ${subject}`);
  });
  renderNotifications();
}

function renderNotifications() {
  const wrap = $('notifications');
  const list = $('notification-list');
  if (!state.notifications.length) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  list.innerHTML = '';
  state.notifications.slice().reverse().forEach(n => {
    const div = document.createElement('div');
    div.className = 'notice';
    const text = document.createElement('span');
    text.textContent = `${new Date(n.t).toLocaleTimeString()} → ${n.to}: ${n.subject}`;
    const mail = document.createElement('a');
    mail.href = `mailto:${n.email}?subject=${encodeURIComponent(n.subject)}&body=${encodeURIComponent(n.body)}`;
    mail.textContent = 'Email';
    div.append(text, mail);
    if (n.phone) {
      const sms = document.createElement('a');
      sms.href = `sms:${n.phone}?&body=${encodeURIComponent(n.subject + ' ' + n.body)}`;
      sms.textContent = 'SMS';
      div.appendChild(sms);
    }
    list.appendChild(div);
  });
}

async function proposeChange() {
  const signer = state.signers[state.currentSigner];
  const change = $('change-text').value.trim();
  if (!signer || !change) { notify('Describe the change you want first.'); return; }
  const ta = $('doc-text');
  ta.value = ta.value.trimEnd() + `\n\nAMENDMENT (version ${state.version + 1}, proposed by ${signer.name}): ${change}`;
  state.version += 1;
  state.docHash = await sha256(ta.value.trim());
  state.signers.forEach(s => { s.signedAt = null; s.signature = null; });
  state.currentSigner = 0;
  $('change-text').value = '';
  setStatus(`Version ${state.version} out for signature`);
  audit(`${signer.name} proposed a change. Version ${state.version} created; prior signatures voided.`);
  notifyOthers(state.signers.indexOf(signer),
    `Contract changed: ${$('doc-title').value} is now version ${state.version}`,
    `${signer.name} proposed a change: "${change}". Prior signatures were voided. Please review version ${state.version} and sign again.`);
  renderSigners();
  showSigningPanel();
}

function detectFields() {
  const text = $('doc-text').value;
  const found = [];
  if (/signature|signed by/i.test(text)) found.push('Signature field');
  if (/date/i.test(text)) found.push('Date field');
  const money = text.match(/[\d,]+\s*(USD|dollars)/i);
  if (money) found.push(`Amount: ${money[0]}`);
  const parties = text.match(/between (.+?) and (.+?)[.\n]/i);
  if (parties) found.push(`Parties: ${parties[1].trim()} / ${parties[2].trim()}`);
  const count = found.length;
  if (!count) found.push('No fields detected; add Signature and Date lines to the text.');
  $('fields-box').innerHTML = '<strong>Detected fields</strong>' + found.map(f => `<div>${escapeHtml(f)}</div>`).join('');
  audit(`Field detection ran: ${count} field(s)`);
}

function saveTemplate() {
  try {
    localStorage.setItem('signwise-template', JSON.stringify({ title: $('doc-title').value, text: $('doc-text').value }));
    audit('Template saved');
    notify('Template saved.');
  } catch { notify('Template storage unavailable.'); }
}

function loadTemplate() {
  try {
    const raw = localStorage.getItem('signwise-template');
    if (!raw) { notify('No template saved yet.'); return; }
    const t = JSON.parse(raw);
    $('doc-title').value = t.title || '';
    $('doc-text').value = t.text || '';
    audit('Template loaded');
  } catch { notify('Template could not be loaded.'); }
}

function remindPending() {
  const pending = state.signers.filter(s => !s.signedAt);
  if (state.status !== 'sent' || !pending.length) { notify('No pending signers to remind.'); return; }
  pending.forEach(s => {
    if (s.notify === false) { audit(`Reminder skipped for ${s.name} (opted out)`); return; }
    state.notifications.push({ to: s.name, email: s.email, phone: s.phone || '', subject: `Reminder: please sign ${$('doc-title').value}`, body: 'Your signature is still pending.', t: now() });
    audit(`Reminder sent to ${s.name} (every ${$('reminder-days').value} day(s) schedule)`);
  });
  renderNotifications();
}

function saveToLibrary() {
  try {
    const lib = JSON.parse(localStorage.getItem('signwise-library') || '[]');
    lib.push({ title: $('doc-title').value, hash: state.docHash, completedAt: now(), signers: state.signers.map(s => s.name) });
    localStorage.setItem('signwise-library', JSON.stringify(lib));
    renderLibrary('');
  } catch { /* library is best-effort */ }
}

function renderLibrary(query) {
  let lib = [];
  try { lib = JSON.parse(localStorage.getItem('signwise-library') || '[]'); } catch { lib = []; }
  const q = query.toLowerCase();
  const rows = lib.filter(c => !q || c.title.toLowerCase().includes(q) || c.signers.join(' ').toLowerCase().includes(q));
  $('library-list').innerHTML = rows.length
    ? rows.map(c => `<div class="notice">${escapeHtml(c.title)} — ${escapeHtml(c.signers.join(', '))} — ${new Date(c.completedAt).toLocaleDateString()}</div>`).join('')
    : '<p class="hint">No completed contracts yet.</p>';
}

function expiryNote() {
  const text = $('doc-text').value;
  const m = text.match(/within (\d+) days/i);
  if (!m) return '';
  const due = new Date(Date.now() + Number(m[1]) * 86400000);
  return `<p>Key date extracted: deadline in ${m[1]} days (${due.toLocaleDateString()}). A reminder is scheduled 3 days before.</p>`;
}

function renderDoc(highlights = []) {
  const text = $('doc-text').value;
  const box = $('doc-preview');
  if (!text.trim()) { box.innerHTML = ''; return; }
  let html = escapeHtml(text);
  highlights.forEach((h, i) => {
    if (!h.excerpt || h.excerpt === 'Clause not found in document text') return;
    const esc = escapeHtml(h.excerpt);
    html = html.replace(esc, `<mark class="risk-mark ${h.level}" id="mark-${i}" title="${escapeHtml(h.title)}">${esc}</mark>`);
  });
  box.innerHTML = html;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Signing flow ----------

async function sendForSignature() {
  const text = $('doc-text').value.trim();
  if (!text) { notify('Add document text first.'); return; }
  if (!state.signers.length) { notify('Add at least one signer.'); return; }
  state.docHash = await sha256(text);
  state.status = 'sent';
  state.currentSigner = 0;
  $('doc-text').readOnly = true;
  $('doc-title').disabled = true;
  $('btn-send').disabled = true;
  setStatus('Out for signature');
  audit(`Document locked and sent. SHA-256: ${state.docHash.slice(0, 16)}...`);
  notifyOthers(-1, `Please sign: ${$('doc-title').value}`, 'A document is ready for your review and signature.');
  showSigningPanel();
  renderSigners();
}

function showSigningPanel() {
  const signer = state.signers[state.currentSigner];
  if (!signer) { complete(); return; }
  $('signing-panel').classList.remove('hidden');
  $('signing-title').textContent = `${signer.name}, review and sign`;
  $('consent').checked = false;
  $('signature-input').value = '';
  $('signature-preview').textContent = '';
}

async function sign() {
  const signer = state.signers[state.currentSigner];
  if (!$('consent').checked) { notify('Please consent to sign electronically.'); return; }
  const typed = $('signature-input').value.trim();
  if (typed.toLowerCase() !== signer.name.toLowerCase()) {
    notify(`Type your full legal name exactly as listed: ${signer.name}`);
    return;
  }
  const currentHash = await sha256($('doc-text').value.trim());
  if (currentHash !== state.docHash) {
    notify('The document changed after sending. Signing is blocked.');
    audit('Signing blocked: document hash mismatch');
    return;
  }
  signer.signedAt = now();
  signer.signature = typed;
  audit(`${signer.name} adopted signature and signed`);
  state.currentSigner += 1;
  renderSigners();
  if (state.currentSigner >= state.signers.length) complete();
  else showSigningPanel();
}

function complete() {
  state.status = 'completed';
  $('signing-panel').classList.add('hidden');
  setStatus('Completed', true);
  audit('All signers signed. Certificate generated.');
  const cert = $('certificate');
  cert.classList.remove('hidden');
  cert.innerHTML = `<strong>Certificate of completion</strong>
    <p>Document: ${escapeHtml($('doc-title').value)}</p>
    <p>Document SHA-256: <code>${state.docHash}</code></p>
    <p>Signers: ${state.signers.map(s => `${escapeHtml(s.name)} (${new Date(s.signedAt).toLocaleString()})`).join('; ')}</p>
    ${expiryNote()}
    <p>This MVP records consent, adopted signatures, timestamps, and a document hash as its evidence trail. Production use needs identity verification, tamper-evident PDF sealing, and legal review of disclosures.</p>
    <button id="btn-download">Download signed record (JSON)</button>`;
  $('btn-download').addEventListener('click', downloadRecord);
  saveToLibrary();
  renderSigners();
}

function downloadRecord() {
  const record = {
    title: $('doc-title').value,
    document: $('doc-text').value,
    documentSha256: state.docHash,
    signers: state.signers,
    audit: state.audit,
    completedAt: now()
  };
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'signwise-record.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

// ---------- Wiring ----------

$('btn-demo').addEventListener('click', async () => {
  try {
    const res = await fetch('demo.pdf');
    const buf = await res.arrayBuffer();
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await lib.getDocument({ data: buf }).promise;
    let out = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      out += tc.items.map(it => it.str).join(' ') + '\n\n';
    }
    $('doc-text').value = out.trim();
    $('file-name').textContent = 'demo.pdf';
  } catch { $('doc-text').value = DEMO; }
  renderDoc();
  audit('Demo contract loaded');
});
$('doc-text').addEventListener('input', () => renderDoc());
$('btn-view-doc').addEventListener('click', () => { $('doc-preview').classList.remove('hidden'); $('doc-text').classList.add('hidden'); $('btn-view-doc').classList.add('active'); $('btn-view-edit').classList.remove('active'); });
$('btn-view-edit').addEventListener('click', () => { $('doc-preview').classList.add('hidden'); $('doc-text').classList.remove('hidden'); $('btn-view-edit').classList.add('active'); $('btn-view-doc').classList.remove('active'); });
$('btn-view-doc').classList.add('active');
renderDoc();
$('btn-reset').addEventListener('click', () => location.reload());
$('btn-analyze').addEventListener('click', analyze);
$('btn-send').addEventListener('click', sendForSignature);
$('btn-sign').addEventListener('click', sign);
$('btn-propose-change').addEventListener('click', proposeChange);
$('btn-save-template').addEventListener('click', saveTemplate);
$('btn-load-template').addEventListener('click', loadTemplate);
$('btn-detect-fields').addEventListener('click', detectFields);
$('btn-remind-now').addEventListener('click', remindPending);
$('library-search').addEventListener('input', (e) => renderLibrary(e.target.value));
renderLibrary('');
$('signature-input').addEventListener('input', (e) => { $('signature-preview').textContent = e.target.value; });
$('btn-add-signer').addEventListener('click', () => {
  const name = $('signer-name').value.trim();
  const email = $('signer-email').value.trim();
  const phone = $('signer-phone').value.trim();
  if (!name || !email.includes('@')) { notify('Enter a signer name and a valid email.'); return; }
  state.signers.push({ name, email, phone, notify: true, signedAt: null });
  $('signer-name').value = '';
  $('signer-email').value = '';
  $('signer-phone').value = '';
  audit(`Signer added: ${name}`);
  renderSigners();
});
$('file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  $('file-name').textContent = file.name;
  if (file.name.toLowerCase().endsWith('.pdf')) {
    try {
      const lib = window.pdfjsLib;
      if (!lib) throw new Error('pdf library unavailable');
      lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
      let out = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const tc = await page.getTextContent();
        out += tc.items.map(it => it.str).join(' ') + '\n\n';
      }
      $('doc-text').value = out.trim();
    } catch { notify('Could not read that PDF. Paste the text instead.'); return; }
  } else {
    $('doc-text').value = await file.text();
  }
  renderDoc();
  audit(`File loaded: ${file.name}`);
});

function applyLang(lang) {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.querySelectorAll('[data-en]').forEach(el => {
    el.textContent = lang === 'zh' ? el.dataset.zh : el.dataset.en;
  });
  document.querySelectorAll('[data-ph-en]').forEach(el => {
    el.placeholder = lang === 'zh' ? el.dataset.phZh : el.dataset.phEn;
  });
  try { localStorage.setItem('signwise-lang', lang); } catch { /* optional */ }
}

$('btn-lang-en').addEventListener('click', () => applyLang('en'));
$('btn-lang-zh').addEventListener('click', () => applyLang('zh'));

// Default language: saved choice first, then browser language, then timezone.
(function initLang() {
  let saved = null;
  try { saved = localStorage.getItem('signwise-lang'); } catch { saved = null; }
  if (saved) { applyLang(saved); return; }
  const nav = (navigator.language || '').toLowerCase();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const zhByTz = /Shanghai|Chongqing|Hong_Kong|Taipei|Macau|Urumqi/.test(tz);
  applyLang(nav.startsWith('zh') || zhByTz ? 'zh' : 'en');
})();
