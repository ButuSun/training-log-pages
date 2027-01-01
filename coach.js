// Daily recommendations stay in the editor snapshot until an exercise is confirmed.
let coachVersions = [];
let publishedCoach = null;
let activeCoach = null;
let coachLoadError = false;
let coachRequest = 0;

function currentCoach() {
  return (selected === today && activeCoach) || editorDrafts[today]?.coach || coachVersions.find(p=>p.date===today && p.planId===sessions[today]?.planId) || publishedCoach;
}

async function fetchCoach() {
  const request = ++coachRequest;
  const date = today;
  try {
    const res = await (typeof requestWithTimeout==='function' ? requestWithTimeout('./daily-coach.json',{cache:'no-store'},15000) : fetch('./daily-coach.json',{cache:'no-store'}));
    if (!res.ok) throw Error('计划暂不可用');
    const data = await res.json();
    const plan = data.plans.filter(p => p.date === date).at(-1);
    if (request !== coachRequest || today !== date) return;
    coachVersions = data.plans;
    if (!activeCoach && sessions[selected]?.planId) {
      activeCoach = coachVersions.find(p=>p.date === selected && p.planId === sessions[selected].planId) || null;
      renderCoachEditor();
    }
    publishedCoach = plan || null;
    coachLoadError = false;
  } catch {
    if (request !== coachRequest) return;
    coachLoadError = true;
  }
  renderCoach();
}

const coachImages={
  gym:'./coach-gym.webp',
  bar:'./coach-bar.webp',
  walk:'./coach-walk.webp'
};
let bannerAnimation;
function scrollHeadline() {
  const label = $('coach-banner-label');
  const viewport = label.parentElement;
  bannerAnimation?.cancel();
  label.replaceChildren(text('span',label.dataset.headline || '读取中'));
  if (!viewport.clientWidth || label.scrollWidth <= viewport.clientWidth || motionPreference.matches) return;
  const copy = label.firstChild.cloneNode(true);
  copy.setAttribute('aria-hidden','true');
  label.append(copy);
  const distance = copy.offsetLeft - label.firstChild.offsetLeft;
  bannerAnimation = label.animate([{transform:'translateX(0)'},{transform:'translateX(-'+distance+'px)'}],
    {duration:distance/35*1000,delay:1500,iterations:Infinity,easing:'linear'});
}
const banner = document.getElementById('coach-banner');
document.addEventListener('DOMContentLoaded',()=>{
  new ResizeObserver(scrollHeadline).observe(banner);
  motionPreference.addEventListener('change',scrollHeadline);
});
banner.addEventListener('pointerdown',event=>{
  banner.setPointerCapture(event.pointerId);
  bannerAnimation?.pause();
});
banner.addEventListener('lostpointercapture',()=>bannerAnimation?.play());

function renderReport(plan,day,title,fallback) {
  const date = plan?.date || today;
  const headline = plan?.headline || plan?.summary?.split(/[。！？\n]/)[0] || (plan ? title : fallback);
  $('coach-day').textContent=day;
  const label=$('coach-banner-label');
  if (label.dataset.headline!==headline) {
    label.dataset.headline=headline;
    scrollHeadline();
  }
  $('coach-date').textContent=day+' · '+date;
  $('coach-title').textContent=title;
  $('coach-summary').textContent=plan?.summary || fallback;
  const box=$('coach-items');
  box.replaceChildren();
  const recovery=plan?.status==='recovery';
  const cover=$('coach-cover');
  const theme=recovery?'walk':plan?.type==='B'?'bar':'gym';
  cover.src=coachImages[theme];
  cover.alt=recovery?'户外步行':theme==='bar'?'杠铃训练':'力量训练区';
  const records=Object.values(sessions).filter(r=>r?.date<=today && r.date<=date && r.exercises?.length)
    .sort((a,b)=>b.date.localeCompare(a.date));
  const count=days=>records.filter(r=>dateAt(date)-dateAt(r.date)<days*86400000).length;
  box.append(text('h3','最近的训练'));
  if (records.length) {
    const last=records[0];
    const names=[...new Set(last.exercises.map(e=>e.name))];
    box.append(text('p','近 7 天练了 '+count(7)+' 天，近 30 天练了 '+count(30)+' 天。最近一次是 '+last.date.slice(5)+'，练了'+names.join('、')+'。'));
  } else box.append(text('p','还没有可对照的力量训练记录。'));
  const items=plan?.items || [];
  if (items.length) {
    const total=items.reduce((sum,item)=>sum+Number(item.sets),0);
    box.append(text('h3',(plan.type ? plan.type+' 组训练' : '动作安排')+' · '+items.length+' 个动作'+(total?' / '+total+' 组':'')));
  }
  for (const item of items) {
    const row=text('article','');
    const group=Object.keys(plans).find(key=>plans[key].some(e=>e[0]===item.name));
    if (group && plans[group].length>1) {
      const index=plans[group].findIndex(e=>e[0]===item.name);
      const icon=text('button','');
      icon.className='illustration'+(group==='C'?' illustration-c':'');
      icon.style.backgroundPosition=(index*100/(plans[group].length-1))+'% '+(group==='C'?50:group==='A'?0:100)+'%';
      icon.setAttribute('aria-label','放大'+item.name+'示意图');
      icon.onclick=()=>{
        const preview=icon.cloneNode(false);
        preview.onclick=()=>$('coach-image').close();
        preview.setAttribute('aria-label','关闭示意图');
        $('coach-image').replaceChildren(text('h3',item.name),preview);
        $('coach-image').showModal();
      };
      row.append(icon);
    }
    row.append(text('h4',item.name),text('strong',(item.suggestedWeight==null?'重量现场确认':weightLabel(item.suggestedWeight))+' × '+item.reps+' 次 × '+item.sets+' 组'));
    const past=exerciseRecords(item.name).filter(r=>r.date<date);
    const last=past.at(-1);
    if (last) {
      const detail=last.items.map(e=>exerciseWeightLabel(e.weight)+' × '+e.reps+' 次 × '+e.sets+' 组').join('、');
      row.append(text('p','上次（'+last.date.slice(5)+'）'+detail));
      const peaks=past.filter(r=>r.loadedPeak!=null).slice(-5);
      if (peaks.length>=2) {
        const delta=Number((peaks.at(-1).loadedPeak-peaks.at(-2).loadedPeak).toFixed(2));
        const change=delta===0?'持平':(delta>0?'增加了 ':'减少了 ')+Math.abs(delta)+' kg';
        row.append(text('p','最近两次有负重的记录中，最高重量'+change+'。'));
        const trend=text('div','近 '+peaks.length+' 次最高负重（kg）');
        trend.className='coach-trend';
        const peak=Math.max(...peaks.map(r=>r.loadedPeak));
        for (const r of peaks) {
          const bar=text('span',r.date.slice(5)+'　'+r.loadedPeak);
          bar.style.setProperty('--load',r.loadedPeak/peak*100+'%');
          trend.append(bar);
        }
        row.append(trend);
      }
    } else row.append(text('p','暂无同动作历史可对照。'));
    if(item.technicalNote)row.append(text('p',item.technicalNote));
    if(item.restSeconds>0)row.append(text('p','组间休息 '+item.restSeconds+' 秒'));
    box.append(row);
  }
  if (recovery) box.append(text('h3','恢复安排'),text('p','今天按上面的恢复建议安排。下次训练前，回看最近一次的动作备注和完成组数，再确认计划。'));
  if (plan?.status==='training' && items.length) {
    box.append(text('h3','训练时怎么调整'),text('p','时间有限可以只记录完成的动作。临时调整重量或次数时，按实际完成情况填写，在备注里留下一句原因，方便下次对照。'));
  }
}


