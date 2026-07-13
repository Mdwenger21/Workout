let DATA = null;

const $ = id => document.getElementById(id);
const STORAGE = 'hypertrophyWorkoutState.v3';
const LEGACY_STORAGE = 'hypertrophyWorkoutDone.v2';

let selected = '';
let state = loadState();

function esc(v){return String(v ?? '').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
function slug(v){return String(v ?? '').replace(/\s+/g,'-').replace(/[^a-zA-Z0-9-]/g,'');}

function day(){
  if(!DATA || !Array.isArray(DATA.days) || !DATA.days.length) return null;
  return DATA.days.find(d => d.id === selected) || DATA.days[0];
}

function loadState(){
  try{return JSON.parse(localStorage.getItem(STORAGE) || '{}') || {}}catch{return {}}
}

function saveState(){
  localStorage.setItem(STORAGE, JSON.stringify(state));
}

function doneKey(dayId, exerciseId){
  return `done:${dayId}:${exerciseId}`;
}

function modeKey(dayId, exerciseId){
  return `mode:${dayId}:${exerciseId}`;
}

function getMode(dayId, exerciseId){
  return state[modeKey(dayId, exerciseId)] === 'alternate' ? 'alternate' : 'primary';
}

function setMode(dayId, exerciseId, mode){
  state[modeKey(dayId, exerciseId)] = mode === 'alternate' ? 'alternate' : 'primary';
}

function hasAnyText(v){
  return String(v ?? '').trim().length > 0;
}

function hasAlternate(exercise){
  const alt = exercise && exercise.alternate ? exercise.alternate : {};
  return hasAnyText(alt.name) || hasAnyText(alt.group) || hasAnyText(alt.setsReps) || hasAnyText(alt.tips);
}

function getVariant(exercise, mode){
  if(mode !== 'alternate') return exercise;
  const alt = exercise && exercise.alternate ? exercise.alternate : {};
  return {
    name: hasAnyText(alt.name) ? alt.name : 'Alternate exercise not set',
    group: hasAnyText(alt.group) ? alt.group : 'Alt',
    setsReps: hasAnyText(alt.setsReps) ? alt.setsReps : 'Not set',
    tips: hasAnyText(alt.tips) ? alt.tips : 'Add alternate details in workout-data.json.'
  };
}

function parseSetCount(setsReps){
  const value = String(setsReps || '').trim();
  const m = value.match(/^(\d+)(?:\D+(\d+))?/);
  if(!m) return 0;
  return Number(m[2] || m[1] || 0);
}

function getSetCountForDay(d){
  if(!d || !Array.isArray(d.exercises)) return 0;
  return d.exercises.reduce((total, ex) => total + parseSetCount(ex.setsReps), 0);
}

function migrateLegacyState(){
  const migrated = {};

  // Copy any already-new keys.
  Object.keys(state).forEach(k => { migrated[k] = state[k]; });

  // Merge old completion map keyed by day:index.
  let legacy = {};
  try { legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE) || '{}') || {}; } catch { legacy = {}; }

  Object.keys(legacy).forEach(key => {
    if(!legacy[key]) return;
    const m = key.match(/^([^:]+):(\d+)$/);
    if(!m) return;
    const dayId = m[1];
    const idx = Number(m[2]);
    const d = DATA.days.find(item => item.id === dayId);
    if(!d || !d.exercises || !d.exercises[idx] || !d.exercises[idx].id) return;
    migrated[doneKey(dayId, d.exercises[idx].id)] = true;
  });

  state = migrated;
  saveState();
}

function render(){
  const totalExercises = DATA.days.reduce((a,d)=>a+d.exercises.length,0);
  $('title').textContent = DATA.title;
  $('subtitle').textContent = DATA.subtitle;
  $('stats').innerHTML = `<span class="chip">Schedule <b>Friday-Tuesday</b></span><span class="chip">Days <b>${DATA.days.length}</b></span><span class="chip">Exercises <b>${totalExercises}</b></span><span class="chip">Recovery <b>Wed + Thu</b></span>`;
  $('dayNav').innerHTML = DATA.days.map(d=>`<button class="dayBtn ${d.id===selected?'active':''}" data-id="${d.id}"><strong>${esc(d.short)}</strong><span>${esc(d.focus)}</span></button>`).join('');
  document.querySelectorAll('.dayBtn').forEach(b=>b.onclick=()=>{selected=b.dataset.id;render();window.scrollTo({top:0,behavior:'smooth'});});
  $('guidelines').innerHTML = DATA.guidelines.map(g=>`<div class="guide"><b>${esc(g.category)}</b><span>${esc(g.target)}</span></div>`).join('');
  renderDay();
}

