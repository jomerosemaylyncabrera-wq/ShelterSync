/* ShelterSync client. Persistent records and account sessions are served by server.mjs. */
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,10);
const today=()=>new Date().toISOString().slice(0,10);
const stamp=()=>new Date().toISOString();
const when=s=>{if(!s)return '—';const d=new Date(s);return Number.isNaN(d.getTime())?esc(s):d.toLocaleString()};
const stateCache=Object.create(null);
const pendingWrites=new Map();
let saveQueue=Promise.resolve();
const DB={
  get(k,d){return Object.prototype.hasOwnProperty.call(stateCache,k)?stateCache[k]:d},
  set(k,v){
    let payload=v;
    if(k==='users'&&Array.isArray(v)){
      payload=v.map(row=>({...row}));
      stateCache[k]=payload.map(({pw,...row})=>row);
    }else stateCache[k]=v;
    if(k!=='session')pendingWrites.set(k,payload);
    return true;
  },
  load(data,user){
    Object.keys(stateCache).forEach(k=>delete stateCache[k]);
    Object.entries(data||{}).forEach(([k,v])=>stateCache[k]=v);
    for(const k of ['users','pets','apps','meds','records','surrenders','fosters','adoptions','audit','notifications'])if(!Array.isArray(stateCache[k]))stateCache[k]=[];
    if(typeof stateCache.ver!=='number')stateCache.ver=Number(stateCache.ver)||0;
    stateCache.session=user||null;
  },
  async flush(){
    saveQueue=saveQueue.catch(()=>{}).then(async()=>{
      if(!pendingWrites.size)return;
      const changes=Array.from(pendingWrites,([key,value])=>({key,value}));
      const baseVer=Number(stateCache.ver)||0;
      pendingWrites.clear();
      try{
        const response=await fetch('/api/batch',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({changes,baseVer})});
        const result=await response.json().catch(()=>({}));
        if(response.status===409){
          try{const fresh=await fetch('/api/state',{credentials:'same-origin',cache:'no-store'});if(fresh.ok){const state=await fresh.json();DB.load(state.data,state.user);window.dispatchEvent(new Event('ss:reloaded'))}}catch{}
          throw new Error(result.error||'Someone else saved first. Your screen was refreshed — please try again.');
        }
        if(!response.ok)throw new Error(result.error||'Could not save changes.');
        if(result.ver!=null)stateCache.ver=Number(result.ver)||stateCache.ver;
      }catch(error){
        if(!String(error.message||'').includes('refreshed')){
          try{const response=await fetch('/api/state',{credentials:'same-origin',cache:'no-store'});if(response.ok){const state=await response.json();DB.load(state.data,state.user);window.dispatchEvent(new Event('ss:reloaded'))}}catch{}
        }
        throw error;
      }
    });
    return saveQueue;
  }
};
const T=k=>({all:()=>DB.get(k,[]),save:v=>DB.set(k,v),get:id=>DB.get(k,[]).find(x=>x.id===id)});
const Pets=T('pets'),Apps=T('apps'),Meds=T('meds'),Users=T('users'),Records=T('records');
const Surrenders=T('surrenders'),Fosters=T('fosters'),Adoptions=T('adoptions'),Audit=T('audit');
const Notifications=T('notifications');
const ICON={Dog:'🐕',Cat:'🐈',Rabbit:'🐇',Bird:'🦜',Hamster:'🐹','Guinea Pig':'🐹',Turtle:'🐢',Horse:'🐴',Other:'🐾'};
const SPECIES=Object.keys(ICON);
const SOURCES=[['stray','Stray'],['surrendered','Surrendered'],['transferred','Transferred in']];
const STATUSES=[['new_intake','New intake'],['in_shelter','In shelter'],['available','Available for adoption'],['on_hold','On hold / reserved'],['adopted','Adopted / released'],['transferred','Transferred'],['deceased','Deceased / closed']];
const APP_STATUS=[['pending','Pending review'],['needs_info','Needs more information'],['approved','Approved for visit'],['rejected','Rejected']];
const SUR_STATUS=[['inquiry','Inquiry'],['accepted','Accepted'],['declined','Declined'],['waitlisted','Waitlisted'],['referred','Referred']];
const CHECKS=[['idok','Valid photo ID presented'],['home','Home is ready for this animal'],['household','Household agrees to the adoption'],['follow','Agrees to a veterinary follow-up'],['policy','Understands the shelter adoption policy']];
const VISITS=['Consultation','Vaccination','Treatment','Checkup','Deworming'];
const ROLE={admin:'Shelter manager',staff:'Shelter staff',vet:'Veterinarian',adopter:'Adopter'};
const LABEL={
  available:'Available for adoption',in_shelter:'In shelter',new_intake:'New intake',on_hold:'On hold',
  adopted:'Adopted / released',transferred:'Transferred',deceased:'Deceased / closed',
  pending:'Pending review',needs_info:'Needs information',approved:'Approved for visit',rejected:'Rejected',
  inquiry:'Inquiry',accepted:'Accepted',declined:'Declined',waitlisted:'Waitlisted',referred:'Referred',
  scheduled:'Scheduled',completed:'Completed',cancelled:'Cancelled',no_show:'No-show',rescheduled:'Rescheduled',
  requested:'Requested',fulfilled:'Fulfilled',active:'Active',ended:'Ended',overdue:'Overdue',
  stray:'Stray',surrendered:'Surrendered',transferred_in:'Transferred in',proceed:'Ready to finalize',
  not_a_match:'Not a match',another_visit:'Another visit needed'
};
const IN_CARE=new Set(['new_intake','in_shelter','available','on_hold']);
const badge=s=>`<span class="badge ${esc(s)}">${esc(LABEL[s]||s)}</span>`;
const medBadge=p=>p&&p.medicalCare?'<span class="badge medical">Under medical care</span>':'';
const petName=id=>{const p=Pets.get(id);return p?p.name:'(removed)';};
const ageBand=p=>{const m=Number(p.ageMonths);if(p.ageMonths===''||p.ageMonths==null||!Number.isFinite(m))return '';if(m<12)return 'under1';if(m<48)return '1to3';if(m<96)return '4to7';return '8plus';};
const safePhoto=p=>typeof p.photo==='string'&&(p.photo.startsWith('data:image/')||p.photo.startsWith('/assets/'))?p.photo:'';

