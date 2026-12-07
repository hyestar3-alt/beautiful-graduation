// =====================================================================
// 우리들의 아름다운 졸업식 · common.js
// 세 화면(index, teacher, student)이 함께 쓰는 도구 모음
// =====================================================================

// ---------- Supabase 연결 ----------
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const CONFIG_OK = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_KEY.includes('YOUR-KEY');

// 쪽지 색 6가지 (DB의 color 1~6과 순서가 같아요)
const NOTE_COLORS = [
  { id: 1, name: '레몬', bg: '#FFF3B0' },
  { id: 2, name: '벚꽃', bg: '#FFD9E2' },
  { id: 3, name: '하늘', bg: '#D6ECFF' },
  { id: 4, name: '민트', bg: '#D5F4E2' },
  { id: 5, name: '라벤더', bg: '#E7DEFF' },
  { id: 6, name: '살구', bg: '#FFE3C8' },
];
const colorOf = (n) => (NOTE_COLORS.find((c) => c.id === Number(n)) || NOTE_COLORS[0]).bg;

// ---------- DB 함수 부르기 ----------
// 화면은 표에 직접 쓰지 않고, 정해진 DB 함수(rpc)만 불러요.
async function call(fn, args = {}) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(friendlyError(error));
  return data;
}

// 방 번호로 방 정보 읽기 (방 이름 · 열리는 시각만 공개)
async function findRoom(code) {
  const { data, error } = await db.from('rp_rooms').select('id,title,open_at').eq('code', String(code).trim());
  if (error) throw new Error(friendlyError(error));
  return data && data.length ? data[0] : null;
}

// 방 명단 읽기 (번호 · 이름만 공개)
async function loadStudents(roomId) {
  const { data, error } = await db.from('rp_students').select('id,no,name').eq('room_id', roomId).order('no');
  if (error) throw new Error(friendlyError(error));
  return data || [];
}

// 오류를 읽기 쉬운 말로 바꾸기
function friendlyError(error) {
  const code = error.code || '';
  if (code === '23514') return '글자 수(1~200자)나 입력값을 확인해 주세요.';
  if (code === '23505') return '이미 있는 값이에요. 다시 확인해 주세요.';
  if (code === '42501') return '권한이 없어요. SQL 파일을 순서대로 실행했는지 확인해 주세요.';
  if (code === 'PGRST202') return 'DB 함수를 찾을 수 없어요. 02_functions.sql을 실행했는지 확인해 주세요.';
  if (code === 'PGRST205' || code === '42P01') return '표를 찾을 수 없어요. 01_tables.sql을 실행했는지 확인해 주세요.';
  const msg = error.message || '';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return '인터넷 연결을 확인해 주세요.';
  if (/Invalid API key|No API key/i.test(msg)) return 'config.js의 주소와 키를 확인해 주세요.';
  return msg || '알 수 없는 오류가 났어요.';
}

// ---------- 서버 시계 맞추기 ----------
// 휴대폰 시계가 틀려도, DB 서버 시계를 기준으로 남은 시간을 계산해요.
let clockOffset = 0; // 서버 시각 - 내 시계 (밀리초)
async function syncClock() {
  try {
    const t0 = Date.now();
    const s = await call('server_now');
    const t1 = Date.now();
    clockOffset = new Date(s).getTime() - (t0 + t1) / 2;
  } catch (e) {
    console.warn('서버 시계 맞추기 실패, 내 시계를 사용해요.', e);
  }
}
const serverNow = () => Date.now() + clockOffset;

// ---------- 날짜 · 시간 표시 (한국 시간) ----------
function fmtDateTime(iso) {
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric',
    weekday: 'short', hour: 'numeric', minute: '2-digit',
  });
}

// 남은 시간 → { days, text }
function remaining(openAtIso) {
  let ms = new Date(openAtIso).getTime() - serverNow();
  if (ms <= 0) return { done: true, text: '지금 열렸어요!', days: 0 };
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}일`);
  if (d || h) parts.push(`${h}시간`);
  parts.push(`${m}분`, `${sec}초`);
  return { done: false, days: d, text: parts.join(' ') };
}

// D-day 글자: 한국 날짜 기준
function dday(openAtIso) {
  const day = (t) => new Date(new Date(t).toLocaleString('en-US', { timeZone: 'Asia/Seoul' })).setHours(0, 0, 0, 0);
  const diff = Math.round((day(openAtIso) - day(serverNow())) / 86400000);
  if (diff > 0) return `D-${diff}`;
  if (diff === 0) return 'D-DAY';
  return `D+${-diff}`;
}

// <input type="datetime-local"> 값 ↔ 한국 시간
function localInputToIso(v) { return new Date(`${v}:00+09:00`).toISOString(); }
function isoToLocalInput(iso) {
  const k = new Date(new Date(iso).getTime() + 9 * 3600000);
  return k.toISOString().slice(0, 16);
}

// ---------- 화면 도우미 ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// 요소 만들기: 글자는 항상 textContent로 넣어요(쪽지에 코드가 있어도 실행되지 않게)
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 잠깐 떴다 사라지는 알림
function toast(msg, kind = 'ok') {
  let box = $('#toast-box');
  if (!box) { box = h('div', { id: 'toast-box' }); document.body.append(box); }
  const t = h('div', { class: `toast ${kind}`, role: 'status', text: msg });
  box.append(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3100);
}

// 버튼을 누르는 동안 잠그기
async function busy(btn, fn) {
  if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = '잠시만요…'; }
  try { return await fn(); }
  catch (e) { toast(e.message, 'bad'); console.error(e); }
  finally { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; } }
}

// QR 코드(SVG) 만들기
function qrSvg(text, cell = 6) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const wrap = h('div', { class: 'qr' });
  wrap.innerHTML = q.createSvgTag({ cellSize: cell, margin: 2, scalable: true }); // 라이브러리가 만든 그림만 넣음
  return wrap;
}

// 학생 입장 주소
function studentUrl(code) {
  return `${location.origin}${location.pathname.replace(/[^/]*$/, '')}student.html?code=${code}`;
}

// config.js를 아직 안 바꿨을 때 안내
function configWarning() {
  if (CONFIG_OK) return null;
  return h('div', { class: 'banner bad' },
    'config.js에 내 Supabase 주소와 publishable key를 넣어 주세요. (GitHub에서 config.js → 연필 아이콘)');
}
