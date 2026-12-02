/* ══════════════════════════════════════════════════════════════
   보강 문제은행 — 관리자용
   ──────────────────────────────────────────────────────────────
   왜 파일을 따로 뺐나
     admin.html 이 이미 1만 줄이 넘는다. 보강 기능을 거기 다 넣으면
     나중에 한 군데 고치려고 파일을 여는 것조차 부담이 된다.
     그래서 화면 틀(탭·카드)만 admin.html 에 두고 동작은 전부 여기 둔다.

   admin.html 의 공용 함수를 그대로 쓴다
     wkDb()          Firestore 연결
     writeLog()      감사 로그
     customConfirm() 확인 창
     escapeHtmlSafe() HTML 이스케이프
     tabLoad()       탭 캐시 (3분 안에 다시 열면 안 읽음)

   컬렉션: makeupQuestions
     firestore.rules 의 맨 아래 "그 외 모든 컬렉션: 관리자만" 에 걸려
     로그인한 센터 계정만 읽고 쓸 수 있다.

   ⚠️ 학습근로자 응시 화면은 아직 없다. 응시를 붙일 때
      "정답이 들어 있는 이 컬렉션을 학생이 읽게 하면 안 된다"는 점을
      반드시 먼저 풀어야 한다 (작업메모.md 참고).
   ══════════════════════════════════════════════════════════════ */

/* 훈련종목 — 과정이 늘면 여기에 추가한다 */
const MQ_TRACKS = [
  '호텔식음료서비스_L3',
  '식음료서비스_L3',
  '세무회계정보관리_L3',
  '총무인사_L3',
  '양식조리_L4'
];
const MQ_TYPES = ['4지선다', 'OX'];
const MQ_COL = 'makeupQuestions';

let mqAll = [];        // 지금 고른 종목의 문항 전체
let mqParsed = [];     // 일괄 등록 미리보기 결과
let mqEditId = '';     // 수정 중인 문서 ID

/* ── 화면 처음 열 때 ── */
async function loadMakeupBank() {
  const sel = document.getElementById('mq-track');
  if (sel && !sel.options.length) {
    sel.innerHTML = MQ_TRACKS.map(t => `<option value="${t}">${t}</option>`).join('');
    const saved = localStorage.getItem('mqTrack');
    if (saved && MQ_TRACKS.includes(saved)) sel.value = saved;
  }
  const tsel = document.getElementById('mq-type');
  if (tsel && !tsel.options.length) {
    tsel.innerHTML = MQ_TYPES.map(t => `<option value="${t}">${t}</option>`).join('');
  }
  await mqLoadList();
  await loadMakeupRecords();
}

/* ── 목록 읽기 (고른 종목만) ──
   종목으로 걸러서 읽는다. 문항이 수백 개로 늘어도
   다른 종목까지 통째로 읽어오지 않게 하기 위함이다. */
async function mqLoadList() {
  const box = document.getElementById('mq-list');
  if (!box) return;
  const track = document.getElementById('mq-track').value;
  localStorage.setItem('mqTrack', track);
  box.innerHTML = '<div class="c-loading">🧪 문항을 불러오는 중...</div>';
  try {
    const db = await wkDb();
    const { collection, getDocs, query, where } =
      await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    const snap = await getDocs(query(collection(db, MQ_COL), where('track', '==', track)));
    mqAll = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    mqAll.sort((a, b) => String(a.qid || '').localeCompare(String(b.qid || ''), 'ko'));
    mqFillUnitFilter();
    mqRender();
  } catch (e) {
    box.innerHTML = `<div class="result-box error" style="display:block;">❌ 불러오지 못했어요: ${escapeHtmlSafe(e.message)}</div>`;
  }
}

/* 능력단위 거르개 — 지금 종목에 실제로 있는 능력단위만 채운다 */
function mqFillUnitFilter() {
  const sel = document.getElementById('mq-filter-unit');
  if (!sel) return;
  const cur = sel.value;
  const units = [...new Map(mqAll.map(q => [q.unitCode, q.unitName])).entries()]
    .sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'ko'));
  sel.innerHTML = '<option value="">전체 능력단위</option>' +
    units.map(([c, n]) => `<option value="${escapeHtmlSafe(c)}">${escapeHtmlSafe(n)} (${mqAll.filter(q => q.unitCode === c).length})</option>`).join('');
  if (cur) sel.value = cur;
}