function actor(){
  const s=DB.get('session',null);if(!s)return null;
  const row=Users.all().find(u=>u.id===s.id)||s;
  if(!row||row.active===false)return null;
  return row;
}
function must(...roles){
  const u=actor();
  if(!u||!roles.includes(u.role))return null;
  return u;
}
function audit(action,entity,entityId,detail){
  const u=DB.get('session',null)||{id:'',name:'Public'};
  const logs=Audit.all();
  logs.push({id:uid(),at:stamp(),userId:u.id||'',user:u.name||'Public',action,entity,entityId:entityId||'',detail:detail||''});
  Audit.save(logs.slice(-500));
}
function nextShelterId(){
  const used=new Set(Pets.all().map(p=>p.shelterId));
  let n=DB.get('seq',0),id;
  do{n++;id=`SS-${new Date().getFullYear()}-${String(n).padStart(4,'0')}`;}while(used.has(id));
  DB.set('seq',n);
  return id;
}
function petByShelter(code){
  const c=String(code||'').trim().toUpperCase();
  return Pets.all().find(p=>(p.shelterId||'').toUpperCase()===c)||null;
}
function recsFor(petId){return Records.all().filter(r=>r.petId===petId).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));}
function followUps(){
  const t=today();
  return Records.all().filter(r=>r.followUpDate&&r.followUpStatus!=='completed').map(r=>({
    rec:r,pet:Pets.get(r.petId)||{id:'',name:'(removed)',shelterId:'—'},overdue:r.followUpDate<t
  })).sort((a,b)=>a.rec.followUpDate.localeCompare(b.rec.followUpDate));
}
function openApps(petId){return Apps.all().filter(a=>a.petId===petId&&['pending','needs_info','approved'].includes(a.status)&&!Adoptions.all().some(d=>d.appId===a.id));}
function adoptionFor(petId){return Adoptions.all().find(a=>a.petId===petId)||null;}
function surrenderFor(petId){return Surrenders.all().find(s=>s.petId===petId)||null;}
function fosterFor(petId){return Fosters.all().find(f=>f.petId===petId&&f.status==='active')||null;}

function metrics(){
  const P=Pets.all(),A=Apps.all(),month=today().slice(0,7),fu=followUps();
  return {
    total:P.length,
    inCare:P.filter(p=>IN_CARE.has(p.status)).length,
    available:P.filter(p=>p.status==='available').length,
    medical:P.filter(p=>p.medicalCare&&IN_CARE.has(p.status)).length,
    pending:A.filter(a=>a.status==='pending'||a.status==='needs_info').length,
    appointments:A.filter(a=>a.appointment&&a.appointment.status==='scheduled'&&a.appointment.date>=today()).length,
    intakes:P.filter(p=>(p.intakeDate||'').slice(0,7)===month).length,
    adoptions:Adoptions.all().length,
    adoptionsMonth:Adoptions.all().filter(r=>(r.releaseDate||'').slice(0,7)===month).length,
    overdue:fu.filter(f=>f.overdue).length,
    upcoming:fu.filter(f=>!f.overdue).length,
    surrenders:Surrenders.all().filter(s=>s.status==='inquiry'||s.status==='waitlisted').length,
    fosters:Fosters.all().filter(f=>f.status==='active').length,
    adoptedShare:P.length?Math.round(P.filter(p=>p.status==='adopted').length/P.length*100):0
  };
}

function saveAnimal(fields,id){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to edit animal records.'};
  const name=(fields.name||'').trim()||'Unknown';
  if(!SPECIES.includes(fields.species))return {ok:false,error:'Choose a species.'};
  if(!['Male','Female','Unknown'].includes(fields.sex))return {ok:false,error:'Choose a sex, or Unknown.'};
  if(!SOURCES.some(s=>s[0]===fields.intakeSource))return {ok:false,error:'Choose how the animal arrived.'};
  if(!STATUSES.some(s=>s[0]===fields.status))return {ok:false,error:'Choose an operational status.'};
  if(!fields.intakeDate)return {ok:false,error:'Enter the intake date.'};
  if(!fields.location||!fields.location.trim())return {ok:false,error:'Enter the current location or kennel.'};
  let months='';
  if(String(fields.ageMonths??'').trim()!==''){
    months=Number(fields.ageMonths);
    if(!Number.isInteger(months)||months<0||months>360)return {ok:false,error:'Estimated age in months should be a whole number from 0 to 360, or left blank.'};
  }
  if(fields.status==='available'&&fields.medicalCare&&fields.confirmAvailable!==true){
    return {ok:false,error:'This animal is under medical care. Confirm that a veterinarian has cleared adoption before listing it.',needConfirm:true};
  }
  const all=Pets.all();
  let p=id?all.find(x=>x.id===id):null;
  const creating=!p;
  if(id&&!p)return {ok:false,error:'That animal is no longer on file.'};
  if(creating&&fields.status==='available')return {ok:false,error:'Create the intake record first. List the animal for adoption after its assessment and clearance.'};
  if(creating){
    p={id:uid(),shelterId:fields.shelterId||nextShelterId(),statusHistory:[],locationHistory:[],createdAt:stamp()};
    all.push(p);
  }
  const prevStatus=p.status, prevLoc=p.location;
  if(!creating&&prevStatus!==fields.status&&!(fields.reason||'').trim())return {ok:false,error:'Enter a reason for the status change.'};
  if(creating&&!(fields.reason||'').trim())fields.reason='Initial intake';
  p.name=name; p.species=fields.species; p.breed=(fields.breed||'').trim()||'Unknown';
  p.sex=fields.sex; p.age=(fields.age||'').trim()||'Unknown'; p.ageMonths=months;
  p.markings=(fields.markings||'').trim(); p.description=(fields.description||'').trim();
  p.photo=typeof fields.photo==='string'&&fields.photo.startsWith('data:image/')?fields.photo:'';
  p.intakeDate=fields.intakeDate; p.intakeSource=fields.intakeSource; p.location=fields.location.trim();
  if(u.role==='admin')p.medicalCare=!!fields.medicalCare;
  else if(creating)p.medicalCare=false;
  if(fields.status==='available'&&fields.confirmAvailable===true){p.medicalClearedBy=u.name;p.medicalClearedAt=stamp();}
  if(creating){
    p.status=fields.status;
    p.statusHistory.push({from:'',to:p.status,reason:fields.reason.trim(),user:u.name,at:stamp()});
    p.locationHistory.push({location:p.location,user:u.name,at:stamp()});
  }else{
    if(prevStatus!==fields.status){
      p.status=fields.status;
      p.statusHistory.push({from:prevStatus,to:p.status,reason:fields.reason.trim(),user:u.name,at:stamp()});
    }
    if(prevLoc!==p.location)p.locationHistory.push({location:p.location,from:prevLoc,user:u.name,at:stamp()});
  }
  if(!Pets.save(all))return {ok:false,error:'Could not save the animal.'};
  audit(creating?'Register animal':'Update animal','Animal',p.id,`${p.shelterId} ${p.name} · ${LABEL[p.status]||p.status}`);
  const link=fields.surrenderId;
  if(link){
    const ss=Surrenders.all(),s=ss.find(x=>x.id===link);
    if(s){s.status='accepted';s.petId=p.id;s.reviewedBy=u.name;s.reviewedAt=stamp();Surrenders.save(ss);audit('Accept surrender into intake','Surrender',s.id,p.shelterId);}
  }
  return {ok:true,pet:p,created:creating};
}

