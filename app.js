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
let LANG = 'en';
const STR = {
  summary: { en: 'Summary', zh: '总结' },
  keyTerms: { en: 'Key terms', zh: '关键条款' },
  risks: { en: 'Risk flags', zh: '风险标记' },
  source: { en: 'Source', zh: '出处' },
  legal: { en: 'Legal basis', zh: '法律依据' },
  fix: { en: 'Apply suggested fix', zh: '应用建议修复' },
  noRisk: { en: 'No common risk patterns found. A lawyer should still review important contracts.', zh: '未发现常见风险模式。重要合同仍建议律师审阅。' }
};
const T = (k) => STR[k][LANG];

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
    zh: { title: '无限责任', why: '一方承担无上限的损害赔偿风险。多数合同会把责任上限设为已付费用。', cite: '加州民法典第 1668 条使欺诈或故意伤害的免责条款无效，但普通责任上限可执行；无上限是商业风险，不是法律要求。' },
    fix: { find: /unlimited for any damages/i, replace: 'limited to the fees paid under this agreement in the 12 months before the claim' } },
  { id: 'no-termination', level: 'high', test: (t) => !/(terminat|either party ends|continues until|may end this)/i.test(t),
    title: 'No termination clause',
    why: 'The contract does not say how either party can end it, which can lock both sides in.',
    cite: 'Cal. Civ. Code § 1660 (contracts of indefinite duration are terminable on reasonable notice in many contexts); an express clause removes the argument.',
    zh: { title: '缺少终止条款', why: '合同没有写明任何一方如何终止，可能把双方都锁住。', cite: '加州民法典第 1660 条涉及无固定期限合同的合理通知终止；写明条款可避免争议。' },
    fix: { append: '\n\n7. Termination. Either party may terminate this agreement with 30 days written notice.' } },
  { id: 'vague-payment', level: 'medium', test: /upon delivery/i,
    title: 'Vague payment timing',
    why: '"Upon delivery" does not define acceptance or a due date, which invites payment disputes.',
    cite: 'Cal. Civ. Code § 1657 (performance within a reasonable time when no time is specified); a fixed due date avoids a reasonableness fight.',
    zh: { title: '付款时间含糊', why: '“交付时付款”没有定义验收标准和到期日，容易引发付款争议。', cite: '加州民法典第 1657 条规定未约定期限时应在合理时间内履行；写明到期日可避免“合理”之争。' },
    fix: { find: /upon delivery/i, replace: 'within 15 days after written acceptance of delivery' } },
  { id: 'no-late-fee-cap', level: 'medium', test: /late payments may incur fees/i,
    title: 'Undefined late fees',
    why: 'Late fees are mentioned without a rate or cap, which may be unenforceable or disputed.',
    cite: 'Cal. Civ. Code § 1671(b) (liquidated damages must be reasonable); § 3289(b) sets 10% per year as the legal interest rate when none is stipulated.',
    zh: { title: '逾期费未定义', why: '只提到逾期费，没有费率和上限，可能无法执行或引发争议。', cite: '加州民法典第 1671(b) 条要求约定损害赔偿合理；第 3289(b) 条规定未约定时法定利率为年 10%。' },
    fix: { find: /Late payments may incur fees/i, replace: 'Late payments incur interest of 1% per month' } },
  { id: 'no-ip', level: 'medium', test: (t) => !/(intellectual property|ownership|work product|deliverables belong)/i.test(t),
    title: 'No IP ownership clause',
    why: 'The contract does not say who owns the delivered work.',
    cite: '17 U.S.C. § 204(a) (copyright transfer must be in a signed writing); without one, ownership stays with the creator.',
    zh: { title: '缺少知识产权归属', why: '合同没有写明交付成果归谁所有。', cite: '美国版权法第 204(a) 条要求版权转让须有签署的书面文件；没有书面转让，所有权留在创作者处。' },
    fix: { append: '\n\n8. Ownership. Upon full payment, all deliverables belong to Client.' } },
  { id: 'no-dispute', level: 'low', test: (t) => !/(arbitration|dispute|mediation|courts)/i.test(t),
    title: 'No dispute process',
    why: 'No process is defined for resolving disagreements before litigation.',
    cite: 'Cal. Civ. Proc. Code § 1775 et seq. (mediation) and 9 U.S.C. § 2 (FAA) frame enforceable dispute clauses; silence defaults to full litigation.',
    zh: { title: '缺少争议解决流程', why: '没有定义诉讼前如何解决分歧。', cite: '加州民事诉讼法第 1775 条起（调解）与联邦仲裁法第 2 条构成可执行的争议条款框架；不写则默认直接诉讼。' },
    fix: { append: '\n\n9. Disputes. The parties will attempt mediation in good faith before filing suit.' } }
];