function mqRender() {
  const box = document.getElementById('mq-list');
  const unit = document.getElementById('mq-filter-unit').value;
  const kw = (document.getElementById('mq-search').value || '').trim().toLowerCase();
  const onlyOff = document.getElementById('mq-only-off').checked;

  let list = mqAll;
  if (unit) list = list.filter(q => q.unitCode === unit);
  if (onlyOff) list = list.filter(q => q.active === false);
  if (kw) list = list.filter(q =>
    String(q.question || '').toLowerCase().includes(kw) ||
    String(q.qid || '').toLowerCase().includes(kw) ||
    String(q.unitName || '').toLowerCase().includes(kw));

  const on = mqAll.filter(q => q.active !== false).length;
  document.getElementById('mq-count').innerHTML =
    `전체 <b>${mqAll.length}</b>문항 · 사용 중 <b>${on}</b> · 중지 <b>${mqAll.length - on}</b>` +
    (list.length !== mqAll.length ? ` · <span style="color:#1A6FB3;">보이는 것 ${list.length}</span>` : '');

  if (!list.length) {
    box.innerHTML = `<div style="padding:28px;text-align:center;color:#6B7480;font-size:13px;">
      ${mqAll.length ? '조건에 맞는 문항이 없어요.' : '아직 등록된 문항이 없어요. 아래에서 일괄 등록해 보세요.'}</div>`;
    return;
  }
  box.innerHTML = list.map(q => {
    const off = q.active === false;
    const ans = (q.options || [])[(q.answer || 1) - 1] || '';
    return `<div class="mq-row${off ? ' off' : ''}">
      <div class="mq-main">
        <div class="mq-meta">
          <span class="mq-id">${escapeHtmlSafe(q.qid || '')}</span>
          <span class="mq-unit">${escapeHtmlSafe(q.unitName || '')}</span>
          <span class="mq-type">${escapeHtmlSafe(q.type || '')}</span>
          ${off ? '<span class="mq-off">사용중지</span>' : ''}
        </div>
        <div class="mq-q">${escapeHtmlSafe(q.question || '')}</div>
        <div class="mq-a">정답 ${q.answer} · ${escapeHtmlSafe(ans)}</div>
      </div>
      <div class="mq-btns">
        <button class="btn-mini" onclick="mqPreview('${q.id}')">👁️ 미리보기</button>
        <button class="btn-mini" onclick="mqEdit('${q.id}')">✏️ 수정</button>
        <button class="btn-mini" onclick="mqToggle('${q.id}')">${off ? '▶️ 사용' : '⏸️ 중지'}</button>
      </div>
    </div>`;
  }).join('');
}

/* ── 미리보기 — 학생에게 보이는 모습 그대로 ── */
function mqPreview(id) {
  const q = mqAll.find(x => x.id === id);
  if (!q) return;
  const opts = (q.options || []).filter(Boolean).map((o, i) => {
    const ok = (i + 1) === q.answer;
    return `<div class="mq-pv-opt${ok ? ' ok' : ''}">
      <span class="mq-pv-no">${i + 1}</span>${escapeHtmlSafe(o)}${ok ? ' <b>← 정답</b>' : ''}</div>`;
  }).join('');
  customConfirm({
    title: `미리보기 — ${q.qid || ''}`,
    message: `<div style="text-align:left;font-size:13.5px;line-height:1.7;">
        <div style="font-size:11.5px;color:#6B7480;margin-bottom:8px;">
          ${escapeHtmlSafe(q.unitName || '')} · ${escapeHtmlSafe(q.unitCode || '')} · ${escapeHtmlSafe(q.type || '')}</div>
        <div style="font-weight:700;margin-bottom:10px;">${escapeHtmlSafe(q.question || '')}</div>
        ${opts}
        <div style="margin-top:12px;padding:10px 12px;background:#F5F7F9;border-radius:8px;font-size:12.5px;color:#37404B;">
          <b>해설</b><br>${escapeHtmlSafe(q.explanation || '(없음)')}</div>
      </div>`,
    confirmText: '닫기', cancelText: ''
  });
}

/* ── 사용 / 중지 ──
   지우지 않고 끄기만 한다. 이미 출제된 회차의 기록이
   "문항이 사라진 상태"가 되면 나중에 채점 근거를 못 밝힌다. */
async function mqToggle(id) {
  const q = mqAll.find(x => x.id === id);
  if (!q) return;
  const off = q.active === false;
  try {
    const db = await wkDb();
    const { doc, updateDoc, serverTimestamp } =
      await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    await updateDoc(doc(db, MQ_COL, id), { active: off, updatedAt: serverTimestamp() });
    await writeLog('update', 'makeupQuestion', id, `문항 ${off ? '사용' : '사용중지'}: ${q.qid}`);
    q.active = off;
    mqRender();
    mqResult(`✅ ${q.qid} 를 ${off ? '다시 사용' : '사용중지'}했어요`, 'success');
  } catch (e) { mqResult('❌ 오류: ' + e.message, 'error'); }
}