function addRecord(petId,fields){
  const u=must('vet'); if(!u)return {ok:false,error:'Only a veterinarian can add a clinical record.'};
  const p=Pets.get(petId); if(!p)return {ok:false,error:'Animal not found.'};
  if(!VISITS.includes(fields.visitType))return {ok:false,error:'Choose a visit type.'};
  if(!fields.date)return {ok:false,error:'Enter the visit date.'};
  if(!(fields.findings||'').trim())return {ok:false,error:'Enter the observations or findings.'};
  if(['Vaccination','Treatment','Deworming'].includes(fields.visitType)&&!(fields.treatment||'').trim())return {ok:false,error:'Enter the treatment or vaccination that was given.'};
  if(fields.followUpDate&&fields.followUpDate<fields.date)return {ok:false,error:'The follow-up date cannot be before the visit.'};
  const all=Records.all();
  const rec={id:uid(),petId,visitType:fields.visitType,date:fields.date,findings:fields.findings.trim(),treatment:(fields.treatment||'').trim(),followUpDate:fields.followUpDate||'',followUpStatus:fields.followUpDate?'scheduled':'',followUpNotes:'',by:u.name,byId:u.id,history:[]};
  all.push(rec);
  if(!Records.save(all))return {ok:false,error:'Could not save the record.'};
  if(fields.medicalCare!==undefined){
    const pets=Pets.all(),row=pets.find(x=>x.id===petId);
    row.medicalCare=!!fields.medicalCare;
    Pets.save(pets);
  }
  audit('Add medical record','MedicalRecord',rec.id,`${p.shelterId} ${fields.visitType} ${fields.date}`);
  return {ok:true};
}
function correctRecord(recId,fields){
  const u=must('vet'); if(!u)return {ok:false,error:'Only a veterinarian can correct a clinical record.'};
  const all=Records.all(),rec=all.find(r=>r.id===recId);
  if(!rec)return {ok:false,error:'Record not found.'};
  if(!(fields.findings||'').trim())return {ok:false,error:'Enter the observations or findings.'};
  if(!(fields.reason||'').trim())return {ok:false,error:'Enter why this correction is being made. The previous text is kept.'};
  rec.history=rec.history||[];
  rec.history.push({visitType:rec.visitType,date:rec.date,findings:rec.findings,treatment:rec.treatment,followUpDate:rec.followUpDate,followUpStatus:rec.followUpStatus,followUpNotes:rec.followUpNotes,by:rec.by,editedBy:u.name,editedAt:stamp(),reason:fields.reason.trim()});
  rec.visitType=fields.visitType; rec.date=fields.date; rec.findings=fields.findings.trim(); rec.treatment=(fields.treatment||'').trim();
  rec.followUpDate=fields.followUpDate||'';
  if(!rec.followUpDate)rec.followUpStatus='';
  else if(rec.followUpStatus!=='completed')rec.followUpStatus='scheduled';
  if(!Records.save(all))return {ok:false,error:'Could not save the correction.'};
  if(fields.medicalCare!==undefined){
    const pets=Pets.all(),row=pets.find(x=>x.id===rec.petId);
    if(row){row.medicalCare=!!fields.medicalCare;Pets.save(pets);}
  }
  audit('Correct medical record','MedicalRecord',rec.id,fields.reason.trim());
  return {ok:true};
}
function completeFollowUp(recId,notes){
  const u=must('vet'); if(!u)return {ok:false,error:'Only a veterinarian can complete a follow-up.'};
  const all=Records.all(),rec=all.find(r=>r.id===recId);
  if(!rec||!rec.followUpDate)return {ok:false,error:'That follow-up is not on file.'};
  rec.followUpStatus='completed'; rec.followUpNotes=(notes||'').trim(); rec.completedBy=u.name; rec.completedAt=stamp();
  if(!Records.save(all))return {ok:false,error:'Could not save.'};
  const p=Pets.get(rec.petId);
  audit('Complete follow-up','HealthFollowUp',rec.id,`${p?p.shelterId:''} ${rec.followUpDate}`);
  return {ok:true};
}