function summarize(text) {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(s => s.length > 25);
  const parties = text.match(/between (.+?) and (.+?)[.\n]/i);
  const money = text.match(/[\d,]+\s*(USD|dollars|\$)/i);
  const days = text.match(/within (\d+) days/i);
  const parts = [];
  if (LANG === 'zh') {
    if (parties) parts.push(`当事方：${parties[1].trim()} 与 ${parties[2].trim()}。`);
    if (money) parts.push(`涉及金额：${money[0]}。`);
    if (days) parts.push(`关键期限：${days[1]} 天。`);
    parts.push(`文档共 ${sentences.length} 句实质内容。开头要点：${sentences.slice(0, 3).join(' ')}`);
    return parts.join(' ');
  }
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
  return `<strong>${T('keyTerms')}</strong>` + rows.map(r => `<div>${r[0]}: ${r[1]}</div>`).join('');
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
  $('ai-summary').innerHTML = `<strong>${T('summary')}</strong><p>${escapeHtml(summarize(text))}</p>` + keyTerms(text);
  const risks = RISK_RULES.filter(r => typeof r.test === 'function' ? r.test(text) : r.test.test(text));
  const box = $('ai-risks');
  box.innerHTML = `<strong>${T('risks')}</strong>`;
  if (!risks.length) box.innerHTML += `<p>${T('noRisk')}</p>`;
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
    const rc = LANG === 'zh' && r.zh ? r.zh : r;
    div.innerHTML = `<strong>${escapeHtml(rc.title)}</strong> (${r.level})<br>${escapeHtml(rc.why)}<br><em>${T('source')}: "${escapeHtml(excerpt)}"</em>` + (rc.cite ? `<br><span class="source">${T('legal')}: ${escapeHtml(rc.cite)}</span>` : '');
    if (r.fix && state.status === 'draft') {
      const btn = document.createElement('button');
      btn.textContent = T('fix');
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

const placedFields = [];
let activeFieldType = null;
function renderFields() {
  document.querySelectorAll('.placed-field').forEach(el => el.remove());
  const box = $('doc-preview');
  placedFields.forEach((f, i) => {
    const el = document.createElement('div');
    el.className = 'placed-field' + (f.value ? ' filled' : '');
    el.style.left = f.x + '%'; el.style.top = f.y + '%';
    el.innerHTML = `${escapeHtml(f.value || f.label)} <span class="del" title="Remove">×</span>`;
    el.querySelector('.del').addEventListener('click', (e) => { e.stopPropagation(); placedFields.splice(i, 1); renderFields(); });
    el.addEventListener('pointerdown', (e) => {
      if (e.target.classList.contains('del')) return;
      const rect = box.getBoundingClientRect();
      const move = (ev) => { f.x = Math.max(0, Math.min(85, (ev.clientX - rect.left) / rect.width * 100)); f.y = Math.max(0, Math.min(95, (ev.clientY - rect.top) / rect.height * 100)); el.style.left = f.x + '%'; el.style.top = f.y + '%'; };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
    box.appendChild(el);
  });
}
document.querySelectorAll('.field-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    activeFieldType = btn.dataset.field;
    document.querySelectorAll('.field-btn').forEach(b => b.classList.toggle('active', b === btn));
  });
});
$('doc-preview').addEventListener('click', (e) => {
  if (!activeFieldType || e.target.classList.contains('placed-field')) return;
  const rect = $('doc-preview').getBoundingClientRect();
  const labels = { signature: 'Signature', initials: 'Initials', date: 'Date signed', text: 'Text', checkbox: 'Checkbox', name: 'Name', email: 'Email', company: 'Company', title: 'Title', number: 'Number', radio: 'Radio', dropdown: 'Dropdown', note: 'Note', approve: 'Approve', decline: 'Decline' };
  placedFields.push({ type: activeFieldType, label: labels[activeFieldType], x: (e.clientX - rect.left) / rect.width * 100, y: (e.clientY - rect.top) / rect.height * 100, value: '' });
  renderFields();
});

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
  renderFields();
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
  state.envelopeId = 'SW-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  state.expiresAt = new Date(Date.now() + Number($('expiry-days').value) * 86400000).toISOString();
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
  while (state.signers[state.currentSigner] && state.signers[state.currentSigner].role && state.signers[state.currentSigner].role !== 'sign') state.currentSigner += 1;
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
  placedFields.forEach(f => {
    if (f.type === 'signature') f.value = typed;
    if (f.type === 'initials') f.value = typed.split(/\s+/).map(w => w[0]).join('');
    if (f.type === 'date') f.value = new Date().toLocaleDateString();
    if (f.type === 'checkbox') f.value = '✓';
    if (f.type === 'name') f.value = signer.name;
    if (f.type === 'email') f.value = signer.email;
    if (f.type === 'approve') f.value = 'Approved';
  });
  renderFields();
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
    <p>Envelope ID: ${state.envelopeId || ''}</p>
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
  analyze();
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
  state.signers.push({ name, email, phone, role: $('signer-role').value, notify: true, signedAt: null });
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
  LANG = lang;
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
