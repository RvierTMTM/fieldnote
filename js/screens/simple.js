/* screens/simple.js — 간편 모드 입력(한 화면)   라우트: #/p/:pid (화면 설정 mode 가 'simple' 일 때 홈 대신 — app.js)
   공개: render(ctx)
   · 종류 → 위치 → 이름 → 사진 → 메모 → [저장]. 저장하면 일반 모드와 같은 자리에 같은 모양으로 들어간다(미리보기·PPT 그대로).
       장소(위치)  → 장소(이름이 같으면 그 장소) + 전경(overview)
       랙          → 그 장소의 설치 지점(설치 형태 '랙', 이름이 같으면 그 랙) + 전면(front)·후면(rear)·그 외(closeup)
       장비        → 그 장소의 "어느 랙"(없으면 만든다) 아래 장비 + 근접(closeup)
       경로        → 현장의 케이블 경로(출발 = 위치, 도착 = 적은 글 — 같은 이름 장소가 있으면 그 장소) + 경로 사진(path)
       추가 사진   → 그 장소의 자유 추가(꼬리표 = 적은 글) + 사진(photo)
   · 사진은 저장 전까지 임시 칸(ownerPath = 실사 id + '/~simple')에 둔다 — 찍는 도중 화면이 새로 열려도 남는다.
     저장할 때 위 자리로 옮긴다. 저장하지 않고 남긴 사진은 내보내기에서 "기타 사진"으로 나간다.
   · 적던 글(종류·위치·이름·메모)은 localStorage 'fn.simple' 에 실사마다 둔다. 저장 뒤 위치·종류는 그대로 남긴다.
   · 간편 모드에서는 찍은 직후 보정 창을 띄우지 않는다(photoSlot correct:false). 보정은 일반 모드 사진 메뉴에서.
   · 한 장짜리 칸(랙 전면·후면)에 이미 사진이 있으면 새 사진은 그 외(closeup)로 넣는다. 메모는 기존 메모 아래 줄에 덧붙인다. */
import { h, fill, alertDialog, toast } from '../ui.js';
import { children, addNode, setField, nameOf, val, listPhotos, putPhoto } from '../store.js';
import { photoSlot } from '../photo-slot.js';
import { getSettings } from '../settings.js';
import { DEVICE_KINDS, POINT_FORMS } from '../options.js';
import { P, load, dayText, today } from './common.js';

const KEY = 'fn.simple';
const KINDS = [
  { v: 'place', label: '장소(위치)', memo: '예: 출입 시 담당자 동행' },
  { v: 'rack', label: '랙', name: '랙 이름', ph: '예: 랙 1', memo: '예: 후면 케이블 정리 안 됨' },
  { v: 'device', label: '장비', name: '장비', ph: '예: 스위치', memo: '예: 전원 꺼져 있음' },
  { v: 'route', label: '경로', name: '도착 위치', ph: '예: B동 1F 통신실', memo: '예: 천장 속으로 약 30m' },
  { v: 'extra', label: '추가 사진', name: '무엇을 찍었나요', ph: '예: 분전반', memo: '예: 여유 차단기 2개' },
];
const EMPTY = { kind: 'rack', loc: '', name: '', rack: '', memo: '', siteId: '', lastRack: '' };
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const draftPath = (pid) => pid + '/~simple';

function loadAll() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
}
function getDraft(pid) { return { ...EMPTY, ...(loadAll()[pid] || {}) }; }
function setDraft(pid, d) {
  const all = loadAll();
  all[pid] = d;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* 저장 공간 문제는 무시 */ }
}

/** 사진들을 다른 칸으로 옮긴다(그 칸 맨 뒤에 차례로) */
async function movePhotos(list, ownerPath, slot) {
  if (!list.length) return;
  const cur = await listPhotos(ownerPath, slot);
  let order = cur.length ? Math.max(...cur.map((p) => p.order)) + 1 : 0;
  for (const p of list) await putPhoto({ ...p, ownerPath, slot, order: order++ }, { changed: false });
}
/** 한 장짜리 칸: 비어 있으면 첫 장만 넣고, 남는 사진은 돌려준다 */
async function moveSingle(list, ownerPath, slot) {
  if (!list.length) return [];
  if ((await listPhotos(ownerPath, slot)).length) return list;
  await movePhotos(list.slice(0, 1), ownerPath, slot);
  return list.slice(1);
}
async function addMemo(node, text) {
  if (!text) return;
  const cur = val(node, 'memo');
  await setField(node.id, 'memo', cur ? cur + '\n' + text : text);
}
const byName = (list, name) => list.find((n) => norm(nameOf(n)) === norm(name));