function submitApplication(petId,fields){
  const u=must('adopter'); if(!u)return {ok:false,error:'Sign in with an adopter account to apply.'};
  const p=Pets.get(petId);
  if(!p||p.status!=='available')return {ok:false,error:'That animal is not available for adoption.'};
  if(Apps.all().some(a=>a.petId===petId&&a.userId===u.id&&['pending','needs_info','approved'].includes(a.status)&&!Adoptions.all().some(d=>d.appId===a.id)))return {ok:false,error:'You already have an open application for '+p.name+'.'};
  if(!(fields.contact||'').trim()||!(fields.address||'').trim()||!(fields.reason||'').trim())return {ok:false,error:'Contact, address, and your reason are required.'};
  const all=Apps.all();
  const app={id:uid(),petId,userId:u.id,name:u.name,contact:fields.contact.trim(),address:fields.address.trim(),housing:fields.housing||'',otherPets:(fields.otherPets||'').trim(),reason:fields.reason.trim(),preferredVisit:fields.visit||'',date:today(),status:'pending',decisionReason:'',checklist:{},appointment:null};
  all.push(app);
  if(!Apps.save(all))return {ok:false,error:'Could not send the application.'};
  audit('Submit adoption application','AdoptionApplication',app.id,`${u.name} · ${p.shelterId}`);
  return {ok:true};
}
function updateMyApplication(appId,fields){
  const u=must('adopter'); if(!u)return {ok:false,error:'Sign in to update your application.'};
  const all=Apps.all(),a=all.find(x=>x.id===appId);
  if(!a||a.userId!==u.id)return {ok:false,error:'That application is not yours.'};
  if(a.status!=='needs_info')return {ok:false,error:'The shelter has not asked for more information on this application.'};
  a.contact=fields.contact.trim(); a.address=fields.address.trim(); a.housing=fields.housing||''; a.otherPets=(fields.otherPets||'').trim(); a.reason=fields.reason.trim(); a.preferredVisit=fields.visit||'';
  a.status='pending'; a.decisionReason='';
  if(!Apps.save(all))return {ok:false,error:'Could not save.'};
  audit('Update application','AdoptionApplication',a.id,'Applicant sent the requested information');
  return {ok:true};
}
function reviewApplication(appId,fields){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to review applications.'};
  const all=Apps.all(),a=all.find(x=>x.id===appId);
  if(!a)return {ok:false,error:'Application not found.'};
  if(Adoptions.all().some(d=>d.appId===a.id))return {ok:false,error:'This application is already a finalized adoption.'};
  const status=fields.status;
  if(!APP_STATUS.some(s=>s[0]===status))return {ok:false,error:'Choose a review status.'};
  const checklist={};
  CHECKS.forEach(([k])=>{checklist[k]=!!fields.checklist[k];});
  if(status==='approved'&&CHECKS.some(([k])=>!checklist[k]))return {ok:false,error:'Complete every screening item before approving a visit. Approval is not the same as releasing the animal.'};
  if((status==='rejected'||status==='needs_info')&&!(fields.reason||'').trim())return {ok:false,error:'Enter the reason for this decision. The applicant can see it.'};
  a.status=status; a.decisionReason=(fields.reason||'').trim(); a.checklist=checklist; a.reviewedBy=u.name; a.reviewedAt=stamp();
  if(!Apps.save(all))return {ok:false,error:'Could not save the decision.'};
  const p=Pets.get(a.petId);
  audit('Review application','AdoptionApplication',a.id,`${LABEL[status]} · ${p?p.shelterId:''}`);
  return {ok:true};
}
function scheduleVisit(appId,fields){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to schedule visits.'};
  const all=Apps.all(),a=all.find(x=>x.id===appId);
  if(!a)return {ok:false,error:'Application not found.'};
  if(a.status!=='approved')return {ok:false,error:'Approve the application before scheduling a meet-and-greet.'};
  if(Adoptions.all().some(d=>d.appId===a.id))return {ok:false,error:'This adoption is already finalized.'};
  const p=Pets.get(a.petId);
  if(!p||['adopted','deceased','transferred'].includes(p.status))return {ok:false,error:'This animal can no longer be booked for a visit.'};
  if(!fields.date||!fields.time)return {ok:false,error:'Enter the date and time.'};
  if(fields.date<today())return {ok:false,error:'Choose today or a future date.'};
  const staff=Users.all().find(x=>x.id===fields.staffId&&x.active!==false&&(x.role==='admin'||x.role==='staff'));
  if(!staff)return {ok:false,error:'Choose an active staff member.'};
  const clash=Apps.all().find(o=>o.id!==a.id&&o.appointment&&!['cancelled','no_show'].includes(o.appointment.status)&&o.appointment.date===fields.date&&o.appointment.time===fields.time&&(o.appointment.staffId===staff.id||o.petId===a.petId));
  if(clash){
    const other=Pets.get(clash.petId);
    return {ok:false,error:`That time overlaps ${other?other.name:'another animal'} with ${clash.appointment.staffName}. Pick another time.`};
  }
  const prev=a.appointment;
  a.appointment={date:fields.date,time:fields.time,staffId:staff.id,staffName:staff.name,status:'scheduled',outcome:'',publicNote:'',staffNote:(fields.staffNote||'').trim(),holdAnimal:!!fields.hold,heldFromStatus:prev?.heldFromStatus||(fields.hold?p.status:''),history:prev&&prev.date?[{date:prev.date,time:prev.time,status:prev.status,by:u.name,at:stamp()}].concat(prev.history||[]):(prev&&prev.history)||[]};
  if(!Apps.save(all))return {ok:false,error:'Could not save the appointment.'};
  if(fields.hold&&p.status!=='on_hold'){
    const pets=Pets.all(),row=pets.find(x=>x.id===p.id);
    row.statusHistory.push({from:row.status,to:'on_hold',reason:'Reserved for meet-and-greet '+fields.date,user:u.name,at:stamp()});
    row.status='on_hold'; Pets.save(pets);
  }
  audit(prev?'Reschedule appointment':'Schedule appointment','AdoptionAppointment',a.id,`${p.shelterId} ${fields.date} ${fields.time}`);
  return {ok:true};
}
function setVisitOutcome(appId,fields){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to record a visit.'};
  const all=Apps.all(),a=all.find(x=>x.id===appId);
  if(!a||!a.appointment)return {ok:false,error:'There is no appointment on this application.'};
  const status=fields.status;
  if(!['completed','cancelled','no_show'].includes(status))return {ok:false,error:'Choose an outcome.'};
  if(status==='completed'&&!['proceed','not_a_match','another_visit'].includes(fields.outcome))return {ok:false,error:'Record whether the visit should proceed, needs another visit, or is not a match.'};
  a.appointment.history=a.appointment.history||[];
  a.appointment.history.push({date:a.appointment.date,time:a.appointment.time,status:a.appointment.status,by:u.name,at:stamp()});
  a.appointment.status=status;
  a.appointment.outcome=status==='completed'?fields.outcome:'';
  a.appointment.publicNote=(fields.publicNote||'').trim();
  a.appointment.staffNote=(fields.staffNote||'').trim();
  const p=Pets.get(a.petId),releaseHold=status!=='completed'||fields.outcome==='not_a_match';
  if(releaseHold&&a.appointment.holdAnimal&&p?.status==='on_hold'){
    const pets=Pets.all(),animal=pets.find(row=>row.id===p.id),restore=a.appointment.heldFromStatus||'available';
    animal.statusHistory.push({from:'on_hold',to:restore,reason:`Meet-and-greet ${status==='no_show'?'no-show':status==='cancelled'?'cancelled':'not a match'}`,user:u.name,at:stamp()});
    animal.status=restore;Pets.save(pets);
  }
  if(status==='completed'&&fields.outcome==='not_a_match'){a.status='rejected';a.decisionReason=a.decisionReason||'Meet-and-greet was not a match.';}
  if(!Apps.save(all))return {ok:false,error:'Could not save the outcome.'};
  audit('Record appointment outcome','AdoptionAppointment',a.id,`${status} ${a.appointment.outcome||''}`);
  return {ok:true};
}
function finalizeAdoption(appId,fields){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to finalize an adoption.'};
  const all=Apps.all(),a=all.find(x=>x.id===appId);
  if(!a)return {ok:false,error:'Application not found.'};
  if(a.status!=='approved'||!a.appointment||a.appointment.status!=='completed'||a.appointment.outcome!=='proceed')return {ok:false,error:'Final release needs an approved application and a completed visit marked ready to finalize.'};
  const pets=Pets.all(),p=pets.find(x=>x.id===a.petId);
  if(!p)return {ok:false,error:'Animal not found.'};
  if(p.status==='adopted'||adoptionFor(p.id))return {ok:false,error:'This animal already has a final adoption record.'};
  if(!(fields.adopterName||'').trim()||!(fields.contact||'').trim())return {ok:false,error:'Enter the adopter name and contact.'};
  if(!fields.releaseDate)return {ok:false,error:'Enter the release date.'};
  if(!(fields.agreement||'').trim())return {ok:false,error:'Enter the adoption agreement reference.'};
  const rec={id:uid(),appId:a.id,petId:p.id,userId:a.userId||'',applicantName:a.name,adopterName:fields.adopterName.trim(),contact:fields.contact.trim(),releaseDate:fields.releaseDate,agreementRef:fields.agreement.trim(),by:u.name,at:stamp(),feedback:[]};
  const ads=Adoptions.all(); ads.push(rec);
  if(!Adoptions.save(ads))return {ok:false,error:'Could not save the adoption record.'};
  p.statusHistory.push({from:p.status,to:'adopted',reason:'Adoption finalized. Agreement '+rec.agreementRef,user:u.name,at:stamp()});
  p.status='adopted';
  if(!Pets.save(pets))return {ok:false,error:'The adoption record was saved but the animal status could not be updated.'};
  all.forEach(o=>{if(o.petId===p.id&&o.id!==a.id&&['pending','needs_info','approved'].includes(o.status)){o.status='rejected';o.decisionReason=o.decisionReason||'This animal was released to another adopter.';}});
  Apps.save(all);
  const fs=Fosters.all(); fs.forEach(f=>{if(f.petId===p.id&&f.status==='active'){f.status='ended';f.end=fields.releaseDate;f.notes=((f.notes||'')+' Ended because the animal was adopted.').trim();}});
  Fosters.save(fs);
  audit('Finalize adoption','AdoptionRecord',rec.id,`${p.shelterId} released to ${rec.adopterName}`);
  return {ok:true};
}
function addFeedback(adoptionId,text){
  const u=must('adopter'); if(!u)return {ok:false,error:'Sign in to send an update.'};
  const all=Adoptions.all(),rec=all.find(r=>r.id===adoptionId);
  if(!rec||rec.userId!==u.id)return {ok:false,error:'That adoption record is not linked to your account.'};
  if(!(text||'').trim())return {ok:false,error:'Write a short update for the shelter.'};
  rec.feedback=rec.feedback||[];
  rec.feedback.push({at:stamp(),text:text.trim()});
  if(!Adoptions.save(all))return {ok:false,error:'Could not send the update.'};
  audit('Post-adoption update','AdoptionRecord',rec.id,'Private update from the adopter');
  return {ok:true};
}