function renderCoach() {
  const current = currentCoach();
  const tomorrow = new Date(dateAt(today).getTime() + 86400000).toISOString().slice(0,10);
  const preview = (!current || current.status === 'completed') && coachVersions.filter(p => p.date === tomorrow).at(-1);
  const p = preview || current;
  const ready = p?.status === 'training';
  const title = p?.headline || (ready ? p.type+' 组训练' : p?.status === 'recovery' ? '按原安排恢复' : '训练建议');
  const day = preview ? '明日建议' : '今日建议';
  const fallback = coachLoadError ? '暂时无法读取，点开重试' : '等待发布';
  renderReport(p,day,title,fallback);
  $('coach-start').hidden = !ready || p.date !== today;
  $('coach-retry').hidden = !coachLoadError;
  $('coach-start').textContent = editorDrafts[today]?.coach || sessions[today]?.planId ? '继续记录今天训练' : '开始今天训练';
}

function startCoach() {
  const plan = currentCoach();
  if (!plan || plan.date !== today || plan.status !== 'training' || !choose(today)) return;
  activeCoach ||= structuredClone(plan);
  hasChanges = true;
  openPage('log');
  renderDraft();
}

function renderCoachEditor() {
  const box = $('coach-editor');
  box.replaceChildren();
  box.hidden = !activeCoach;
  if (!activeCoach) return;
  box.append(text('strong',activeCoach.type+' 训练 · 点击动作填写实绩'));
  for (const item of activeCoach.items) {
    const done = draft.some(e => e.planItemId === item.id);
    const el = button((done ? '✓ ' : '')+item.name+'　'+(item.suggestedWeight == null ? '重量自选' : weightLabel(item.suggestedWeight))+' × '+item.reps+' × '+item.sets, () => {
      if (movement && !confirm('替换正在填写的动作？')) return;
      resetForm();
      applyPlan([item.name,'',item.suggestedWeight,item.reps,item.sets]);
      openComposer();
    });
    box.append(el);
  }
}

function showReceipt(date) {
  if ($('checkin-page').hidden || month !== date.slice(0,7)) return;
  const cell = $('calendar').querySelector('[data-date="'+date+'"] .mark');
  if (!cell || !hasTraining(sessions[date])) return;
  const message = date.slice(5)+' 训练签到成功';
  $('calendar-draft-status').textContent = message;
  const feedback = () => { if (!localEdits[date] && hasTraining(sessions[date])) $('calendar-draft-status').textContent = message; };
  if (motionPreference.matches) { feedback(); return; }
  cell.animate([{transform:'translateY(-14px) scale(.45)',opacity:0},{transform:'translateY(2px) scale(1.35)',offset:.65},{transform:'translateY(-2px) scale(.95)',offset:.85},{transform:'scale(1)'}],{duration:520}).finished.then(feedback,feedback);
}

function matchesSavedRecord(record,saved) {
  if (!saved || (saved.note || '') !== (record.note || '') ||
      record.planId && saved.planId !== record.planId ||
      saved.exercises?.length !== record.exercises.length) return false;
  return record.exercises.every((entry,i) => {
    const actual = saved.exercises[i];
    return ['name','weight','sets','reps','rpe','note','planId','planItemId','suggestedWeight']
      .every(key => !(key in entry) || (entry[key] ?? null) === (actual[key] ?? null));
  });
}