async function save(project, d, ctx) {
  const pid = project.id;
  const kind = d.kind;
  const loc = d.loc.trim();
  const name = d.name.trim();
  const rackName = d.rack.trim();
  const memo = d.memo.trim();
  const DR = draftPath(pid);
  const front = await listPhotos(DR, 'front');
  const rear = await listPhotos(DR, 'rear');
  const etc = await listPhotos(DR, 'etc');
  const all = [...front, ...rear, ...etc];

  if (!loc) return alertDialog('저장', '위치를 적어 주세요.\n예: A동 2F 서버실');
  if (kind === 'route' && !name) return alertDialog('저장', '도착 위치를 적어 주세요.\n예: B동 1F 통신실');
  if (kind === 'device' && !rackName) return alertDialog('저장', '어느 랙에 있는 장비인지 적어 주세요.\n랙이 아니면 놓인 곳을 적어 주세요. 예: 천장');
  if (!all.length && !memo) return alertDialog('저장', '사진을 찍거나 메모를 적어 주세요.');

  // 현장: 고른 현장 → 하나뿐이면 그 현장 → 없으면 실사명으로 하나 만든다
  const sites = await children(pid, 'site');
  const site = sites.find((s) => s.id === d.siteId) || sites[0] || await addNode(project, 'site', { name: project.name });
  // 위치 = 장소(이름이 같으면 그 장소)
  const places = await children(site.id, 'place');
  const place = byName(places, loc) || await addNode(site, 'place', { name: loc, kind: loc });

  let saved = loc;
  if (kind === 'place') {
    await movePhotos(all, place.path, 'overview');
    await addMemo(place, memo);
  } else if (kind === 'rack') {
    const points = await children(place.id, 'point');
    const racks = points.filter((p) => val(p, 'form') === '랙').length;
    const nm = name || 'R-' + String(racks + 1).padStart(2, '0');
    const rack = byName(points, nm) || await addNode(place, 'point', { name: nm, form: '랙' });
    const left = [...await moveSingle(front, rack.path, 'front'), ...await moveSingle(rear, rack.path, 'rear'), ...etc];
    await movePhotos(left, rack.path, 'closeup');
    await addMemo(rack, memo);
    d.lastRack = nm;
    saved += ' › ' + nm;
  } else if (kind === 'device') {
    const points = await children(place.id, 'point');
    const point = byName(points, rackName)
      || await addNode(place, 'point', { name: rackName, form: POINT_FORMS.includes(rackName) ? rackName : '랙' });
    // 적은 글이 장비 종류 목록에 있으면 그 종류로, 아니면 종류 '기타' + 메모 첫 줄에 적은 글
    const exact = DEVICE_KINDS.find((k) => norm(k) === norm(name));
    const part = exact || DEVICE_KINDS.find((k) => k !== '기타' && norm(name).includes(norm(k)));
    const dev = await addNode(point, 'device', { kind: part || '기타', h: 1 });
    await movePhotos(all, dev.path, 'closeup');
    await addMemo(dev, [exact ? '' : name, memo].filter(Boolean).join('\n'));
    d.lastRack = rackName;
    saved += ' › ' + rackName + ' › ' + (name || '장비');
  } else if (kind === 'route') {
    const to = byName(places, name);
    const route = await addNode(site, 'route', {
      from: { ref: place.id, label: nameOf(place) },
      to: to ? { ref: to.id, label: nameOf(to) } : { ref: null, label: name },
    });
    await movePhotos(all, route.path, 'path');
    await addMemo(route, memo);
    saved += ' → ' + name;
  } else {
    const extra = await addNode(place, 'extra', name ? { tag: name } : {});
    await movePhotos(all, extra.path, 'photo');
    await addMemo(extra, memo);
    saved += ' › ' + (name || '추가 사진');
  }

  setDraft(pid, { ...d, siteId: site.id, name: '', memo: '', rack: d.lastRack || d.rack });
  toast('저장했습니다 · ' + saved);
  await ctx.go(P(pid));
  window.scrollTo(0, 0);
  return undefined;
}