function submitSurrender(fields){
  if(!(fields.partyName||'').trim()||!(fields.contact||'').trim())return {ok:false,error:'Your name and a contact number are required.'};
  if(!SPECIES.includes(fields.species))return {ok:false,error:'Choose the animal’s species.'};
  if(!(fields.reason||'').trim())return {ok:false,error:'Tell the shelter why you are requesting a surrender.'};
  if(!fields.ack)return {ok:false,error:'Confirm that you understand this request does not guarantee acceptance.'};
  const all=Surrenders.all();
  const row={id:uid(),partyName:fields.partyName.trim(),contact:fields.contact.trim(),email:(fields.email||'').trim(),address:(fields.address||'').trim(),animalName:(fields.animalName||'').trim()||'Unknown',species:fields.species,breed:(fields.breed||'').trim()||'Unknown',sex:fields.sex||'Unknown',age:(fields.age||'').trim(),reason:fields.reason.trim(),details:(fields.details||'').trim(),date:today(),status:'inquiry',decisionReason:'',petId:'',reviewedBy:'',reviewedAt:''};
  all.push(row);
  if(!Surrenders.save(all))return {ok:false,error:'Could not send the request.'};
  // Audit for public/adopter inquiries is written by the server.
  return {ok:true};
}
function reviewSurrender(id,fields){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to review surrenders.'};
  const all=Surrenders.all(),s=all.find(x=>x.id===id);
  if(!s)return {ok:false,error:'Request not found.'};
  if(!SUR_STATUS.some(x=>x[0]===fields.status))return {ok:false,error:'Choose an outcome.'};
  if(fields.status!=='inquiry'&&!(fields.reason||'').trim())return {ok:false,error:'Enter the reason for this outcome.'};
  s.status=fields.status; s.decisionReason=(fields.reason||'').trim(); s.reviewedBy=u.name; s.reviewedAt=stamp();
  if(!Surrenders.save(all))return {ok:false,error:'Could not save.'};
  audit('Review surrender','SurrenderRequest',s.id,LABEL[s.status]||s.status);
  return {ok:true,surrender:s};
}