/* ── 개별 등록 · 수정 ── */
function mqOnTypeChange() {
  const ox = document.getElementById('mq-type').value === 'OX';
  document.getElementById('mq-opt-4').style.display = ox ? 'none' : '';
  document.getElementById('mq-opt-ox').style.display = ox ? '' : 'none';
  document.getElementById('mq-ans-hint').textContent = ox ? '1=O, 2=X' : '1~4 중 정답 번호';
}

function mqEdit(id) {
  const q = mqAll.find(x => x.id === id);
  if (!q) return;
  mqEditId = id;
  document.getElementById('mq-f-qid').value = q.qid || '';
  document.getElementById('mq-f-code').value = q.unitCode || '';
  document.getElementById('mq-f-name').value = q.unitName || '';
  document.getElementById('mq-type').value = q.type || '4지선다';
  mqOnTypeChange();
  document.getElementById('mq-f-question').value = q.question || '';
  for (let i = 1; i <= 4; i++) document.getElementById('mq-f-o' + i).value = (q.options || [])[i - 1] || '';
  document.getElementById('mq-f-answer').value = q.answer || 1;
  document.getElementById('mq-f-exp').value = q.explanation || '';
  document.getElementById('mqSaveBtn').textContent = '💾 수정 저장';
  document.getElementById('mqCancelBtn').style.display = '';
  document.getElementById('mq-form-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function mqCancelEdit() {
  mqEditId = '';
  ['mq-f-qid', 'mq-f-code', 'mq-f-name', 'mq-f-question', 'mq-f-exp',
   'mq-f-o1', 'mq-f-o2', 'mq-f-o3', 'mq-f-o4'].forEach(i => document.getElementById(i).value = '');
  document.getElementById('mq-f-answer').value = 1;
  document.getElementById('mqSaveBtn').textContent = '➕ 문항 추가';
  document.getElementById('mqCancelBtn').style.display = 'none';
}

async function mqSave() {
  const track = document.getElementById('mq-track').value;
  const type = document.getElementById('mq-type').value;
  const qid = document.getElementById('mq-f-qid').value.trim();
  const unitCode = document.getElementById('mq-f-code').value.trim();
  const unitName = document.getElementById('mq-f-name').value.trim();
  const question = document.getElementById('mq-f-question').value.trim();
  const explanation = document.getElementById('mq-f-exp').value.trim();
  const answer = parseInt(document.getElementById('mq-f-answer').value, 10);
  const options = type === 'OX' ? ['O', 'X']
    : [1, 2, 3, 4].map(i => document.getElementById('mq-f-o' + i).value.trim());

  const bad = mqValidate({ qid, unitCode, unitName, type, question, options, answer, explanation });
  if (bad) { mqResult('⚠️ ' + bad, 'error'); return; }
  if (!mqEditId && mqAll.some(q => q.qid === qid)) {
    mqResult(`⚠️ 문항ID ${qid} 가 이미 있어요`, 'error'); return;
  }
  try {
    const db = await wkDb();
    const { collection, addDoc, doc, updateDoc, serverTimestamp } =
      await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    const data = { track, qid, unitCode, unitName, type, question, options, answer, explanation };
    if (mqEditId) {
      await updateDoc(doc(db, MQ_COL, mqEditId), { ...data, updatedAt: serverTimestamp() });
      await writeLog('update', 'makeupQuestion', mqEditId, `문항 수정: ${qid}`);
      mqResult('✅ 수정했어요', 'success');
    } else {
      const ref = await addDoc(collection(db, MQ_COL), { ...data, active: true, createdAt: serverTimestamp() });
      await writeLog('create', 'makeupQuestion', ref.id, `문항 등록: ${qid}`);
      mqResult('✅ 문항을 추가했어요', 'success');
    }
    mqCancelEdit();
    await mqLoadList();
  } catch (e) { mqResult('❌ 오류: ' + e.message, 'error'); }
}

/* 한 문항이 쓸 만한지 본다. 등록할 때와 일괄 등록 미리보기에서 같이 쓴다. */
function mqValidate(q) {
  if (!q.qid) return '문항ID를 적어주세요';
  if (!q.unitCode || !q.unitName) return '능력단위 코드와 이름을 적어주세요';
  if (!q.question) return '문제를 적어주세요';
  if (!MQ_TYPES.includes(q.type)) return `문항유형은 ${MQ_TYPES.join(' 또는 ')} 여야 해요`;
  const n = q.type === 'OX' ? 2 : 4;
  const sel = (q.options || []).slice(0, n);
  if (sel.length !== n || sel.some(s => !String(s || '').trim())) return `선지 ${n}개를 모두 채워주세요`;
  if (new Set(sel).size !== n) return '선지에 똑같은 것이 있어요';
  if (!(q.answer >= 1 && q.answer <= n)) return `정답 번호는 1~${n} 사이여야 해요`;
  if (!q.explanation) return '해설을 적어주세요 (학생이 오답 확인할 때 봅니다)';
  return '';
}

/* ── 일괄 등록 ──
   능력단위 마스터와 같은 방식: 엑셀·CSV 를 그대로 붙여넣는다.
   CSV 파일을 고르면 내용을 읽어 같은 칸에 넣어준다. */
function mqPickFile(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = e => {
    document.getElementById('mq-bulk').value = String(e.target.result || '').replace(/^﻿/, '');
    mqResult(`📄 ${f.name} 을 불러왔어요. 아래 미리보기를 눌러주세요.`, 'success');
  };
  r.readAsText(f, 'utf-8');
  input.value = '';
}

/* 쉼표·탭 어느 쪽이든 받고, 따옴표로 묶인 칸 안의 쉼표는 지킨다 */
function mqSplitRow(line, sep) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q;
    } else if (c === sep && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(s => s.trim());
}