export async function render(ctx) {
  const { project } = await load(ctx.params.pid);
  const pid = project.id;
  const d = getDraft(pid);
  if (!KINDS.some((k) => k.v === d.kind)) d.kind = 'rack';
  const K = KINDS.find((k) => k.v === d.kind);
  const DR = draftPath(pid);
  const keep = () => setDraft(pid, d);

  const sites = await children(pid, 'site');
  const site = sites.find((s) => s.id === d.siteId) || sites[0] || null;
  const places = site ? await children(site.id, 'place') : [];
  if (d.kind === 'device' && !d.rack && d.lastRack) d.rack = d.lastRack;

  const chips = (list, cur, pick, label) => (list.length ? h('div', { class: 'chips smp-pick', role: 'group', 'aria-label': label },
    list.map((t) => h('button', { type: 'button', class: 'chip sm' + (norm(t) === norm(cur) ? ' on' : ''), onclick: () => pick(t) }, t))) : null);
  const text = (key, label, ph, onInput) => {
    const inp = h('input', { class: 'inp', type: 'text', placeholder: ph, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': label });
    inp.value = d[key] || '';
    inp.addEventListener('input', () => { d[key] = inp.value; keep(); if (onInput) onInput(); });
    return inp;
  };
  // 고르기 줄(위치·랙)은 글자를 칠 때 그 줄만 다시 그린다 — 화면 전체를 다시 그리면 누르던 [저장]이 사라질 수 있다
  const placeBox = h('div');
  const rackBox = h('div');
  const locInp = text('loc', '위치', '예: A동 2F 서버실', () => drawPicks().catch((e) => console.error(e)));
  const rackInp = text('rack', '어느 랙', '예: 랙 1', () => drawPicks().catch((e) => console.error(e)));
  async function drawPicks() {
    fill(placeBox, chips(places.map((p) => nameOf(p)).slice(0, 12), d.loc, (t) => { d.loc = t; locInp.value = t; keep(); drawPicks(); }, '위치 고르기'));
    if (d.kind !== 'device') return;
    const place = byName(places, d.loc);
    const racks = place ? (await children(place.id, 'point')).filter((p) => val(p, 'form') === '랙') : [];
    fill(rackBox, chips(racks.map((r) => nameOf(r)).slice(0, 12), d.rack, (t) => { d.rack = t; rackInp.value = t; keep(); drawPicks(); }, '랙 고르기'));
  }
  await drawPicks();
  const field = (label, ...kids) => h('div', { class: 'fi' }, h('p', { class: 'sec' }, label), kids);

  const kindRow = h('div', { class: 'chips smp-kind', role: 'group', 'aria-label': '종류' }, KINDS.map((k) => h('button', {
    type: 'button', class: 'chip' + (k.v === d.kind ? ' on' : ''), 'aria-pressed': String(k.v === d.kind),
    onclick: async () => {
      if (k.v === d.kind) return;
      if (d.kind === 'rack') {          // 랙이 아니면 사진 칸이 하나라, 전면·후면에 찍어 둔 것을 그 칸으로 모은다
        await movePhotos([...await listPhotos(DR, 'front'), ...await listPhotos(DR, 'rear')], DR, 'etc');
      }
      d.kind = k.v;
      d.name = '';
      keep();
      ctx.refresh();
    },
  }, k.label)));

  const slot = (name, label, multi) => photoSlot({ projectId: pid, ownerPath: DR, slot: name, label, multi, correct: false });
  const photos = d.kind === 'rack'
    ? [slot('front', '전면', false), slot('rear', '후면', false), slot('etc', '그 외 (근접 · 라벨)', true)]
    : [slot('etc', '사진', true)];

  const memo = h('textarea', { class: 'memo', rows: 2, placeholder: K.memo, 'aria-label': '메모' });
  memo.value = d.memo || '';
  memo.addEventListener('input', () => { d.memo = memo.value; keep(); });

  const saveBtn = h('button', {
    type: 'button', class: 'btn pri smp-save',
    onclick: async () => {
      saveBtn.disabled = true;
      try { await save(project, d, ctx); } catch (e) { console.error(e); await alertDialog('저장', (e && e.message) || '저장하지 못했습니다.'); }
      if (saveBtn.isConnected) saveBtn.disabled = false;
    },
  }, '저장');

  const body = [
    h('div', { class: 'form smp' },
      sites.length > 1 ? field('현장', chips(sites.map((s) => nameOf(s)), site ? nameOf(site) : '', (t) => {
        d.siteId = (sites.find((s) => nameOf(s) === t) || {}).id || '';
        keep(); ctx.refresh();
      }, '현장')) : null,
      field('① 무엇을 찍나요?', kindRow),
      field(d.kind === 'route' ? '② 출발 위치' : '② 위치',
        locInp, placeBox),
      d.kind === 'device' ? field('어느 랙', rackInp, rackBox) : null,
      K.name ? field('③ ' + K.name, text('name', K.name, K.ph)) : null,
      h('p', { class: 'sec' }, (K.name ? '④' : '③') + ' 사진'),
      photos,
      field((K.name ? '⑤' : '④') + ' 메모', memo)),
    saveBtn,
    h('p', { class: 'hint smp-hint' }, '저장하면 다음 것을 이어서 찍을 수 있습니다. 위치는 그대로 남습니다.'),
    h('div', { class: 'foot' },
      h('p', null, '자세한 정보는 위 [모드 전환]을 눌러 일반 모드에서 넣을 수 있습니다.'),
      h('div', { class: 'two' },
        h('a', { class: 'btn sub', href: P(pid) + '/preview' }, '장표 미리보기'),
        h('a', { class: 'btn sub', href: P(pid) + '/export' }, '저장 후 내보내기'))),
  ];

  return {
    title: project.name,
    sub: ['간편 모드', getSettings().surveyor, dayText(today())].filter(Boolean).join(' · '),
    brand: true, menu: null, projectId: project.id,
    scope: { project, node: null, parentHref: '#/', whole: true },
    crumbs: [{ label: '‹ 실사 목록', href: '#/' }, { label: '간편 입력' }],
    body,
  };
}