function saveFoster(fields,id){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to record foster care.'};
  const p=Pets.get(fields.petId);
  if(!p||!IN_CARE.has(p.status))return {ok:false,error:'Choose an animal that is still in shelter care.'};
  if(!(fields.caregiver||'').trim()||!(fields.contact||'').trim()||!fields.start)return {ok:false,error:'Caregiver, contact, and start date are required.'};
  const all=Fosters.all();
  if(!id&&all.some(f=>f.petId===p.id&&f.status==='active'))return {ok:false,error:'This animal already has an active foster placement.'};
  let row=id?all.find(f=>f.id===id):null;
  if(id&&!row)return {ok:false,error:'Placement not found.'};
  if(!row){row={id:uid()};all.push(row);}
  Object.assign(row,{petId:p.id,caregiver:fields.caregiver.trim(),contact:fields.contact.trim(),start:fields.start,review:fields.review||'',end:fields.end||'',status:fields.end?'ended':'active',notes:(fields.notes||'').trim()});
  if(!Fosters.save(all))return {ok:false,error:'Could not save the placement.'};
  audit(id?'Update foster placement':'Place in foster','FosterPlacement',row.id,`${p.shelterId} · ${row.caregiver}`);
  return {ok:true};
}
function endFoster(id){
  const u=must('admin','staff'); if(!u)return {ok:false,error:'You do not have permission to end a placement.'};
  const all=Fosters.all(),f=all.find(x=>x.id===id);
  if(!f)return {ok:false,error:'Placement not found.'};
  f.status='ended'; f.end=f.end||today();
  if(!Fosters.save(all))return {ok:false,error:'Could not save.'};
  audit('End foster placement','FosterPlacement',f.id,f.caregiver);
  return {ok:true};
}

function createUser(fields){
  const u=must('admin'); if(!u)return {ok:false,error:'Only a shelter manager can manage accounts.'};
  const name=(fields.name||'').trim(), email=(fields.email||'').toLowerCase().trim();
  if(!name||!email.includes('@')||!email.includes('.'))return {ok:false,error:'Enter a name and a valid email.'};
  if(!ROLE[fields.role])return {ok:false,error:'Choose a role.'};
  if((fields.pw||'').length<8||String(fields.pw||'').length>128||!/[A-Z]/.test(fields.pw||'')||!/[0-9]/.test(fields.pw||''))return {ok:false,error:'Use 8 to 128 characters, including a capital letter and a number.'};
  const all=Users.all();
  if(all.some(x=>x.email===email))return {ok:false,error:'That email already has an account.'};
  const row={id:uid(),name,email,pw:fields.pw,phone:(fields.phone||'').trim(),role:fields.role,active:true};
  all.push(row);
  if(!Users.save(all))return {ok:false,error:'Could not save the account.'};
  audit('Create account','User',row.id,`${email} · ${ROLE[row.role]}`);
  return {ok:true};
}
function setUser(id,fields){
  const u=must('admin'); if(!u)return {ok:false,error:'Only a shelter manager can manage accounts.'};
  const all=Users.all(),row=all.find(x=>x.id===id);
  if(!row)return {ok:false,error:'Account not found.'};
  if(fields.role&&!ROLE[fields.role])return {ok:false,error:'Choose a role.'};
  const nextRole=fields.role||row.role;
  const nextActive=fields.active===undefined?row.active!==false:!!fields.active;
  const admins=all.filter(x=>x.id!==row.id&&x.role==='admin'&&x.active!==false).length+(nextRole==='admin'&&nextActive?1:0);
  if(admins<1)return {ok:false,error:'Keep at least one active shelter manager.'};
  if(row.id===u.id&&(!nextActive||nextRole!=='admin'))return {ok:false,error:'You cannot deactivate your own manager account or remove your own access.'};
  row.role=nextRole; row.active=nextActive;
  if(fields.pw){if(fields.pw.length<8||fields.pw.length>128||!/[A-Z]/.test(fields.pw)||!/[0-9]/.test(fields.pw))return {ok:false,error:'Use 8 to 128 characters, including a capital letter and a number.'};row.pw=fields.pw;}
  if(!Users.save(all))return {ok:false,error:'Could not save.'};
  audit(fields.pw?'Reset account password':(nextActive?'Update account':'Deactivate account'),'User',row.id,`${row.email} · ${ROLE[row.role]} · ${nextActive?'active':'inactive'}`);
  return {ok:true};
}