/* 한 줄 = 한 칸에 줄바꿈이 들어갈 수 있으므로 따옴표를 세어가며 자른다 */
function mqSplitLines(raw) {
  const lines = []; let cur = ''; let q = false;
  for (const ch of raw) {
    if (ch === '"') q = !q;
    if (ch === '\n' && !q) { lines.push(cur.replace(/\r$/, '')); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) lines.push(cur.replace(/\r$/, ''));
  return lines.filter(l => l.trim());
}

function mqPreviewBulk() {
  const raw = document.getElementById('mq-bulk').value.replace(/^﻿/, '').trim();
  const box = document.getElementById('mq-bulk-preview');
  mqParsed = [];
  if (!raw) { box.innerHTML = '<div class="result-box error" style="display:block;">붙여넣은 내용이 없어요</div>'; return; }

  const track = document.getElementById('mq-track').value;
  let lines = mqSplitLines(raw);
  const sep = (lines[0].match(/\t/g) || []).length >= 5 ? '\t' : ',';
  // 머리글 줄은 건너뛴다
  if (/문항ID|문항\s*id/i.test(lines[0])) lines = lines.slice(1);

  const ok = [], skip = [];
  const seen = new Set(mqAll.map(q => q.qid));
  lines.forEach((line, i) => {
    const c = mqSplitRow(line, sep);
    if (c.length < 12) { skip.push(`${i + 1}행: 칸이 ${c.length}개뿐이에요 (13개 필요)`); return; }
    const q = {
      track, qid: c[0], unitCode: c[2], unitName: c[3], type: c[4], question: c[5],
      options: c[4] === 'OX' ? ['O', 'X'] : [c[6], c[7], c[8], c[9]],
      answer: parseInt(c[10], 10), explanation: c[11],
      active: (c[12] || 'Y').toUpperCase() !== 'N'
    };
    const bad = mqValidate(q);
    if (bad) { skip.push(`${i + 1}행 "${q.qid || '?'}": ${bad}`); return; }
    if (seen.has(q.qid)) { skip.push(`${i + 1}행 "${q.qid}": 이미 등록된 문항ID`); return; }
    seen.add(q.qid); ok.push(q);
  });
  mqParsed = ok;

  const units = [...new Set(ok.map(q => q.unitName))];
  box.innerHTML = `
    <div class="mq-pv-sum">
      <div><b>${ok.length}</b>문항 등록 가능 · 능력단위 <b>${units.length}</b>개
        ${skip.length ? ` · <span style="color:#B4453C;">건너뜀 ${skip.length}</span>` : ''}</div>
      ${units.length ? `<div style="font-size:12px;color:#6B7480;margin-top:6px;">${units.map(u => escapeHtmlSafe(u)).join(' · ')}</div>` : ''}
    </div>
    ${skip.length ? `<div class="result-box error" style="display:block;font-size:12px;text-align:left;">
        ${skip.slice(0, 10).map(s => escapeHtmlSafe(s)).join('<br>')}${skip.length > 10 ? '<br>…' : ''}</div>` : ''}
    ${ok.length ? `<div style="margin-top:10px;max-height:240px;overflow:auto;border:1px solid #E3E7EB;border-radius:8px;">
        ${ok.slice(0, 50).map(q => `<div style="padding:8px 12px;border-bottom:1px solid #F0F2F4;font-size:12.5px;">
          <b>${escapeHtmlSafe(q.qid)}</b> <span style="color:#6B7480;">${escapeHtmlSafe(q.unitName)} · ${escapeHtmlSafe(q.type)}</span><br>
          ${escapeHtmlSafe(q.question)}</div>`).join('')}
      </div>` : ''}`;
}

async function mqBulkAdd() {
  if (!mqParsed.length) { mqResult('먼저 미리보기를 눌러주세요', 'error'); return; }
  const track = document.getElementById('mq-track').value;
  if (!await customConfirm({
    title: '문항 일괄 등록',
    message: `<b>${track}</b> 에 <b>${mqParsed.length}문항</b>을 등록할까요?`,
    confirmText: '📥 등록'
  })) return;

  const btn = document.getElementById('mqBulkBtn');
  btn.disabled = true;
  try {
    const db = await wkDb();
    const { collection, writeBatch, doc, serverTimestamp } =
      await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    // 한 번에 500개까지만 묶을 수 있어 400개씩 끊는다
    for (let i = 0; i < mqParsed.length; i += 400) {
      const batch = writeBatch(db);
      mqParsed.slice(i, i + 400).forEach(q => {
        batch.set(doc(collection(db, MQ_COL)), { ...q, createdAt: serverTimestamp() });
      });
      await batch.commit();
      btn.textContent = `등록 중... ${Math.min(i + 400, mqParsed.length)}/${mqParsed.length}`;
    }
    await writeLog('create', 'makeupQuestion', 'bulk', `문항 일괄 등록 ${mqParsed.length}개 (${track})`);
    mqResult(`✅ ${mqParsed.length}문항을 등록했어요`, 'success');
    document.getElementById('mq-bulk').value = '';
    document.getElementById('mq-bulk-preview').innerHTML = '';
    mqParsed = [];
    await mqLoadList();
  } catch (e) {
    mqResult('❌ 오류: ' + e.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = '📥 등록';
  }
}

/* 붙여넣을 양식을 내려받게 해준다 — 칸 순서를 외우지 않아도 되도록 */
function mqDownloadTemplate() {
  const head = ['문항ID','훈련종목','능력단위코드','능력단위명','문항유형','문제',
                '선지1','선지2','선지3','선지4','정답번호','해설','사용여부'];
  const sample = [
    ['HF-001','호텔식음료서비스_L3','LM1203020404_13v1','연회 행사 준비','4지선다',
     '연회 행사의 세부 사항을 기록하여 관련 부서에 배부하는 핵심 문서는?',
     '재고 조사표','연회 행사 지시서(BEO)','좌석 배치도','변경 요청서','2',
     'BEO 는 고객과 합의된 내용을 담아 관련 부서에 배부하는 기준 문서입니다.','Y'],
    ['HF-002','호텔식음료서비스_L3','LM1203020404_13v1','연회 행사 준비','OX',
     '재고 관리비는 재고 자산 총액의 약 30% 정도로 본다.',
     'O','X','','','1','재고 관리비는 재고 자산 총액의 30% 정도로 봅니다.','Y']
  ];
  const esc = v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
  const csv = '﻿' + [head, ...sample].map(r => r.map(esc).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = '보강_문제은행_양식.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ══════════════════════════════════════════════════════════════
   보강 제출 현황 — 학습근로자가 makeup.html 에서 낸 기록
   ──────────────────────────────────────────────────────────────
   컬렉션: makeupRecords (학생은 제출만, 센터만 열람 — firestore.rules 참고)
     kind 'attempt' = 응시 결과 / kind 'task' = 과제
   ══════════════════════════════════════════════════════════════ */
const MR_COL = 'makeupRecords';
let mrAll = [];

async function loadMakeupRecords() {
  const box = document.getElementById('mr-list');
  if (!box) return;
  box.innerHTML = '<div class="c-loading">📥 제출 기록을 불러오는 중...</div>';
  try {
    const db = await wkDb();
    const { collection, getDocs, query, orderBy, limit } =
      await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    let snap;
    try {
      // 최근 것부터 300건. 기록이 쌓여도 읽기 비용이 무한정 늘지 않게 막는다.
      snap = await getDocs(query(collection(db, MR_COL), orderBy('createdAt', 'desc'), limit(300)));
    } catch (_) {
      snap = await getDocs(collection(db, MR_COL));
    }
    mrAll = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    mrAll.sort((a, b) => (mrSec(b) - mrSec(a)));
    mrRender();
  } catch (e) {
    box.innerHTML = `<div class="result-box error" style="display:block;">❌ 불러오지 못했어요: ${escapeHtmlSafe(e.message)}</div>`;
  }
}

function mrSec(r) { return (r.createdAt && r.createdAt.seconds) ? r.createdAt.seconds : 0; }
function mrDate(r) {
  const s = mrSec(r);
  if (!s) return '-';
  const d = new Date(s * 1000);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
       + ` ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function mrRender() {
  const box = document.getElementById('mr-list');
  const kw = (document.getElementById('mr-search').value || '').trim().toLowerCase();
  const kind = document.getElementById('mr-kind').value;

  let list = mrAll;
  if (kind) list = list.filter(r => r.kind === kind);
  if (kw) list = list.filter(r =>
    String(r.name || '').toLowerCase().includes(kw) ||
    String(r.firm || '').toLowerCase().includes(kw));

  const at = mrAll.filter(r => r.kind === 'attempt');
  const people = new Set(mrAll.map(r => `${r.firm}|${r.name}`));
  document.getElementById('mr-count').innerHTML =
    `제출 <b>${mrAll.length}</b>건 · 응시 <b>${at.length}</b> (합격 <b>${at.filter(r => r.passed).length}</b>) · `
    + `과제 <b>${mrAll.length - at.length}</b> · 사람 <b>${people.size}</b>명`
    + (list.length !== mrAll.length ? ` · <span style="color:#1A6FB3;">보이는 것 ${list.length}</span>` : '');

  // ⚠️ 일괄삭제 버튼 갱신은 목록이 비었을 때도 반드시 해야 한다.
  //    안 그러면 거르개를 바꿔 아무것도 안 보이는데도 버튼이 '직전 대상'을 들고 남아
  //    화면에 없는 기록을 지워버린다.
  const del = document.getElementById('mr-del-shown');
  if (del) {
    del.style.display = list.length ? '' : 'none';
    del.textContent = `🗑️ 지금 보이는 ${list.length}건 삭제`;
    del.dataset.ids = list.map(r => r.id).join(',');
  }

  if (!list.length) {
    box.innerHTML = `<div style="padding:26px;text-align:center;color:#6B7480;font-size:13px;">
      ${mrAll.length ? '조건에 맞는 기록이 없어요.' : '아직 제출된 기록이 없어요.'}</div>`;
    return;
  }
  box.innerHTML = list.map(r => {
    const isAt = r.kind === 'attempt';
    const tag = isAt
      ? `<span class="mq-type" style="background:${r.passed ? '#E9F2EC' : '#FBECEA'};color:${r.passed ? '#2F7D5B' : '#B4453C'};">
           ${r.score}점 · ${r.passed ? '합격' : '불합격'}</span>`
      : `<span class="mq-unit">과제 제출</span>` +
        (r.mode === 'task' ? `<span class="mq-type" style="background:#F5F0E5;color:#8A6A24;">과제만</span>` : '');
    return `<div class="mq-row">
      <div class="mq-main">
        <div class="mq-meta">
          <span class="mq-id">${escapeHtmlSafe(r.name || '')}</span>
          <span class="mq-unit">${escapeHtmlSafe(r.firm || '')}</span>
          ${tag}
          <span style="font-size:11px;color:#8B95A1;">${mrDate(r)}</span>
        </div>
        <div class="mq-a">${isAt
          ? `${r.attempt || 1}회차 · ${r.correct}/${r.total}문항` +
            (r.wrongUnits && r.wrongUnits.length
              ? ` · 약한 곳: ${escapeHtmlSafe(r.wrongUnits.slice(0, 3).join(', '))}` : ' · 전 문항 정답')
          : (r.mode === 'task'
              ? `평가 없이 과제만 · 글자수 ${(r.lengths || []).join('/')}`
              : `이수번호 ${escapeHtmlSafe(r.certNo || '-')} · 평가 ${r.score != null ? r.score + '점' : '-'} · ` +
                `글자수 ${(r.lengths || []).join('/')}`)}</div>
      </div>
      <div class="mq-btns">
        <button class="btn-mini mini-btn" onclick="mrOpen('${r.id}')">👁️ 자세히</button>
        <button class="btn-mini mini-btn" onclick="mrPrint('${r.id}')">🖨️ 인쇄</button>
        <button class="btn-mini mini-btn mr-del" onclick="mrDelete('${r.id}')">🗑️ 삭제</button>
      </div>
    </div>`;
  }).join('');
}

/* ── 삭제 ──
   연습으로 넣어 본 기록을 치우는 용도다.
   되돌릴 수 없으므로 무엇을 지우는지 보여주고 한 번 더 묻는다. */
async function mrDelete(id) {
  const r = mrAll.find(x => x.id === id);
  if (!r) return;
  const what = r.kind === 'attempt'
    ? `응시 결과 (${r.score}점 · ${r.attempt || 1}회차)` : '과제';
  if (!await customConfirm({
    title: '이 기록을 지울까요?',
    message: `<b>${escapeHtmlSafe(r.name)}</b> · ${escapeHtmlSafe(r.firm)}<br>
              ${what} · ${mrDate(r)}<br><br>
              <span style="color:#B4453C;">지우면 되돌릴 수 없습니다.</span>`,
    confirmText: '🗑️ 삭제'
  })) return;
  try {
    const db = await wkDb();
    const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    await deleteDoc(doc(db, MR_COL, id));
    await writeLog('delete', 'makeupRecord', id, `보강 기록 삭제: ${r.name} (${r.firm}) ${r.kind}`);
    mrAll = mrAll.filter(x => x.id !== id);
    mrRender();
    mqResult('✅ 기록을 지웠어요', 'success');
  } catch (e) { mqResult('❌ 오류: ' + e.message, 'error'); }
}

/* 거르개로 추린 것만 한꺼번에 지운다 — 연습 기록을 이름으로 찾아 치울 때 쓴다 */
async function mrDeleteShown() {
  const btn = document.getElementById('mr-del-shown');
  const ids = (btn.dataset.ids || '').split(',').filter(Boolean);
  if (!ids.length) return;
  const rows = ids.map(i => mrAll.find(x => x.id === i)).filter(Boolean);
  const who = [...new Set(rows.map(r => `${r.name}(${r.firm})`))];
  if (!await customConfirm({
    title: `${ids.length}건을 한꺼번에 지울까요?`,
    message: `대상 — ${escapeHtmlSafe(who.slice(0, 8).join(', '))}${who.length > 8 ? ' 외' : ''}<br><br>
              <span style="color:#B4453C;"><b>지우면 되돌릴 수 없습니다.</b></span><br>
              <small>거르개로 추려 둔 것만 지웁니다. 전체를 지우려는 게 아닌지 확인해주세요.</small>`,
    confirmText: `🗑️ ${ids.length}건 삭제`
  })) return;
  btn.disabled = true;
  try {
    const db = await wkDb();
    const { doc, writeBatch } = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js');
    for (let i = 0; i < ids.length; i += 400) {
      const batch = writeBatch(db);
      ids.slice(i, i + 400).forEach(id => batch.delete(doc(db, MR_COL, id)));
      await batch.commit();
    }
    await writeLog('delete', 'makeupRecord', 'bulk', `보강 기록 일괄 삭제 ${ids.length}건`);
    mrAll = mrAll.filter(x => !ids.includes(x.id));
    mrRender();
    mqResult(`✅ ${ids.length}건을 지웠어요`, 'success');
  } catch (e) { mqResult('❌ 오류: ' + e.message, 'error'); }
  finally { btn.disabled = false; }
}

function mrOpen(id) {
  const r = mrAll.find(x => x.id === id);
  if (!r) return;
  customConfirm({ title: `${r.name} · ${r.firm}`, message: mrDetailHtml(r),
                  confirmText: '닫기', cancelText: '' });
}

function mrDetailHtml(r) {
  if (r.kind === 'attempt') {
    const rows = (r.items || []).map((it, i) =>
      `<tr><td style="padding:3px 6px;">${i + 1}</td>
           <td style="padding:3px 6px;">${escapeHtmlSafe(it.id)}</td>
           <td style="padding:3px 6px;">${escapeHtmlSafe(it.unit)}</td>
           <td style="padding:3px 6px;color:${it.ok ? '#2F7D5B' : '#B4453C'};font-weight:600;">
             ${it.ok ? 'O' : 'X'}</td></tr>`).join('');
    return `<div style="text-align:left;font-size:13px;line-height:1.7;">
      <b>${r.score}점</b> · ${r.passed ? '합격' : '불합격'} · ${r.attempt || 1}회차 ·
      ${r.correct}/${r.total}문항 · ${mrDate(r)}<br>
      ${r.wrongUnits && r.wrongUnits.length
        ? `<div style="margin:8px 0;padding:8px 10px;background:#FBECEA;border-radius:8px;">
             약한 능력단위 — ${escapeHtmlSafe(r.wrongUnits.join(', '))}</div>` : ''}
      <div style="max-height:260px;overflow:auto;margin-top:8px;">
        <table style="width:100%;font-size:12px;border-collapse:collapse;">${rows}</table></div></div>`;
  }
  const titles = ['① 놓친 훈련 내용 정리', '② 학습기업 현장 적용', '③ 취약 부분 보완 계획'];
  return `<div style="text-align:left;font-size:13px;line-height:1.75;">
    ${r.mode === 'task'
      ? `<b>평가 없이 과제만 제출</b> · ${mrDate(r)}`
      : `평가 ${r.score != null ? r.score + '점' : '-'} · ${r.attempt || 1}회차 ·
         이수번호 ${escapeHtmlSafe(r.certNo || '-')} · ${mrDate(r)}`}
    <div style="max-height:320px;overflow:auto;margin-top:10px;">
      ${(r.answers || []).map((a, i) => `
        <div style="margin-bottom:12px;">
          <b>${titles[i] || ('항목 ' + (i + 1))}</b>
          <span style="font-size:11px;color:#8B95A1;">(${(r.lengths || [])[i] || 0}자)</span>
          <div style="white-space:pre-line;background:#F5F7F9;border-radius:8px;padding:10px 12px;margin-top:5px;">
            ${escapeHtmlSafe(a)}</div></div>`).join('')}</div></div>`;
}

/* 인쇄 — 새 창에 깔끔하게 뽑는다 (앱의 다른 출력물과 같은 방식) */
function mrPrint(id) {
  const r = mrAll.find(x => x.id === id);
  if (!r) return;
  const w = window.open('', '_blank', 'width=860,height=900');
  if (!w) { mqResult('팝업이 막혀 있어요. 주소창 오른쪽의 팝업 차단을 풀어주세요.', 'error'); return; }
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8">
    <title>보강 ${r.kind === 'attempt' ? '응시 결과' : '과제'} — ${escapeHtmlSafe(r.name)}</title>
    <style>
      body{font-family:'Malgun Gothic','맑은 고딕',sans-serif;padding:34px;color:#1F2D4A;line-height:1.7;}
      h1{font-size:19px;border-bottom:2px solid #1F2D4A;padding-bottom:9px;margin-bottom:16px;}
      table{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:14px;}
      td{padding:7px 8px;border-bottom:1px solid #E5E8EB;}
      td:first-child{color:#8B95A1;width:24%;}
      .bar{margin-bottom:16px;} @media print{.bar{display:none;}}
      .box{white-space:pre-line;background:#F7F9FA;border:1px solid #E5E8EB;
           border-radius:8px;padding:12px 14px;margin:6px 0 14px;font-size:13px;}
      .sign{margin-top:28px;font-size:13px;text-align:right;}
    </style></head><body>
    <div class="bar"><button onclick="window.print()">🖨️ 인쇄</button></div>
    <h1>보강 ${r.kind === 'attempt' ? '응시 결과' : '과제'} 확인서</h1>
    <table>
      <tr><td>성명</td><td><b>${escapeHtmlSafe(r.name || '')}</b></td></tr>
      <tr><td>학습기업</td><td>${escapeHtmlSafe(r.firm || '')}</td></tr>
      <tr><td>훈련종목</td><td>${escapeHtmlSafe(r.track || '')}</td></tr>
      <tr><td>제출 일시</td><td>${mrDate(r)}</td></tr>
      ${r.kind === 'attempt'
        ? `<tr><td>점수</td><td><b>${r.score}점</b> (${r.correct}/${r.total}문항) — ${r.passed ? '합격' : '불합격'}</td></tr>
           <tr><td>응시 회차</td><td>${r.attempt || 1}회</td></tr>
           <tr><td>약한 능력단위</td><td>${escapeHtmlSafe((r.wrongUnits || []).join(', ') || '없음')}</td></tr>`
        : (r.mode === 'task'
            ? `<tr><td>구분</td><td><b>평가 없이 과제만 제출</b></td></tr>`
            : `<tr><td>이수번호</td><td>${escapeHtmlSafe(r.certNo || '-')}</td></tr>
               <tr><td>평가 점수</td><td>${r.score != null ? r.score + '점' : '-'} (${r.attempt || 1}회차)</td></tr>`)}
    </table>
    ${r.kind === 'task'
      ? ['① 놓친 훈련 내용 정리', '② 학습기업 현장 적용', '③ 취약 부분 보완 계획']
          .map((t, i) => `<div><b>${t}</b> <span style="color:#8B95A1;font-size:12px;">(${(r.lengths || [])[i] || 0}자)</span>
            <div class="box">${escapeHtmlSafe((r.answers || [])[i] || '')}</div></div>`).join('')
      : `<table>${(r.items || []).map((it, i) =>
          `<tr><td>${i + 1}. ${escapeHtmlSafe(it.id)}</td>
               <td>${escapeHtmlSafe(it.unit)} — <b>${it.ok ? '정답' : '오답'}</b></td></tr>`).join('')}</table>`}
    <div class="sign">전담자 확인 : ______________ (인)</div>
    </body></html>`);
  w.document.close();
}

function mqResult(msg, type) {
  const box = document.getElementById('mqResult');
  if (!box) return;
  box.textContent = msg;
  box.className = 'result-box ' + type;
  box.style.display = 'block';
  setTimeout(() => { box.className = 'result-box'; box.style.display = 'none'; }, 5000);
}