function renderDay(){
  const d = day();
  if(!d) return;
  const exerciseCount = d.exercises.length;
  const setCount = getSetCountForDay(d);
  $('focusLabel').textContent = d.focus;
  $('snapshot').innerHTML = `<div class="metric"><strong>${d.name}</strong><span>Day</span></div><div class="metric"><strong>${exerciseCount}</strong><span>Exercises</span></div><div class="metric"><strong>${setCount}</strong><span>Approx sets</span></div><div class="metric"><strong>${d.focus.split(' ')[0]}</strong><span>Focus</span></div>`;
  renderExercises();
  updateProgress();
}

function renderExercises(){
  const d = day();
  if(!d) return;

  const q = $('search').value.trim().toLowerCase();

  const filtered = d.exercises
    .map((e,i)=>({...e,i}))
    .filter(e => {
      const mode = getMode(d.id, e.id);
      const active = getVariant(e, mode);
      const searchText = [
        e.name, e.group, e.tips, e.setsReps,
        e.alternate?.name, e.alternate?.group, e.alternate?.tips, e.alternate?.setsReps,
        active.name, active.group, active.tips, active.setsReps
      ].join(' ').toLowerCase();
      return !q || searchText.includes(q);
    });

  $('exerciseCount').textContent = `${filtered.length} shown / ${d.exercises.length} total`;

  $('exerciseList').innerHTML = filtered.map(e => {
    const checked = !!state[doneKey(d.id, e.id)];
    const mode = getMode(d.id, e.id);
    const active = getVariant(e, mode);
    const cls = `g-${slug(active.group)}`;
    return `<article class="exercise ${checked?'done':''} ${mode==='alternate'?'altMode':''}"><input class="check" type="checkbox" ${checked?'checked':''} data-exercise-id="${e.id}" aria-label="Mark ${esc(active.name)} complete"><div><div class="exTop"><div class="exName"><span class="num">${e.i+1}</span>${esc(active.name)}</div><div class="exMeta"><button class="altToggle ${mode==='alternate'?'isAlt':''}" type="button" data-exercise-id="${e.id}" title="Switch primary/alternate">${mode==='alternate'?'ALT':'PRI'}</button><div class="tag ${cls}">${esc(active.group)}</div></div></div><div class="prescription"><div class="pill"><div class="k">Sets x Reps</div><div class="v">${esc(active.setsReps)}</div></div><div class="pill"><div class="k">Rest guide</div><div class="v">Compound 2-3 min · Isolation 60-90 sec</div></div></div><div class="tip"><b>Coaching cue:</b> ${esc(active.tips)}</div></div></article>`;
  }).join('') + `<article class="exercise finish"><div class="finishIcon">✓</div><div><div class="exTop"><div class="exName">Finish</div><div class="tag g-Core">Recovery</div></div><div class="tip"><b>End routine:</b> ${esc(d.finish)}</div></div></article>`;

  document.querySelectorAll('.check').forEach(c => c.onchange = () => {
    const exerciseId = c.dataset.exerciseId;
    const key = doneKey(d.id, exerciseId);
    if(c.checked){ state[key] = true; }
    else { delete state[key]; }
    saveState();
    renderExercises();
    updateProgress();
  });

  document.querySelectorAll('.altToggle').forEach(btn => btn.onclick = () => {
    const exerciseId = btn.dataset.exerciseId;
    const currentMode = getMode(d.id, exerciseId);
    setMode(d.id, exerciseId, currentMode === 'primary' ? 'alternate' : 'primary');
    saveState();
    renderExercises();
  });
}

function updateProgress(){
  const d = day();
  if(!d) return;
  const completed = d.exercises.filter(ex => state[doneKey(d.id, ex.id)]).length;
  const pct = d.exercises.length ? Math.round(completed/d.exercises.length*100) : 0;
  $('progressText').textContent = `${completed} / ${d.exercises.length}`;
  $('completeText').textContent = `${completed} complete`;
  $('percentText').textContent = `${pct}%`;
  $('progressBar').style.width = pct + '%';
}

async function loadData(){
  const response = await fetch('./workout-data.json', { cache: 'no-store' });
  if(!response.ok) throw new Error(`Failed to load workout-data.json (${response.status})`);
  const payload = await response.json();
  if(!payload || !Array.isArray(payload.days)) throw new Error('Invalid workout-data.json format');
  return payload;
}

async function init(){
  try {
    DATA = await loadData();
  } catch (err) {
    console.error(err);
    $('title').textContent = 'Unable to load workout data';
    $('subtitle').textContent = 'Start a local server and ensure workout-data.json is available.';
    return;
  }

  selected = DATA.days[0]?.id || '';
  migrateLegacyState();

  $('search').addEventListener('input', renderExercises);
  $('reset').onclick = () => {
    const d = day();
    if(!d) return;
    d.exercises.forEach(ex => delete state[doneKey(d.id, ex.id)]);
    saveState();
    renderExercises();
    updateProgress();
  };

  render();
}

init();