const Auth={
  user:()=>actor(),
  async login(email,password){
    const response=await fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Email or password is incorrect.');
    DB.set('session',result.user);
    return result.user;
  },
  async logout(){
    try{await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'});}finally{DB.set('session',null);location.href='index.html';}
  },
  async register(name,email,password,phone){
    const response=await fetch('/api/auth/register',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,password,phone})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Could not create the account.');
    DB.set('session',result.user);
    return result.user;
  },
  guard(roles){
    const list=[].concat(roles);
    const s=DB.get('session',null);
    if(!s){location.href='login.html?need='+list[0];return null}
    const row=Users.all().find(u=>u.id===s.id);
    if(!row||row.active===false){DB.set('session',null);location.href='login.html';return null}
    if(row.role!==s.role||row.name!==s.name)DB.set('session',{id:row.id,name:row.name,email:row.email,role:row.role});
    if(!list.includes(row.role)){location.href=Auth.home(row.role);return null}
    return row;
  },
  home:r=>({admin:'admin.html',staff:'admin.html',vet:'vet.html',adopter:'adopter.html'}[r]||'index.html')
};

function nav(){
  const u=Auth.user(),el=$('#nav');if(!el)return;
  const label={admin:'Dashboard',staff:'Dashboard',vet:'Dashboard',adopter:'My adoptions'}[u&&u.role];
  el.innerHTML=`<a class="brand" href="index.html"><span class="logo" aria-hidden="true">S</span>ShelterSync</a>
  <nav><a href="index.html">Home</a><a href="index.html#pets">Find a pet</a><a href="index.html#surrender">Surrender</a>
  ${u?`<a href="${Auth.home(u.role)}">${label}</a><button class="btn ghost sm" id="out">Sign out</button>`:`<a href="register.html">Create account</a><a class="btn sm" href="login.html">Sign in</a>`}</nav>`;
  const out=$('#out'); if(out)out.onclick=()=>Auth.logout();
}
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),3200)}
function openModal(title,body,wide){
  closeModal();
  const m=document.createElement('div');m.className='overlay';m.id='modal';
  m.innerHTML=`<div class="modal${wide?' wide':''}" role="dialog" aria-modal="true"><div class="mh"><h3>${esc(title)}</h3><button class="x" aria-label="Close">×</button></div>${body}</div>`;
  m.returnFocus=document.activeElement;
  m.onclick=e=>{if(e.target===m||e.target.closest('.x'))closeModal()};
  document.body.appendChild(m);
  m.querySelector('input,select,textarea,button')?.focus();
}
function closeModal(){const m=$('#modal');if(m){const target=m.returnFocus;m.remove();if(target?.isConnected)target.focus()}}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});

