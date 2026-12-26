(() => {
'use strict';

const Q = [...(window.EXAM_QUESTIONS || []), ...(window.COURSE_QUESTIONS || [])];
const Q_BY_ID = new Map(Q.map(q => [q.id,q]));
const COURSES=[{id:"Math 3",icon:"∂",color:"lime"},{id:"Circuits 1",icon:"◉",color:"purple"},{id:"Electrical Materials",icon:"◇",color:"lime"},{id:"Electronics",icon:"⌁",color:"purple"},{id:"Thermo & Fluids",icon:"♨",color:"lime"},{id:"Energy Issues",icon:"⚡",color:"purple"}];

const $ = s => document.querySelector(s);
const root = $('#screen');
const BASE_EXAMS = [
  {id:'ELE2026',name:'ELE 2026 Final Exam (1).pdf',tag:'2026 / MODEL 2 / BOTH PARTS',symbol:'⚡',desc:'Complete scanned Model 2 final, rebuilt as 45 digital questions.',theme:'lime'},
  {id:'ECE2026',name:'Final ECE 2026, Math3.pdf',tag:'2026 / ECE / BOTH PARTS',symbol:'◈',desc:'Electronics and Communications exam, including the Gaussian-integral item previously absent.',theme:'purple'},
  {id:'MPE2026',name:'Final MPE2026, Math3.pdf',tag:'2026 / MPE / BOTH PARTS',symbol:'26',desc:'Mechanical Power exam, including the missing Laplace ODE question 36.',theme:'lime'},
  {id:'M12026',name:'M1-2026-electrical-Math3.pdf',tag:'2026 / ELECTRICAL / MODEL 1',symbol:'M1',desc:'Differential Equations section from Model 1, kept as a separate exam and attempt.',theme:'purple'},
  {id:'M22026',name:'M2-2026-electrical-Math3.pdf',tag:'2026 / ELECTRICAL / MODEL 2',symbol:'M2',desc:'Differential Equations section from Model 2; original option order differs from Model 1.',theme:'lime'},
  {id:'FINAELE',name:'fina ELE (1).pdf',tag:'2026 / ELECTRICAL / SEVERAL',symbol:'∭',desc:'Separate Several Variables section, retained under its original PDF filename.',theme:'purple'},
  {id:'ELE2023',name:'Math 3 2023 كهربا.pdf',tag:'2023 / ELECTRICAL / BOTH PARTS',symbol:'23',desc:'January 2023 exam, containing 18 Differential and 20 Several questions.',theme:'lime'},
  {id:'ELE2024',name:'Math 3 كهربا 2024.pdf',tag:'2024 / ELECTRICAL / BOTH PARTS',symbol:'24',desc:'January 2024 Electrical exam with both sections digitized.',theme:'purple'},
  {id:'HAMED2024',name:'final several solved by Hamed Elnwasani.pdf',tag:'2024 / CSED / WRITTEN RESPONSE',symbol:'24',desc:'Eight original written-response tasks converted to four-choice digital practice; the original was not a multiple-choice paper.',theme:'lime'}
];
const PARTS = [
  {id:'D',number:'01',label:'Differential Equations',short:'Differential',part:'Differential Equations & Laplace',summary:'ODEs, solution methods, Laplace transforms and applications.',icon:'∂',theme:'lime'},
  {id:'S',number:'02',label:'Several Variables',short:'Several',part:'Several Variables',summary:'Multivariable calculus, integrals and vector calculus.',icon:'∭',theme:'purple'},
  {id:'F',number:'03',label:'All Exams',short:'All',part:null,summary:'Every PDF exam, including single-part papers and both 2026 models.',icon:'Σ',theme:'blue'}
];
// All nine original files are separate exam attempts. A model may contain the
// same mathematics as another model while still retaining its own exam entry.
const EXAMS = BASE_EXAMS.flatMap(paper => PARTS.filter(part =>
  part.id==='F' || Q.some(q => q.exam===paper.id && q.part===part.part)
).map(part => ({...paper,
  id:part.id==='F' ? paper.id : paper.id+'-'+part.id,
  paperId:paper.id,partId:part.id,part:part.part,
  name:paper.name+' · '+(part.id==='F'?'All Questions':part.short),desc:paper.desc,course:"Math 3"
}))).concat(window.COURSE_EXAMS || []);
const DEFAULT_DURATION = 3 * 60 * 60 * 1000;
const ATTEMPT_KEY = 'normalone_exam_v2_'; // Preserve earlier attempts.
const TIMER_KEY = 'normalone_timer_pref_';
const PAGE_KEY = 'normalone_question_page_size';
const THEME_KEY = 'normalone_color_theme';
let currentExam = null;
let attempt = null;
let atIndex = 0;
let timerInterval = null;
let view = 'home';
let reviewFilter = 'all';
let timerContext = null;
let selectedPart = 'F';
let selectedCourse = 'Math 3';

// Each in-site screen and question page gets a browser history entry.
// Saved answers and the original exam data remain in localStorage.
const NAV_MARKER = 'normal-one-all-courses-navigation-v1';
function navSnapshot() {
  return {site:NAV_MARKER, view, selectedPart, selectedCourse, exam:currentExam,
    atIndex, reviewFilter};
}
function updateBackButton() {
  const button=$('#siteBack');
  if(button) button.hidden=!(history.state?.site===NAV_MARKER && history.state.depth>0);
}
function saveRoute(replace=false) {
  const old=history.state;
  const depth=old?.site===NAV_MARKER ? old.depth || 0 : 0;
  const state={...navSnapshot(),depth:replace?depth:depth+1};
  // Same URL keeps GitHub Pages, offline use and previously shared URLs working.
  if(replace) history.replaceState(state,''); else history.pushState(state,'');
  updateBackButton();
}
function goHome() { home(); saveRoute(); }
function goBack() {
  if(history.state?.site===NAV_MARKER && history.state.depth>0) history.back();
  else if(view!=='home') { home(); saveRoute(true); }
}
function restoreRoute(state) {
  $('#confirmOverlay').classList.add('hide');
  closeTimerSettings();
  clearInterval(timerInterval);
  selectedPart=PARTS.some(p=>p.id===state.selectedPart)?state.selectedPart:'F';
  selectedCourse=COURSES.some(c=>c.id===state.selectedCourse)?state.selectedCourse:'Math 3';
  reviewFilter=['all','correct','wrong','empty','manual'].includes(state.reviewFilter)?state.reviewFilter:'all';
  const e=EXAMS.find(ex=>ex.id===state.exam);
  if(!e || (state.view!=='exam' && state.view!=='results')) {
    home(); updateBackButton(); return;
  }
  const saved=read(e.id);
  if(!saved) { home(); updateBackButton(); return; }
  if(saved.submitted && state.view==='exam') {
    // A submitted attempt cannot be reopened for editing.
    home(); updateBackButton(); return;
  }
  currentExam=e.id;
  attempt=saved;
  atIndex=Number.isInteger(state.atIndex)?Math.max(0,Math.min(state.atIndex,saved.order.length-1)):0;
  if(!attempt.pageSize) attempt.pageSize=initialPageSize(attempt.order.length);
  if(saved.submitted) renderResult();
  else enterExam(false);
  updateBackButton();
}

function esc(s) { return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'); }
function setMath(el, str) { el.textContent = str; }
function makeDataTable(data) {
  if (!data?.headers?.length || !Array.isArray(data.rows)) return null;
  const wrap=document.createElement('div'); wrap.className='question-table-wrap';
  const tbl=document.createElement('table'); tbl.className='question-table';
  const head=document.createElement('thead'); const tr=document.createElement('tr');
  for (const val of data.headers) { const th=document.createElement('th'); th.textContent=val;tr.append(th); }
  head.append(tr);tbl.append(head);
  const body=document.createElement('tbody');
  for (const values of data.rows) {const row=document.createElement('tr'); for (const val of values) {const td=document.createElement('td');td.textContent=val||'—';row.append(td);}body.append(row);}
  tbl.append(body);wrap.append(tbl);return wrap;
}

function math() { if (window.MathJax?.typesetPromise) MathJax.typesetPromise([root]).catch(console.warn); }
function read(id) { try { const a=JSON.parse(localStorage.getItem(ATTEMPT_KEY + id) || 'null'); if(!a?.order?.every(qid=>Q_BY_ID.has(qid))) return null; if(id==='C1_D84CB501C5' && a.order.length!==examQ(id).length) return null; return a; } catch { return null; } }
function store() { if (attempt) { try { localStorage.setItem(ATTEMPT_KEY + attempt.exam, JSON.stringify(attempt)); } catch (e) { console.warn(e); } } }
function shuffle(seed,n) { let x=seed>>>0; function rand(){x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296;} const a=Array.from({length:n},(_,i)=>i); for(let i=n-1;i>0;i--){let j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }
function hash(s) { let h=2166136261; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);} return h>>>0; }
function examQ(exam) { const e=EXAMS.find(x=>x.id===exam); return e?.part ? Q.filter(q=>q.exam===e.paperId && q.part===e.part) : Q.filter(q=>q.exam===(e?.paperId || exam)); }
function fmtTime(ms) { const secs=Math.max(0,Math.ceil(ms/1000)); return [Math.floor(secs/3600),Math.floor(secs%3600/60),secs%60].map(n=>String(n).padStart(2,'0')).join(':'); }
function getMarked(q) { return attempt.answers[q.id] ?? null; }
function attach(selector,handler) { document.querySelectorAll(selector).forEach(el=>el.addEventListener('click',handler)); }
function isExpired(saved) { return saved && !saved.submitted && saved.deadline != null && saved.deadline <= Date.now(); }
function isActive(saved) { return saved && !saved.submitted && (saved.deadline == null || saved.deadline > Date.now()); }
function durationLabel(ms) { return ms == null ? 'No time limit' : fmtTime(ms); }
function initialPageSize(total) { let size=Number(localStorage.getItem(PAGE_KEY) || 1); return Number.isFinite(size) ? Math.max(1, Math.min(Math.floor(size),total)) : 1; }
function applyTheme(mode) {
  const theme=mode==='dark'?'dark':'light';
  document.documentElement.dataset.theme=theme;
  const button=$('#themeToggle');
  if(button){
    button.setAttribute('aria-label',`Switch to ${theme==='light'?'dark':'light'} mode`);
    button.setAttribute('aria-pressed',String(theme==='dark'));
    const icon=button.querySelector('.theme-icon');
    const label=button.querySelector('.theme-label');
    if(icon) icon.textContent=theme==='light'?'☾':'☀';
    if(label) label.textContent=theme==='light'?'Dark mode':'Light mode';
  }
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta) meta.content=theme==='light'?'#ffffff':'#090f1e';
}
function toggleTheme(){
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  try{localStorage.setItem(THEME_KEY,next);}catch{}
  applyTheme(next);
}

function home() {
  view='home'; clearInterval(timerInterval); currentExam=null; attempt=null;
  const isMath=selectedCourse==='Math 3';
  const p=PARTS.find(x=>x.id===selectedPart)||PARTS[2];
  const papers=EXAMS.filter(ex=>ex.course===selectedCourse && (!isMath || ex.partId===selectedPart));
  const courseQ=Q.filter(q=>isMath ? BASE_EXAMS.some(ex=>ex.id===q.exam):q.course===selectedCourse);
  root.innerHTML=`
  <div class="eyebrow">NORMAL ONE / UNIVERSITY EXAM STUDIO</div>
  <section class="hero"><div><h1>All your courses. <em>One exam studio.</em></h1><p>One lightweight website with six courses, digital questions, adjustable timers and saved attempts. Every exam is grouped by course — no separate websites or folders.</p></div><div class="hero-mark">N<span style="color:var(--violet)">.</span></div></section>
  <div class="section-title"><h2>Select a course</h2><span>6 courses · ${EXAMS.filter(e=>e.course!=='Math 3'||e.partId==='F').length} papers</span></div>
  <div class="course-picker">${COURSES.map(c=>{const n=EXAMS.filter(e=>e.course===c.id && (c.id!=='Math 3'||e.partId==='F')).length;const ct=Q.filter(q=>c.id==='Math 3'?BASE_EXAMS.some(e=>e.id===q.exam):q.course===c.id).length;return `<button class="course-tile ${selectedCourse===c.id?'selected':''}" data-course="${esc(c.id)}" aria-pressed="${selectedCourse===c.id}"><span class="course-ico">${c.icon}</span><span><strong>${esc(c.id)}</strong><small>${n} exams · ${ct} questions</small></span><span class="course-arrow">${selectedCourse===c.id?'✓':'›'}</span></button>`;}).join('')}</div>
  ${isMath?`<div class="section-title"><h2>Math 3 exam sections</h2><span>Choose a part or show each complete paper</span></div><div class="exam-tabs">${PARTS.map(x=>`<button data-part="${x.id}" class="exam-tab ${selectedPart===x.id?'active':''}">${x.id==='F'?'All exams':esc(x.label)}</button>`).join('')}</div>`:''}
  <div class="section-title course-section-title"><div><div class="eyebrow">${isMath&&selectedPart!=='F'?'FOCUSED PRACTICE':'EXAM COLLECTION'}</div><h2>${esc(selectedCourse)} ${isMath&&selectedPart!=='F'?'· '+esc(p.short):''}</h2></div><span>${papers.length} papers · ${courseQ.length} question entries</span></div>
  <div class="search-row"><input type="search" id="searchExams" placeholder="Search exam name, department, year…" aria-label="Search exams" autocomplete="off"><span id="resultCount">${papers.length} exams</span></div>
  <div id="examList" class="exam-grid"></div>
  <div class="info-grid"><div class="info-card"><h3>Practice your way</h3><p>Use the timer, change questions per page, copy a question or navigate back. Original multiple-choice choices are kept in order when recovered. Extra practice choices are labelled.</p></div><div class="info-card"><h3>Answer integrity</h3><p>Only checked answers count toward your grade. Damaged scans and answers that conflict with the exam remain ungraded rather than being guessed.</p></div></div>`;
  function drawCards(query='') {
    const shown=papers.filter(e=>(e.name+' '+e.tag).toLowerCase().includes(query.trim().toLowerCase()));
    $('#resultCount').textContent=shown.length+' exams';
    $('#examList').innerHTML=shown.map(ex=>{const qs=examQ(ex.id),n=qs.length,verified=qs.filter(q=>Number.isInteger(q.answer)).length,unconverted=qs.filter(q=>!q.choices||q.choices.length<2).length,saved=read(ex.id);return `<article class="exam-card ${ex.theme==='purple'?'purple':''}"><div class="exam-upper"><div class="exam-symbol">${esc(ex.symbol||'•')}</div><div class="pill ${ex.theme==='purple'?'purple':''}">${esc(ex.tag)}</div></div><h3>${esc(ex.name.replace(/ · (All Questions|Differential|Several)$/, ''))}</h3><p class="exam-desc">${ex.needsTranscription?'Requires careful digital transcription before it can be used.':n ? `${verified} checked answer${verified===1?'':'s'} · ${unconverted?unconverted+' questions still need transcription':n-verified+' practice-only items'}`:'No reliable text could be extracted from this paper.'}</p><div class="card-bottom"><div class="metrics"><span><b>${n}</b> digital questions</span><span><b>Custom</b> timer</span></div><button class="btn primary" data-start="${esc(ex.id)}" ${n?'':'disabled'}>${ex.needsTranscription?'Needs transcription':saved?.submitted?'View results →':isActive(saved)?'Resume →':'Start exam →'}</button></div></article>`}).join('')||'<p class="empty-state">No matching exams.</p>';
    attach('[data-start]',e=>{const id=e.currentTarget.dataset.start,saved=read(id);if(saved?.submitted){attempt=saved;currentExam=id;renderResult();saveRoute();}else if(isActive(saved))resume(id,saved);else openTimerSettings(id,'new');});
  }
  drawCards();$('#searchExams').oninput=e=>drawCards(e.target.value);
  attach('[data-course]',e=>{const c=e.currentTarget.dataset.course;if(selectedCourse!==c){selectedCourse=c;selectedPart='F';home();saveRoute();}});
  attach('[data-part]',e=>{if(selectedPart!==e.currentTarget.dataset.part){selectedPart=e.currentTarget.dataset.part;home();saveRoute();}});
}

// New attempts start with a configurable timer, and existing attempts retain their deadline.
function createAttempt(exam,durationMs) {
  clearInterval(timerInterval);
  const stamp=Date.now(),order=examQ(exam).map(q=>q.id),perms=Object.fromEntries(order.map(id=>{const q=Q_BY_ID.get(id); return [id,q?.sourceOrder?Array.from({length:q.choices?.length||0},(_,i)=>i):shuffle(hash(id+'_'+stamp),q?.choices?.length||0)];}));
  attempt={exam,createdAt:stamp,deadline:durationMs==null?null:stamp+durationMs,durationMs,submitted:null,answers:{},order,perms,pageSize:initialPageSize(order.length)};
  currentExam=exam; selectedPart=EXAMS.find(e=>e.id===exam)?.partId||selectedPart; selectedCourse=EXAMS.find(e=>e.id===exam)?.course||selectedCourse; atIndex=0; reviewFilter='all'; store();
  enterExam();
}
function resume(exam,saved) {
  clearInterval(timerInterval); attempt=saved; currentExam=exam; selectedPart=EXAMS.find(e=>e.id===exam)?.partId||selectedPart; selectedCourse=EXAMS.find(e=>e.id===exam)?.course||selectedCourse; atIndex=0; reviewFilter='all';
  if(!attempt.pageSize) attempt.pageSize=initialPageSize(attempt.order.length);
  enterExam();
}
function enterExam(recordRoute=true) {
  view='exam'; renderExam(); tickTimer();
  if(view==='exam') timerInterval=setInterval(tickTimer,500);
  if(recordRoute) saveRoute();
}
function tickTimer() {
  if(!attempt || view!=='exam') return;
  const left=attempt.deadline == null ? null : attempt.deadline-Date.now();
  const clock=$('#clock'); if(clock) clock.textContent=left==null?'UNTIMED':fmtTime(left);
  $('#timerBox')?.classList.toggle('urgent',left!=null && left<15*60*1000);
  if(left!=null && left<=0) submit(true);
}

function timerPref(exam) {
  try { const val=JSON.parse(localStorage.getItem(TIMER_KEY+exam)); if(val && (val.durationMs===null || Number.isFinite(val.durationMs))) return val.durationMs; } catch {}
  return DEFAULT_DURATION;
}
function openTimerSettings(exam,mode) {
  timerContext={exam,mode};
  const adjusting=mode==='adjust';
  const defaultMs=adjusting ? (attempt.deadline==null?null:Math.max(1000,attempt.deadline-Date.now())) : timerPref(exam);
  const seconds=defaultMs==null?DEFAULT_DURATION/1000:Math.ceil(defaultMs/1000);
  $('#timerTitle').textContent=adjusting?'Change remaining time':'Choose your exam timer';
  $('#timerIntro').textContent=adjusting?'Set a new time remaining for this attempt. Your answers and progress will not change.':'Choose a duration before starting. The default is 3 hours, but you can use any hours, minutes and seconds, or study without a timer.';
  $('#timerHours').value=Math.floor(seconds/3600);
  $('#timerMinutes').value=Math.floor(seconds%3600/60);
  $('#timerSeconds').value=seconds%60;
  $('#timerUnlimited').checked=defaultMs==null;
  $('#timerError').textContent='';
  $('#timerConfirm').textContent=adjusting?'Save remaining time':'Start exam →';
  toggleTimerFields();
  $('#timerOverlay').classList.remove('hide');
}
function toggleTimerFields() {
  const off=$('#timerUnlimited').checked;
  document.querySelectorAll('.time-field input').forEach(el=>el.disabled=off);
  $('#timeInputs').classList.toggle('muted-time',off);
}
function closeTimerSettings() { $('#timerOverlay').classList.add('hide'); timerContext=null; }
function saveTimerSettings() {
  if(!timerContext) return;
  const unlimited=$('#timerUnlimited').checked;
  const raw=[$('#timerHours').value,$('#timerMinutes').value,$('#timerSeconds').value];
  const vals=raw.map(Number);
  if(!unlimited && (raw.some(v=>v==='') || vals.some(x=>!Number.isInteger(x)) || vals[0]<0 || vals[0]>9999 || vals[1]<0 || vals[1]>59 || vals[2]<0 || vals[2]>59 || vals.every(x=>x===0))) {
    $('#timerError').textContent='Enter a duration of at least 1 second (0–9999 hours, 0–59 minutes, 0–59 seconds), or select No time limit.';
    return;
  }
  const ms=unlimited?null:((vals[0]*3600)+(vals[1]*60)+vals[2])*1000;
  const {exam,mode}=timerContext;
  localStorage.setItem(TIMER_KEY+exam,JSON.stringify({durationMs:ms}));
  closeTimerSettings();
  if(mode==='adjust') {
    if(!attempt || view!=='exam') return;
    attempt.deadline=ms==null?null:Date.now()+ms;
    attempt.durationMs=ms;
    store(); renderExam(); tickTimer();
  } else createAttempt(exam,ms);
}

function getPageInfo() {
  const questions=attempt.order.map(id=>Q_BY_ID.get(id)).filter(Boolean);
  const size=Math.min(questions.length,Math.max(1,Number(attempt.pageSize)||1));
  const page=Math.floor(atIndex/size);
  const first=page*size, last=Math.min(first+size,questions.length);
  return {questions,size,page,first,last,totalPages:Math.ceil(questions.length/size)};
}
function pagerHTML(p,kind) {
  return `<div class="page-nav"><span>Showing <strong>${p.first+1}–${p.last}</strong> of ${p.questions.length} · Page ${p.page+1} / ${p.totalPages}</span><div><button class="btn secondary" data-prev-page ${p.page===0?'disabled':''}>← Previous page</button><button class="btn primary" data-next-page>${p.page===p.totalPages-1?'Review & submit →':'Next page →'}</button></div></div>`;
}
function updateCounters() {
  if(!attempt || view!=='exam') return;
  const questions=attempt.order.map(id=>Q_BY_ID.get(id)).filter(Boolean), answered=questions.filter(q=>getMarked(q)!==null).length;
  if($('#answeredCounter')) $('#answeredCounter').textContent=`${answered} / ${questions.length} answered`;
  if($('#progressBar')) $('#progressBar').style.width=`${100*answered/questions.length}%`;
  document.querySelectorAll('[data-nav]').forEach(button=>{const q=questions[+button.dataset.nav];button.classList.toggle('answered',getMarked(q)!==null);});
}

function buildQuestion(q,i) {
  const chosen=getMarked(q),perm=attempt.perms[q.id]||q.choices?.map((_,i)=>i)||[];
  const card=document.createElement('article'); card.className='question-card'; card.id='question-'+i;
  const graded=Number.isInteger(q.answer),hasOptions=Array.isArray(q.choices)&&q.choices.length>=2;
  const sourceLabel=q.group||'Question';
  card.innerHTML=`<div class="q-meta source-style"><div class="source-label">${esc(sourceLabel)}</div><div class="q-meta-right"><button class="btn outline copy-button" type="button">⧉ Copy question</button></div></div><div class="question-text"></div>${q.figureSvg?'<div class="figure-digital"></div>':''}${q.requiresFigure&&!q.figureSvg?'<div class="figure-warning">This question refers to a diagram in the original paper. Its digital redraw is still pending, so this item is practice only.</div>':''}${q.generatedChoices?'<div class="adapted-note">Practice answer choices have been added for this originally written-response question.</div>':''}<div class="option-set"></div><div class="q-bottom"><button class="btn outline clear-button" type="button">Clear answer</button><span class="tip mini-tip">${graded?'Checked answer key':hasOptions?'Practice only · key requires verification':'Write your answer · manual review'}</span></div>`;
  setMath(card.querySelector('.question-text'),q.question);
  if(q.figureSvg) card.querySelector('.figure-digital').innerHTML=q.figureSvg;
  if(q.dataTable){const tbl=makeDataTable(q.dataTable);if(tbl)card.querySelector('.option-set').before(tbl);}
  const choices=card.querySelector('.option-set');
  if(hasOptions){
    perm.forEach((originalIndex,screenIndex)=>{
      const bt=document.createElement('button');bt.className='option'+(chosen===originalIndex?' selected':'');bt.type='button';bt.dataset.choice=originalIndex;
      bt.setAttribute('aria-pressed',chosen===originalIndex?'true':'false');
      const letter=document.createElement('span');letter.className='letter';letter.textContent='ABCDEFGHIJKLMNOPQRSTUVWXYZ'[screenIndex]||'-';
      const body=document.createElement('span');setMath(body,q.choices[originalIndex]);bt.append(letter,body);
      bt.addEventListener('click',()=>{attempt.answers[q.id]=originalIndex;store();refreshChoice(choices,originalIndex);updateCounters();});
      choices.append(bt);
    });
    card.querySelector('.clear-button').onclick=()=>{delete attempt.answers[q.id];store();refreshChoice(choices,null);updateCounters();};
  } else {
    const field=document.createElement('textarea');field.className='written-answer';field.rows=4;field.placeholder='Type your working or answer here. This item requires manual review.';field.value=chosen||'';
    field.addEventListener('input',()=>{if(field.value.trim()) attempt.answers[q.id]=field.value;else delete attempt.answers[q.id];store();updateCounters();});
    choices.append(field);
    card.querySelector('.clear-button').onclick=()=>{delete attempt.answers[q.id];field.value='';store();updateCounters();};
  }
  card.querySelector('.copy-button').onclick=e=>copyQuestion(q,i,e.currentTarget);
  return card;
}
function refreshChoice(choices,value) {
  choices.querySelectorAll('[data-choice]').forEach(bt=>{const selected=value!==null && Number(bt.dataset.choice)===value;bt.classList.toggle('selected',selected);bt.setAttribute('aria-pressed',String(selected));});
}
async function writeClipboard(value) {
  try { if(navigator.clipboard?.writeText){ await navigator.clipboard.writeText(value);return true; } } catch {}
  // Works on many local-file and older browser environments without Clipboard API.
  const field=document.createElement('textarea');field.value=value;field.style.cssText='position:fixed;left:-10000px;top:0;opacity:0;';document.body.append(field);field.select();
  let ok=false;try{ok=document.execCommand('copy');}catch{}field.remove();return ok;
}
function questionCopyText(q,i) {
  const perm=attempt.perms[q.id]||q.choices?.map((_,i)=>i)||[];
  return `Question ${i+1} — ${q.group}\n${q.question}\n\n${q.dataTable? [q.dataTable.headers.join(' | '),...q.dataTable.rows.map(r=>r.join(' | '))].join('\n'):''}\n${perm.map((originalIndex,screenIndex)=>`${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[screenIndex]}. ${q.choices[originalIndex]}`).join('\n')}`;
}
async function copyQuestion(q,i,button) {
  const ok=await writeClipboard(questionCopyText(q,i));
  const original=button.textContent;button.textContent=ok?'✓ Copied!':'Copy not available';button.classList.toggle('copy-done',ok);
  setTimeout(()=>{if(button.isConnected){button.textContent=original;button.classList.remove('copy-done');}},1800);
}

function renderExam() {
  if(!attempt) return;
  view='exam';
  const e=EXAMS.find(x=>x.id===currentExam),p=getPageInfo();
  if(!p.questions.length){home();return;}
  const answered=p.questions.filter(q=>getMarked(q)!==null).length;
  root.innerHTML=`
    <div class="exam-banner"><div class="crumb"><button id="backHome">← Dashboard</button> / ${esc(e.name)}</div><div class="timer-controls"><button id="editTimer" class="btn outline edit-timer" title="Change the remaining time">⚙ Change timer</button><div class="timer" id="timerBox"><div><span class="timer-label">${attempt.deadline==null?'PRACTICE MODE':'TIME LEFT'}</span><span id="clock">${attempt.deadline==null?'UNTIMED':fmtTime(attempt.deadline-Date.now())}</span></div><span>◷</span></div></div></div>
    <div class="exam-head source-paper-head"><div><div class="eyebrow">${esc(e.course||'Math 3').toUpperCase()}</div><h1>${esc(e.name)}</h1><p>Source-style exam view. Questions follow the original exam order and wording as closely as possible. Digitally redrawn diagrams appear inside their questions when reconstructed.</p></div><div class="small-tag" id="answeredCounter">${answered} / ${p.questions.length} answered</div></div>
    ${p.questions.some(q=>!q.choices||q.choices.length<2)?`<p class="source-review-alert">Some questions in this scanned paper still need manual transcription or verified choices. These have not been automatically graded.</p>`:``}
    <div class="progress-outer"><div class="progress-inner" id="progressBar" style="width:${100*answered/p.questions.length}%"></div></div>
    <div class="question-toolbar"><div class="page-size-group"><label for="perPage">Questions per page</label><input id="perPage" type="number" min="1" max="${p.questions.length}" step="1" value="${p.size}" inputmode="numeric" aria-label="Questions per page"><button class="btn outline" id="showAll" type="button">Show all</button></div><span class="toolbar-note">Choose any number from 1 to ${p.questions.length}.</span></div>
    <div class="exam-layout"><div class="questions-area">${pagerHTML(p,'top')}<div id="questionStack" class="question-stack"></div>${pagerHTML(p,'bottom')}</div><aside class="palette"><h3>Question navigator</h3><p>Jump to any question or page</p><div class="palette-grid">${p.questions.map((q,i)=>`<button data-nav="${i}" title="Question ${i+1}" class="palette-num ${getMarked(q)!==null?'answered':''} ${i>=p.first&&i<p.last?'in-page':''} ${i===atIndex?'active':''}">${i+1}</button>`).join('')}</div><div class="legend"><span><b class="l-green"></b> Answered</span><span><b></b> Empty</span><span><b class="l-violet"></b> Current page</span></div><button id="submitExam" class="btn primary submit-btn">Submit exam →</button><p class="tip">Selections are saved locally. Countdown continues if you leave the tab. A no-limit practice session stays open until you submit.</p></aside></div>`;
  const stack=$('#questionStack');for(let i=p.first;i<p.last;i++) stack.append(buildQuestion(p.questions[i],i));
  $('#backHome').onclick=()=>showDialog('Leave the exam?','Your answers are saved. If a timer is active, it continues running while you are away.',goHome,'Leave exam');
  $('#editTimer').onclick=()=>openTimerSettings(currentExam,'adjust');
  $('#submitExam').onclick=askSubmit;
  $('#perPage').onchange=e=>{const raw=Number(e.currentTarget.value); if(!Number.isFinite(raw)){e.currentTarget.value=p.size;return;} const size=Math.max(1,Math.min(p.questions.length,Math.floor(raw)));attempt.pageSize=size;atIndex=Math.floor(atIndex/size)*size;localStorage.setItem(PAGE_KEY,String(size));store();renderExam();saveRoute(true);};
  $('#showAll').onclick=()=>{attempt.pageSize=p.questions.length;atIndex=0;localStorage.setItem(PAGE_KEY,String(p.questions.length));store();renderExam();saveRoute(true);};
  attach('[data-prev-page]',()=>{if(p.page>0){atIndex=(p.page-1)*p.size;renderExam();saveRoute();window.scrollTo({top:0,behavior:'instant'});}});
  attach('[data-next-page]',()=>{if(p.page<p.totalPages-1){atIndex=(p.page+1)*p.size;renderExam();saveRoute();window.scrollTo({top:0,behavior:'instant'});}else askSubmit();});
  attach('[data-nav]',e=>{atIndex=Number(e.currentTarget.dataset.nav);renderExam();saveRoute();const node=document.getElementById('question-'+atIndex);node?.scrollIntoView({behavior:'smooth',block:'center'});});
  math();tickTimer();
}

function showDialog(title,txt,yes,label) {
  $('#dialogTitle').textContent=title;$('#dialogText').textContent=txt;$('#acceptDialog').textContent=label||'Submit exam';
  $('#confirmOverlay').classList.remove('hide');
  $('#cancelDialog').onclick=()=>$('#confirmOverlay').classList.add('hide');
  $('#acceptDialog').onclick=()=>{$('#confirmOverlay').classList.add('hide');yes();};
}
function askSubmit() {
  const all=attempt.order.length,got=Object.keys(attempt.answers).length,missing=all-got;
  showDialog('Submit your exam?',missing?`You answered ${got} of ${all} questions. ${missing} are unanswered. Only questions with verified keys are automatically graded.`:`All ${all} questions are answered. Your score and explanations will now become visible.`,()=>submit(false),'Submit & reveal score');
}
function submit(auto) {
  if(!attempt || attempt.submitted) return;
  attempt.submitted={at:Date.now(),auto:!!auto};store();clearInterval(timerInterval);renderResult();saveRoute();
}
function renderResult() {
  if(!attempt) return; view='results'; clearInterval(timerInterval);
  const qs=attempt.order.map(id=>Q_BY_ID.get(id)).filter(Boolean), graded=qs.filter(q=>Number.isInteger(q.answer));
  const correct=graded.filter(q=>getMarked(q)===q.answer).length;
  const blank=graded.filter(q=>getMarked(q)===null).length;
  const wrong=graded.length-correct-blank, pending=qs.length-graded.length;
  const pct=graded.length?Math.round(correct/graded.length*100):0;
  const e=EXAMS.find(x=>x.id===attempt.exam),elapsed=Math.max(0,attempt.submitted.at-attempt.createdAt);
  root.innerHTML=`<div class="exam-banner"><div class="crumb"><button id="backHome">← Dashboard</button> / Exam results</div><span class="small-tag">Completed in ${fmtTime(elapsed)}</span></div><div class="eyebrow">${esc(e.course||'Math 3').toUpperCase()} / EXAM REPORT</div><div class="score-hero"><div class="score-ring" style="--p:${pct}%"><div class="score-number">${graded.length?pct+'%':'—'}<small>${graded.length?'CHECKED SCORE':'PRACTICE ONLY'}</small></div></div><div class="result-info"><h1>${esc(e.name)}</h1><p>${graded.length?`Score based on ${graded.length} checked question${graded.length===1?'':'s'} only.`:'No answer keys have been verified for this paper, so no numerical score is shown.'} ${pending?`${pending} items await manual review.`:''}</p><div class="stat-row"><div class="stat good"><b>${correct}</b>Correct</div><div class="stat bad"><b>${wrong}</b>Wrong</div><div class="stat"><b>${blank}</b>Unanswered (graded)</div><div class="stat"><b>${pending}</b>Manual review</div></div></div></div><div class="result-actions"><button class="btn secondary" id="backDash">← Dashboard</button><button class="btn primary" id="tryAgain">Start fresh attempt ↻</button></div><div class="section-title"><h2>Answer review</h2><span>Verified answers are marked; others are ungraded</span></div><div class="filterrow">${[['all','All'],['correct','Correct'],['wrong','Wrong'],['empty','Unanswered'],['manual','Manual review']].map(([v,label])=>`<button class="filter ${reviewFilter===v?'active':''}" data-filter="${v}">${label}</button>`).join('')}</div><div id="reviewGrid" class="review-grid"></div>`;
  $('#backHome').onclick=$('#backDash').onclick=goHome;
  $('#tryAgain').onclick=()=>showDialog('Start a new attempt?','Your previous result for this paper will be replaced, and you can set a new timer.',()=>openTimerSettings(currentExam,'new'),'Choose timer');
  attach('[data-filter]',ev=>{reviewFilter=ev.currentTarget.dataset.filter;renderResult();saveRoute(true);});
  const holder=$('#reviewGrid');
  qs.forEach((q,i)=>{
    const ans=getMarked(q),isGraded=Number.isInteger(q.answer);
    const status=!isGraded?'manual':ans===null?'empty':ans===q.answer?'correct':'wrong';
    if(reviewFilter!=='all'&&status!==reviewFilter)return;
    const card=document.createElement('article');card.className='review';
    const top=document.createElement('div');top.className='review-top';top.innerHTML=`<span class="question-index">${esc(q.group||'Question')}</span><span class="status ${status}">${status==='correct'?'✓ CORRECT':status==='wrong'?'✕ WRONG':status==='manual'?'◷ NEEDS REVIEW':'– UNANSWERED'}</span>`;
    const stem=document.createElement('div');stem.className='review-q';setMath(stem,q.question);
    const copy=document.createElement('button');copy.className='btn outline copy-button review-copy';copy.textContent='⧉ Copy question';copy.onclick=()=>copyQuestion(q,i,copy);
    const options=document.createElement('div');options.className='review-choices';const perm=attempt.perms[q.id]||q.choices?.map((_,i)=>i)||[];
    if(q.figureSvg){const fig=document.createElement('div');fig.className='figure-digital';fig.innerHTML=q.figureSvg;options.append(fig);}
    if(q.dataTable){const tbl=makeDataTable(q.dataTable);if(tbl)options.append(tbl);}
    if(q.choices?.length>=2){perm.forEach((index,oi)=>{const d=document.createElement('div');d.className='review-choice'+(isGraded&&index===q.answer?' right':'')+(isGraded&&index===ans&&ans!==q.answer?' wrong':'');const l=document.createElement('b');l.textContent='ABCDEFGHIJKLMNOPQRSTUVWXYZ'[oi]+'.';const t=document.createElement('span');setMath(t,q.choices[index]);const mark=document.createElement('span');mark.style.marginLeft='auto';mark.textContent=isGraded&&index===q.answer?'✓':isGraded&&index===ans?'✕':index===ans?'●':'';d.append(l,t,mark);options.append(d);});}
    else {const own=document.createElement('p');own.className='written-review';own.textContent='Your answer: '+(ans||'Not answered');options.append(own);}
    const why=document.createElement('div');why.className='review-explanation';const label=document.createElement('b');label.textContent=isGraded?'EXPLANATION  ':'REVIEW STATUS  ';const desc=document.createElement('span');setMath(desc,isGraded?(q.explanation||'Answer independently checked.'):q.reviewNote||'No verified answer key is available for this digital question. It is excluded from the automatic score.');why.append(label,desc);
    if(q.generatedChoices){const note=document.createElement('div');note.className='adapted-note';note.textContent='Practice choices added (not printed on the exam paper).';stem.after(note);} card.append(top,copy,stem,options,why);holder.append(card);
  });
  if(!holder.children.length) holder.innerHTML='<p style="color:var(--muted)">No questions in this filter.</p>';
  math();
}

$('#timerUnlimited').onchange=toggleTimerFields;
$('#timerCancel').onclick=closeTimerSettings;
$('#timerConfirm').onclick=saveTimerSettings;
$('#timerOverlay').addEventListener('click',e=>{if(e.target===$('#timerOverlay')) closeTimerSettings();});
window.addEventListener('beforeunload',store);
$('#brand').onclick=e=>{e.preventDefault();if(view==='exam')showDialog('Leave the exam?','Your answers are saved. An active timer will continue running.',goHome,'Leave exam');else goHome();};
$('#siteBack').onclick=goBack;
window.addEventListener('popstate',e=>{if(e.state?.site===NAV_MARKER) restoreRoute(e.state);});
function init() {
  applyTheme(document.documentElement.dataset.theme);
  $('#themeToggle').addEventListener('click',toggleTheme);
  EXAMS.forEach(ex=>{const x=read(ex.id);if(isExpired(x)){x.submitted={at:x.deadline,auto:true};localStorage.setItem(ATTEMPT_KEY+ex.id,JSON.stringify(x));}});
  if(history.state?.site===NAV_MARKER) restoreRoute(history.state);
  else { home(); saveRoute(true); }
}
init();
})();