const pic=(p,cls='')=>safePhoto(p)?`<img class="ph ${cls}" src="${safePhoto(p)}" alt="Photo of ${esc(p.name)}" loading="lazy">`:`<span class="ph-fb ${cls}" role="img" aria-label="${esc(p.species)}">${ICON[p.species]||'🐾'}</span>`;
function readImage(file,cb){
  if(!file||!file.type||!file.type.startsWith('image/')){toast('Please choose an image file');return}
  const r=new FileReader();
  r.onload=()=>{const i=new Image();i.onload=()=>{const s=Math.min(1,720/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*s);c.height=Math.round(i.height*s);c.getContext('2d').drawImage(i,0,0,c.width,c.height);cb(c.toDataURL('image/jpeg',.82))};i.onerror=()=>toast('That image could not be read');i.src=r.result};
  r.readAsDataURL(file);
}
function recordList(p,mode){
  const rows=recsFor(p.id);
  if(!rows.length)return '<li class="muted">No health records yet.</li>';
  return rows.map(r=>{
    if(mode==='public'){
      if(r.visitType==='Vaccination')return `<li><b>Vaccination</b> · ${esc(r.date)}<br><span class="muted">Given by shelter veterinary staff. Details are kept on the internal record.</span></li>`;
      return '';
    }
    const follow=r.followUpDate?`<br><span class="muted">Follow-up ${esc(r.followUpDate)} · ${esc(r.followUpStatus==='completed'?'Completed':(r.followUpDate<today()?'Overdue':'Scheduled'))}</span>`:'';
    if(mode==='staff')return `<li><b>${esc(r.visitType)}</b> · ${esc(r.date)}${follow}</li>`;
    const older=(r.history||[]).length?`<details><summary>Earlier version kept</summary>${r.history.map(h=>`<p class="muted">${esc(h.editedAt?when(h.editedAt):'')} · ${esc(h.reason||'')}<br>${esc(h.findings||'')}</p>`).join('')}</details>`:'';
    return `<li><b>${esc(r.visitType)}</b> · ${esc(r.date)} · ${esc(r.by||'')}<br>${esc(r.findings)}${r.treatment?`<br><span class="muted">${esc(r.treatment)}</span>`:''}${follow}${older}</li>`;
  }).join('')||'<li class="muted">Vaccination dates will appear here after the veterinarian records them.</li>';
}
function showPet(id){
  const p=Pets.get(id);
  if(!p){toast('That animal profile is not available to view right now.');return;}
  const u=Auth.user();
  const internal=u&&(u.role==='admin'||u.role==='staff'||u.role==='vet');
  const mode=!internal?'public':(u.role==='vet'?'full':'staff');
  const sur=internal?surrenderFor(p.id):null, fos=internal?fosterFor(p.id):null, ad=internal?adoptionFor(p.id):null;
  const history=internal&&(p.statusHistory||[]).length?`<h4>Status history</h4><ul class="rec">${[...p.statusHistory].reverse().map(h=>`<li><b>${esc(LABEL[h.to]||h.to)}</b> · ${esc(when(h.at))}<br><span class="muted">${esc(h.user||'')} · ${esc(h.reason||'')}</span></li>`).join('')}</ul>`:'';
  const loc=internal?`<p><b>Location.</b> ${esc(p.location||'—')}</p>`:'';
  const people=internal?`<h4>People linked to this animal</h4><ul class="rec">
    <li><b>Surrendering party.</b> ${sur?esc(sur.partyName)+' · '+esc(sur.contact):'<span class="muted">None on file</span>'}</li>
    <li><b>Foster caregiver.</b> ${fos?esc(fos.caregiver)+' · '+esc(fos.contact):'<span class="muted">Not in foster</span>'}</li>
    <li><b>Adopter.</b> ${ad?esc(ad.adopterName)+' · '+esc(ad.contact)+' · released '+esc(ad.releaseDate):'<span class="muted">Not adopted</span>'}</li>
  </ul>`:'';
  const qr=internal?`<div class="qrbox"><canvas id="qrc" aria-label="QR code for ${esc(p.shelterId)}"></canvas><div><p class="sid">${esc(p.shelterId)}</p><p class="muted">Scan or type this Shelter ID to open the record. It identifies the shelter file. It is not proof of ownership.</p><button type="button" class="btn ghost sm" id="copyId">Copy ID</button></div></div>`:`<p class="sid">${esc(p.shelterId)}</p>`;
  const pubNote=mode==='public'?(p.status==='available'?'<p>Listed as available for adoption. Ask the shelter about health and care at your visit. The system does not diagnose animals.</p>':''):'';
  openModal(p.name,`${qr}<div class="pic big">${pic(p)}</div><p>${badge(p.status)} ${medBadge(p)} <span class="muted">${esc(p.species)} · ${esc(p.breed)} · ${esc(p.age)} · ${esc(p.sex)}</span></p>
    ${p.markings?`<p><b>Markings.</b> ${esc(p.markings)}</p>`:''}
    <p>${esc(p.description||'')}</p>${pubNote}${loc}
    ${internal?`<p class="muted">Intake ${esc(p.intakeDate||'—')} · ${esc(LABEL[p.intakeSource]||p.intakeSource||'')}</p>`:''}
    <h4>${mode==='public'?'Vaccinations on record':'Health records'}</h4><ul class="rec">${recordList(p,mode)}</ul>${history}${people}`,true);
  const copy=$('#copyId'); if(copy)copy.onclick=()=>{const done=()=>toast('Shelter ID copied'); if(navigator.clipboard)navigator.clipboard.writeText(p.shelterId).then(done,()=>toast(p.shelterId)); else toast(p.shelterId);};
  const canvas=$('#qrc'); if(canvas&&window.QR){try{QR.draw(canvas,p.shelterId)}catch(e){}}
}
function petCard(p){
  const u=Auth.user();let act='';
  if(p.status==='available'){
    if(!u)act=`<a class="btn sm" href="login.html?apply=${p.id}">Sign in to adopt</a>`;
    else if(u.role==='adopter')act=`<a class="btn sm" href="adopter.html?apply=${p.id}">Apply for ${esc(p.name)}</a>`;
  }
  return `<article class="pet ${p.status}"><div class="pic">${pic(p)}</div><div class="pb">
  <div class="row"><h3>${esc(p.name)}</h3>${badge(p.status)}</div>
  <p class="sid">${esc(p.shelterId)}</p>
  <p class="muted">${esc(p.species)} · ${esc(p.breed)}<br>${esc(p.age)} · ${esc(p.sex)}</p>
  ${p.medicalCare&&p.status==='available'?'<p class="muted">Ongoing care is on file. Ask the shelter at your visit.</p>':''}
  <div class="row"><button class="btn ghost sm" onclick="showPet('${p.id}')">Details</button>${act}</div></div></article>`;
}
function petGrid(el,opts={}){
  el.innerHTML=`<div class="filters"><input type="search" id="fq" placeholder="Search name, breed, species, or Shelter ID" aria-label="Search pets">
  <select id="fs" aria-label="Species"><option value="">All species</option>${SPECIES.map(s=>`<option>${s}</option>`).join('')}</select>
  <select id="fa" aria-label="Age"><option value="">Any age</option><option value="under1">Under 1 year</option><option value="1to3">1–3 years</option><option value="4to7">4–7 years</option><option value="8plus">8 years and over</option></select></div><div class="grid" id="fg"></div>`;
  const run=()=>{
    const q=$('#fq',el).value.toLowerCase(),s=$('#fs',el).value,band=$('#fa',el).value;
    const list=Pets.all().filter(p=>(!opts.available||p.status==='available')&&(!s||p.species===s)&&(!band||ageBand(p)===band)&&(`${p.name} ${p.breed} ${p.species} ${p.shelterId}`.toLowerCase().includes(q)));
    $('#fg',el).innerHTML=list.length?list.map(petCard).join(''):'<p class="empty">No pets match. Try a different species, age, or search.</p>';
  };
  $('#fq',el).oninput=run;$('#fs',el).onchange=run;$('#fa',el).onchange=run;run();
  return {setSpecies(s){$('#fs',el).value=s;run()}};
}
function tabs(){
  const bs=document.querySelectorAll('.tabs button');
  bs.forEach(b=>b.onclick=()=>{bs.forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-selected',x===b?'true':'false')});document.querySelectorAll('.pane').forEach(p=>p.hidden=p.id!==b.dataset.t)});
}
function fail(res){if(res&&res.ok===false){toast(res.error||'Could not save');return true}return false}
async function initializeStore(){
  try{
    const response=await fetch('/api/state',{credentials:'same-origin',cache:'no-store'});
    if(!response.ok)throw new Error('ShelterSync could not load the database. Start it with npm start and open the local app address.');
    const result=await response.json();
    DB.load(result.data,result.user);
    nav();
    window.dispatchEvent(new Event('ss:ready'));
  }catch(error){
    const message=error.message||'ShelterSync could not connect to its database.';
    const app=$('#adminApp')||$('#vetApp')||$('#adopterApp');
    if(app)app.innerHTML=`<section class="load-error" role="alert"><h1>Couldn’t load your workspace</h1><p>${esc(message)}</p><button class="btn" type="button" onclick="location.reload()">Try again</button></section>`;
    else {const banner=document.createElement('div');banner.className='system-error';banner.setAttribute('role','alert');banner.textContent=message;document.body.prepend(banner)}
  }
}
initializeStore();
