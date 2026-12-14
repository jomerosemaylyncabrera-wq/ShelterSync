window.addEventListener('ss:ready',()=>{
 try {
  const manager=Auth.guard(['admin','staff']);if(!manager)return;
  const isAdmin=manager.role==='admin';
  const navTabs=[['overview','Overview'],['animals','Animals'],['applications','Adoption cases'],['surrenders','Surrender requests'],['followups','Health follow-ups'],['fosters','Foster placements'],['adoptions','Adoption history'],['medicine','Medicine requests'],...(isAdmin?[['accounts','Accounts']]:[]),['activity','Activity log']];
  $('#adminApp').innerHTML=`<div class="page-heading"><div><h1>Good to see you, ${esc(manager.name.split(' ')[0])}</h1><p class="muted">A working view of animals, people and next steps.</p></div><div class="heading-actions"><span class="role-pill">${esc(ROLE[manager.role])}</span><a class="btn ghost" href="index.html#pets">Public listings</a></div></div>
    <div class="tabs" role="tablist">${navTabs.map(([id,label],index)=>`<button class="${index===0?'on':''}" data-t="${id}" role="tab" aria-selected="${index===0}">${label}</button>`).join('')}</div>
    ${navTabs.map(([id])=>`<section class="pane" id="${id}" ${id==='overview'?'':'hidden'}></section>`).join('')}`;
  tabs();
  const commit=async(result,message,render=renderAll)=>{if(fail(result))return false;try{await DB.flush();render();if(message)toast(message);return true}catch(error){toast(error.message||'Could not save changes.');return false}};
  const pet=id=>Pets.get(id)||{name:'Animal record',species:'Other'};
  const fmtDate=value=>value?esc(value):'—';
  function renderAll(){renderOverview();renderAnimals();renderApplications();renderSurrenders();renderFollowups();renderFosters();renderAdoptions();renderMedicine();if(isAdmin)renderAccounts();renderActivity()}
  function statCard(value,label,detail=''){return `<article class="stat"><b>${value}</b><span>${esc(label)}</span>${detail?`<small>${esc(detail)}</small>`:''}</article>`}
  function renderOverview(){
    const m=metrics(),due=followUps(),pending=Surrenders.all().filter(s=>s.status==='inquiry').length;
    const openMedicine=Meds.all().filter(med=>med.status==='requested').length;
    const featured=Pets.all().find(p=>p.status==='available'&&p.photo)||Pets.all().find(p=>p.status==='available');
    const dogCount=Pets.all().filter(p=>p.species==='Dog').length;
    const catCount=Pets.all().filter(p=>p.species==='Cat').length;
    $('#overview').innerHTML=`<div class="stats-g">${statCard(m.total,'Animals on file')}${statCard(m.available,'Available to adopt','Cleared and publicly listed')}${statCard(m.inCare,'In shelter care')}${statCard(m.pending,'Applications to review')}${statCard(pending,'Surrender inquiries')}${statCard(m.overdue,'Overdue follow-ups')}${statCard(m.appointments,'Upcoming meet-and-greets')}${statCard(m.intakes,'New intakes this month')}${statCard(m.adoptions,'Adoptions recorded')}${statCard(m.adoptionsMonth,'Adoptions this month')}${statCard(m.fosters,'Active foster placements')}${statCard(openMedicine,'Medicine requests open')}</div>
      ${featured?`<article class="panel featured-pet"><div class="featured-image">${pic(featured,'featured-photo')}</div><div class="featured-content"><span class="badge available">Featured animal</span><h2>${esc(featured.name)}</h2><p>${esc(featured.breed)} · ${esc(featured.age||'Age unknown')} · ${esc(featured.sex||'Sex unknown')}</p><p class="muted">${esc(featured.location||'Location not set')} · ${esc(featured.shelterId)}</p><button class="btn sm" type="button" data-featured-pet="${esc(featured.id)}">View profile</button></div></article>`:''}
      <div class="overview-grid"><article class="panel"><div class="panel-heading"><h2>Animal status</h2><a href="#" data-open="animals">Manage animals</a></div>
        <div class="status-bars">${STATUSES.map(([key,label])=>{const count=Pets.all().filter(p=>p.status===key).length;return `<div class="status-line"><span>${esc(label)}</span><div class="bar"><i style="width:${m.total?Math.round(count/m.total*100):0}%"></i></div><b>${count}</b></div>`}).join('')}</div>
        <div class="metric-note">${m.medical} animal${m.medical===1?'':'s'} currently marked for medical monitoring. This flag is separate from adoption status.</div>
      </article><article class="panel"><div class="panel-heading"><h2>Shelter snapshot</h2><a href="#" data-open="animals">Manage animals</a></div>
        <div class="snapshot-grid">${statCard(dogCount,'Dogs on file')}${statCard(catCount,'Cats on file')}${statCard(m.surrenders,'Open surrender requests')}${statCard(m.adoptedShare+'%','Adoption share')}</div>
      </article><article class="panel"><div class="panel-heading"><h2>Follow-up reminders</h2><a href="#" data-open="followups">See all</a></div>
        ${due.length?`<ul class="rec">${due.slice(0,4).map(x=>`<li><div class="row"><b>${esc(x.pet.name)}</b><span class="badge ${x.overdue?'rejected':'scheduled'}">${x.overdue?'Overdue':'Upcoming'}</span></div><span class="muted">${esc(x.rec.followUpDate)} · ${esc(x.rec.visitType)}</span></li>`).join('')}</ul>`:'<p class="muted">No open health follow-ups.</p>'}
        <div class="metric-note">Medical details and completion are managed by veterinary personnel.</div></article></div>
      <div class="panel recent-panel"><div class="panel-heading"><h2>Latest activity</h2><a href="#" data-open="activity">Activity log</a></div>${Audit.all().slice().reverse().slice(0,5).map(a=>`<div class="activity-row"><span class="activity-dot"></span><div><b>${esc(a.action)}</b><span class="muted">${esc(a.user)} · ${esc(a.detail)}</span></div><time>${esc(when(a.at))}</time></div>`).join('')||'<p class="muted">No activity has been recorded yet.</p>'}</div>`;
    document.querySelectorAll('[data-featured-pet]').forEach(button=>button.onclick=()=>showPet(button.dataset.featuredPet));
    document.querySelectorAll('[data-open]').forEach(link=>link.onclick=event=>{event.preventDefault();document.querySelector(`[data-t="${link.dataset.open}"]`)?.click()});
  }
  function renderAnimals(){
    const search=$('#animalSearch')?.value.toLowerCase()||'',status=$('#animalStatus')?.value||'';
    const rows=Pets.all().filter(p=>(!status||p.status===status)&&`${p.name} ${p.shelterId} ${p.species} ${p.breed}`.toLowerCase().includes(search));
    $('#animals').innerHTML=`<div class="section-head"><div><h2>Animal records</h2><p class="muted">Operational status and medical monitoring stay separate. Closed records remain in the system.</p></div><button class="btn" type="button" id="addAnimal">Register animal</button></div>
      <div class="filters"><input type="search" id="animalSearch" placeholder="Search name, breed or Shelter ID" aria-label="Search animals" value="${esc($('#animalSearch')?.value||'')}"><select id="animalStatus" aria-label="Filter by status"><option value="">All statuses</option>${STATUSES.map(([key,label])=>`<option value="${key}" ${status===key?'selected':''}>${esc(label)}</option>`).join('')}</select></div>
      <div class="record-list">${rows.map(p=>`<article class="record-row"><div class="record-primary">${pic(p,'th')}<div><b>${esc(p.name)}</b><small class="sid">${esc(p.shelterId)}</small><small>${esc(p.species)} · ${esc(p.breed)} · ${esc(p.age||'Age unknown')} · ${esc(p.sex||'Sex unknown')}</small></div></div><div class="record-summary">${badge(p.status)} ${p.medicalCare?'<span class="badge medical">Medical care</span>':''}<span class="muted">${esc(p.location||'Location not set')}</span></div><div class="record-actions"><button class="btn ghost sm" data-view-pet="${esc(p.id)}">Record</button><button class="btn sm" data-edit-pet="${esc(p.id)}">Edit</button></div></article>`).join('')||'<div class="empty-panel"><h3>No matching animals</h3><p>Change the filters or register a new intake.</p></div>'}</div>`;
    $('#animalSearch').oninput=renderAnimals;$('#animalStatus').onchange=renderAnimals;$('#addAnimal').onclick=()=>animalForm();
    document.querySelectorAll('[data-view-pet]').forEach(button=>button.onclick=()=>showPet(button.dataset.viewPet));
    document.querySelectorAll('[data-edit-pet]').forEach(button=>button.onclick=()=>animalForm(button.dataset.editPet));
  }
  function animalForm(id,source){
    const old=id?Pets.get(id):null,initial=source||{};
    const p=old||{name:initial.animalName||'',species:initial.species||'Dog',breed:initial.breed||'Unknown',sex:initial.sex||'Unknown',age:initial.age||'',ageMonths:'',status:'new_intake',intakeDate:today(),intakeSource:initial.source||'stray',location:'Intake assessment',medicalCare:false,description:'',markings:'',photo:''};
    let photo=p.photo||'';
    const option=(items,value)=>items.map(([key,label])=>`<option value="${esc(key)}" ${value===key?'selected':''}>${esc(label)}</option>`).join('');
    const statusOptions=old?STATUSES:STATUSES.filter(([key])=>key!=='available');
    openModal(old?'Update animal record':'Register an animal',`<p class="muted">Unknown names and estimated ages are fine. Every animal receives a unique Shelter ID.</p><form id="animalForm" class="form">
      <div class="two"><label>Name<input name="name" required maxlength="100" value="${esc(p.name||'Unknown')}"></label><label>Species<select name="species">${SPECIES.map(s=>`<option ${s===p.species?'selected':''}>${esc(s)}</option>`).join('')}</select></label></div>
      <div class="two"><label>Breed, if known<input name="breed" maxlength="100" value="${esc(p.breed||'Unknown')}"></label><label>Estimated age<input name="age" value="${esc(p.age||'Unknown')}" placeholder="About 2 years"></label></div>
      <div class="two"><label>Age estimate in months<input name="ageMonths" type="number" min="0" max="360" step="1" value="${esc(p.ageMonths??'')}"><small class="muted">Optional. Used for age-range search.</small></label><label>Sex<select name="sex"><option ${p.sex==='Unknown'?'selected':''}>Unknown</option><option ${p.sex==='Female'?'selected':''}>Female</option><option ${p.sex==='Male'?'selected':''}>Male</option></select></label></div>
      <div class="two"><label>Intake date<input name="intakeDate" type="date" required value="${esc(p.intakeDate||today())}"></label><label>Intake source<select name="intakeSource">${option(SOURCES,p.intakeSource||'stray')}</select></label></div>
      <div class="two"><label>Current location or kennel<input name="location" required value="${esc(p.location||'')}" maxlength="120"></label><label>Operational status<select name="status">${option(statusOptions,p.status||'new_intake')}</select></label></div>
      <label>Markings or identifying details<input name="markings" maxlength="500" value="${esc(p.markings||'')}"></label><label>Public description<textarea name="description" rows="3" maxlength="1500">${esc(p.description||'')}</textarea></label>
      <label>Profile photo<input type="file" id="animalPhoto" accept="image/*"></label><div class="prev" id="photoPreview"></div>
      ${isAdmin?`<label class="check-card"><input name="medicalCare" type="checkbox" ${p.medicalCare?'checked':''}><span>Currently needs medical care or monitoring <small>This is separate from public adoption availability.</small></span></label>`:''}
      <label>Reason for status change${old?' (required when status changes)':' (optional)'}<textarea name="reason" rows="2" ${old?'':'placeholder="Initial intake"'} maxlength="500"></textarea></label>
      <label class="check-card"><input name="confirmAvailable" type="checkbox"><span>Veterinarian has cleared this animal for the public adoption listing</span></label>
      <p class="err" id="animalError" role="alert"></p><button class="btn" type="submit">${old?'Save animal record':'Create intake record'}</button></form>`);
    const preview=()=>{$('#photoPreview').innerHTML=photo?`<img src="${photo}" alt="Animal photo preview"><button type="button" class="btn ghost sm" id="removePhoto">Remove photo</button>`:'<span class="muted">Photo optional · resized before saving</span>';const remove=$('#removePhoto');if(remove)remove.onclick=()=>{photo='';preview()}};preview();
    $('#animalPhoto').onchange=event=>{const file=event.target.files?.[0];if(file)readImage(file,data=>{photo=data;preview()})};
    $('#animalForm').onsubmit=async event=>{
      event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),fields=Object.fromEntries(new FormData(form));fields.medicalCare=!!form.elements.medicalCare?.checked;fields.confirmAvailable=form.elements.confirmAvailable.checked;fields.photo=photo;
      if(initial.id)fields.surrenderId=initial.id;
      button.disabled=true;button.textContent='Saving record…';
      try{
        if(!id){const response=await fetch('/api/animal-id',{method:'POST',credentials:'same-origin'}),allocated=await response.json();if(!response.ok)throw new Error(allocated.error||'Could not allocate a Shelter ID.');fields.shelterId=allocated.shelterId;DB.set('seq',allocated.seq)}
        const result=saveAnimal(fields,id);
        if(await commit(result,old?'Animal record updated.':'Intake record created.',renderAll))closeModal();
        else{button.disabled=false;button.textContent=old?'Save animal record':'Create intake record'}
      }catch(error){toast(error.message||'Could not save the animal record.');button.disabled=false;button.textContent=old?'Save animal record':'Create intake record'}
    };
  }
  function renderApplications(){
    const rows=Apps.all().slice().reverse();
    $('#applications').innerHTML=`<div class="section-head"><div><h2>Adoption cases</h2><p class="muted">Screening, meet-and-greets and release are separate steps.</p></div><span class="badge pending">${rows.filter(a=>['pending','needs_info'].includes(a.status)).length} need review</span></div>
      <div class="case-list">${rows.map(app=>`<article class="case-card"><div class="row"><div><h3>${esc(app.name)} <span class="muted">for ${esc(pet(app.petId).name)}</span></h3><span class="muted">Submitted ${fmtDate(app.date)} · ${esc(app.contact)} · ${esc(app.address)}</span></div>${badge(app.status)}</div>
        <p>${esc(app.reason||'No applicant note')}</p>${app.decisionReason?`<p class="decision-note"><b>Decision:</b> ${esc(app.decisionReason)}</p>`:''}
        <div class="case-meta">Home: ${esc(app.housing||'Not provided')} · Other pets: ${esc(app.otherPets||'Not provided')} · Preferred visit: ${fmtDate(app.preferredVisit)}</div>
        ${app.appointment?`<div class="appointment-note"><b>Visit ${esc(app.appointment.date)} at ${esc(app.appointment.time)}</b> · ${esc(app.appointment.staffName||'')} · ${badge(app.appointment.status)} ${app.appointment.outcome?`· ${esc(LABEL[app.appointment.outcome]||app.appointment.outcome)}`:''}</div>`:''}
        <div class="row action-row"><button class="btn ghost sm" data-review-app="${esc(app.id)}">Review</button>${app.status==='approved'&&!adoptionFor(app.petId)?`<button class="btn sm" data-schedule-app="${esc(app.id)}">${app.appointment?'Reschedule visit':'Schedule meet-and-greet'}</button>`:''}${app.appointment?.status==='scheduled'?`<button class="btn ghost sm" data-outcome-app="${esc(app.id)}">Record visit outcome</button>`:''}${app.appointment?.status==='completed'&&app.appointment.outcome==='proceed'&&!adoptionFor(app.petId)?`<button class="btn good sm" data-finalize-app="${esc(app.id)}">Finalize adoption</button>`:''}<button class="btn ghost sm" data-app-pet="${esc(app.petId)}">Animal record</button></div></article>`).join('')||'<div class="empty-panel"><h3>No adoption applications</h3><p class="muted">Applications submitted from public listings appear here.</p></div>'}</div>`;
    document.querySelectorAll('[data-review-app]').forEach(button=>button.onclick=()=>reviewForm(button.dataset.reviewApp));
    document.querySelectorAll('[data-schedule-app]').forEach(button=>button.onclick=()=>scheduleForm(button.dataset.scheduleApp));
    document.querySelectorAll('[data-outcome-app]').forEach(button=>button.onclick=()=>outcomeForm(button.dataset.outcomeApp));
    document.querySelectorAll('[data-finalize-app]').forEach(button=>button.onclick=()=>finalizeForm(button.dataset.finalizeApp));
    document.querySelectorAll('[data-app-pet]').forEach(button=>button.onclick=()=>showPet(button.dataset.appPet));
  }
  function reviewForm(id){
    const app=Apps.get(id);if(!app)return;
    const check=app.checklist||{};
    openModal(`Review application · ${esc(pet(app.petId).name)}`,`<form id="reviewForm" class="form"><p class="muted">Approval authorizes scheduling a visit. It does not release the animal.</p><label>Review status<select name="status">${APP_STATUS.map(([key,label])=>`<option value="${key}" ${app.status===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label><fieldset class="checklist"><legend>Shelter screening checklist</legend>${CHECKS.map(([key,label])=>`<label><input type="checkbox" name="check_${key}" ${check[key]?'checked':''}><span>${esc(label)}</span></label>`).join('')}</fieldset><label>Decision reason (required for needs information or rejection)<textarea name="reason" rows="3" maxlength="1000">${esc(app.decisionReason||'')}</textarea></label><button class="btn" type="submit">Save review</button></form>`);
    $('#reviewForm').onsubmit=async event=>{event.preventDefault();const f=new FormData(event.currentTarget),checklist={};CHECKS.forEach(([key])=>checklist[key]=f.has('check_'+key));const result=reviewApplication(id,{status:f.get('status'),reason:f.get('reason'),checklist});if(await commit(result,'Application review saved.'))closeModal()};
  }
  function scheduleForm(id){
    const app=Apps.get(id),staff=Users.all().filter(user=>user.active!==false&&['admin','staff'].includes(user.role));if(!app)return;
    const old=app.appointment||{};
    openModal(`${old.date?'Reschedule':'Schedule'} meet-and-greet`, `<p class="muted">${esc(pet(app.petId).name)} · ${esc(app.name)} · choose a shelter staff member. Conflicts are checked before saving.</p><form id="scheduleForm" class="form"><div class="two"><label>Date<input name="date" type="date" min="${today()}" required value="${esc(old.date||app.preferredVisit||today())}"></label><label>Time<input name="time" type="time" required value="${esc(old.time||'10:00')}"></label></div><label>Assigned staff<select name="staffId" required>${staff.map(person=>`<option value="${esc(person.id)}" ${old.staffId===person.id?'selected':''}>${esc(person.name)}</option>`).join('')}</select></label><label>Internal note<textarea name="staffNote" rows="2" maxlength="1000">${esc(old.staffNote||'')}</textarea></label><label class="check-card"><input type="checkbox" name="hold" ${pet(app.petId).status==='on_hold'?'checked':''}><span>Put animal on hold while the visit is scheduled</span></label><button class="btn" type="submit">Save appointment</button></form>`);
    $('#scheduleForm').onsubmit=async event=>{event.preventDefault();const fields=Object.fromEntries(new FormData(event.currentTarget));fields.hold=event.currentTarget.elements.hold.checked;const result=scheduleVisit(id,fields);if(await commit(result,'Meet-and-greet scheduled.'))closeModal()};
  }
  function outcomeForm(id){
    const app=Apps.get(id);if(!app?.appointment)return;
    openModal('Record meet-and-greet outcome',`<form id="outcomeForm" class="form"><p class="muted">${esc(pet(app.petId).name)} · ${esc(app.appointment.date)} at ${esc(app.appointment.time)}</p><label>Attendance<select name="status"><option value="completed">Completed</option><option value="no_show">No-show</option><option value="cancelled">Cancelled</option></select></label><label>Visit outcome<select name="outcome"><option value="proceed">Ready to continue</option><option value="another_visit">Another visit needed</option><option value="not_a_match">Not a match</option></select></label><label>Note for applicant<textarea name="publicNote" rows="2" maxlength="1000"></textarea></label><label>Internal note<textarea name="staffNote" rows="2" maxlength="1000"></textarea></label><button class="btn" type="submit">Save visit outcome</button></form>`);
    $('#outcomeForm').onsubmit=async event=>{event.preventDefault();const result=setVisitOutcome(id,Object.fromEntries(new FormData(event.currentTarget)));if(await commit(result,'Visit outcome saved.'))closeModal()};
  }
  function finalizeForm(id){
    const app=Apps.get(id);if(!app)return;
    openModal('Finalize adoption and release',`<p class="muted">This creates the permanent adoption record and removes the animal from the public listing.</p><form id="finalizeForm" class="form"><div class="two"><label>Adopter name<input name="adopterName" required value="${esc(app.name)}"></label><label>Contact number<input name="contact" required value="${esc(app.contact)}"></label></div><div class="two"><label>Release date<input name="releaseDate" type="date" required value="${today()}"></label><label>Agreement reference<input name="agreement" required placeholder="e.g. AGR-2026-032"></label></div><button class="btn good" type="submit">Finalize release</button></form>`);
    $('#finalizeForm').onsubmit=async event=>{event.preventDefault();const result=finalizeAdoption(id,Object.fromEntries(new FormData(event.currentTarget)));if(await commit(result,'Adoption finalized and record saved.'))closeModal()};
  }
  function renderSurrenders(){
    const rows=Surrenders.all().slice().reverse();
    $('#surrenders').innerHTML=`<div class="section-head"><div><h2>Surrender requests</h2><p class="muted">An inquiry stays separate from animal intake until staff accepts it and records the intake.</p></div><span class="badge pending">${rows.filter(s=>['inquiry','waitlisted'].includes(s.status)).length} open</span></div><div class="case-list">${rows.map(s=>`<article class="case-card"><div class="row"><div><h3>${esc(s.animalName)} <span class="muted">· ${esc(s.species)} / ${esc(s.breed)}</span></h3><span class="muted">${esc(s.partyName)} · ${esc(s.contact)} · ${esc(s.address||'Address not provided')}</span></div>${badge(s.status)}</div><p><b>Reason:</b> ${esc(s.reason)}</p>${s.details?`<p class="muted">${esc(s.details)}</p>`:''}${s.decisionReason?`<p class="decision-note">${esc(s.decisionReason)}</p>`:''}<div class="row action-row"><button class="btn ghost sm" data-review-surrender="${esc(s.id)}">Review request</button>${s.status==='accepted'&&!s.petId?`<button class="btn sm" data-intake-surrender="${esc(s.id)}">Create intake record</button>`:''}${s.petId?`<button class="btn ghost sm" data-view-surrender-pet="${esc(s.petId)}">View linked animal</button>`:''}</div></article>`).join('')||'<div class="empty-panel"><h3>No surrender inquiries</h3><p class="muted">Public inquiries will appear here for review.</p></div>'}</div>`;
    document.querySelectorAll('[data-review-surrender]').forEach(button=>button.onclick=()=>surrenderReviewForm(button.dataset.reviewSurrender));
    document.querySelectorAll('[data-intake-surrender]').forEach(button=>button.onclick=()=>{const s=Surrenders.get(button.dataset.intakeSurrender);if(s)animalForm(null,{id:s.id,animalName:s.animalName,species:s.species,breed:s.breed,sex:s.sex,age:s.age,source:'surrendered'})});
    document.querySelectorAll('[data-view-surrender-pet]').forEach(button=>button.onclick=()=>showPet(button.dataset.viewSurrenderPet));
  }
  function surrenderReviewForm(id){
    const row=Surrenders.get(id);if(!row)return;
    openModal(`Review surrender · ${esc(row.animalName)}`,`<form id="surrenderReview" class="form"><p class="muted">Review capacity and the animal’s needs. Accepting records interest; create a separate intake record after acceptance.</p><label>Outcome<select name="status">${SUR_STATUS.map(([key,label])=>`<option value="${key}" ${row.status===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label><label>Reason or next step<textarea name="reason" rows="3" maxlength="1000">${esc(row.decisionReason||'')}</textarea></label><button class="btn" type="submit">Save outcome</button></form>`);
    $('#surrenderReview').onsubmit=async event=>{event.preventDefault();const result=reviewSurrender(id,Object.fromEntries(new FormData(event.currentTarget)));if(await commit(result,'Surrender outcome saved.'))closeModal()};
  }
  function renderFollowups(){
    const rows=followUps();$('#followups').innerHTML=`<div class="section-head"><div><h2>Health follow-ups</h2><p class="muted">Veterinarians record completion and clinical notes.</p></div><div class="followup-summary compact"><div><b>${rows.filter(x=>x.overdue).length}</b><span>Overdue</span></div><div><b>${rows.filter(x=>!x.overdue).length}</b><span>Upcoming</span></div></div></div>${rows.length?`<div class="case-list">${rows.map(({rec,pet:p,overdue})=>`<article class="case-card follow-card ${overdue?'overdue':''}"><div class="row"><h3>${esc(p.name)} <span class="sid">${esc(p.shelterId)}</span></h3><span class="badge ${overdue?'rejected':'scheduled'}">${overdue?'Overdue':'Upcoming'}</span></div><p>${esc(rec.visitType)} · follow-up ${esc(rec.followUpDate)} · assigned veterinarian ${esc(rec.by||'Not recorded')}</p><span class="muted">Completion is available in the veterinary desk.</span></article>`).join('')}</div>`:'<div class="empty-panel"><h3>No open follow-ups</h3><p class="muted">New reminders appear when a veterinarian adds a follow-up date.</p></div>'}`;
  }
  function renderFosters(){
    const rows=Fosters.all().slice().reverse();
    $('#fosters').innerHTML=`<div class="section-head"><div><h2>Foster placements</h2><p class="muted">Caregiver contact details are visible to shelter staff only.</p></div><button class="btn" type="button" id="addFoster">Record placement</button></div><div class="record-list">${rows.map(f=>`<article class="record-row"><div class="record-primary"><div><b>${esc(pet(f.petId).name)}</b><small class="sid">${esc(pet(f.petId).shelterId||'')}</small><small>${esc(f.caregiver)} · ${esc(f.contact)}</small></div></div><div class="record-summary"><span>${esc(f.start)}${f.end?` – ${esc(f.end)}`:''}</span><span class="muted">Review ${fmtDate(f.review)}</span>${badge(f.status)}</div>${f.status==='active'?`<button class="btn ghost sm" data-end-foster="${esc(f.id)}">End placement</button>`:''}</article>`).join('')||'<p class="empty-panel">No foster placements recorded.</p>'}</div>`;
    $('#addFoster').onclick=()=>fosterForm();
    document.querySelectorAll('[data-end-foster]').forEach(button=>button.onclick=async()=>{const result=endFoster(button.dataset.endFoster);await commit(result,'Foster placement ended.')});
  }
  function fosterForm(){
    const animals=Pets.all().filter(p=>IN_CARE.has(p.status));
    if(!animals.length){toast('No animals are currently in shelter care.');return}
    openModal('Record foster placement',`<form id="fosterForm" class="form"><label>Animal<select name="petId">${animals.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.shelterId)}</option>`).join('')}</select></label><div class="two"><label>Caregiver name<input name="caregiver" required></label><label>Contact number<input name="contact" required></label></div><div class="two"><label>Placement start<input type="date" name="start" required value="${today()}"></label><label>Review date<input type="date" name="review"></label></div><label>Care notes<textarea name="notes" rows="3" maxlength="1200"></textarea></label><button class="btn" type="submit">Save placement</button></form>`);
    $('#fosterForm').onsubmit=async event=>{event.preventDefault();const result=saveFoster(Object.fromEntries(new FormData(event.currentTarget)));if(await commit(result,'Foster placement recorded.'))closeModal()};
  }
  function renderAdoptions(){
    const rows=Adoptions.all().slice().sort((a,b)=>b.releaseDate.localeCompare(a.releaseDate));
    $('#adoptions').innerHTML=`<div class="section-head"><div><h2>Adoption history</h2><p class="muted">Finalized releases remain attached to the animal and the approved application. Private adopter updates appear on each record.</p></div><span class="badge adopted">${rows.length} recorded</span></div><div class="case-list">${rows.map(a=>{
      const notes=[...(a.feedback||[])].slice().reverse();
      return `<article class="case-card"><div class="row"><div><h3>${esc(pet(a.petId).name)} → ${esc(a.adopterName)}</h3><span class="muted">${esc(pet(a.petId).shelterId||'')} · ${esc(a.contact)} · released ${esc(a.releaseDate)}</span></div><span class="badge adopted">Adopted</span></div>
        <div class="case-meta">Agreement ${esc(a.agreementRef||'—')} · Recorded by ${esc(a.by||'')}</div>
        ${notes.length?`<details open><summary>Private updates from adopter (${notes.length})</summary><ul class="rec">${notes.map(note=>`<li>${esc(note.text)}<br><span class="muted">${esc(when(note.at))}</span></li>`).join('')}</ul></details>`:'<p class="muted">No private updates from the adopter yet.</p>'}
      </article>`;
    }).join('')||'<div class="empty-panel"><h3>No finalized adoptions yet</h3><p class="muted">Completed releases will appear here with agreement details and adopter updates.</p></div>'}</div>`;
  }
  function renderMedicine(){
    const rows=Meds.all().slice().reverse();
    $('#medicine').innerHTML=`<div class="section-head"><div><h2>Medicine and supply requests</h2><p class="muted">Requests come from the veterinary desk. Record when the shelter has supplied or declined them.</p></div></div><div class="tw"><table><thead><tr><th>Animal</th><th>Request</th><th>Dosage / quantity</th><th>Urgency</th><th>Requested by</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows.map(m=>`<tr><td>${esc(pet(m.petId).name)}</td><td><b>${esc(m.medicine)}</b><br><span class="muted">${esc(m.notes)}</span></td><td>${esc(m.dosage)}</td><td>${esc(m.urgency)}</td><td>${esc(m.by)}<br><span class="muted">${esc(m.date)}</span></td><td>${badge(m.status)}</td><td>${m.status==='requested'?`<button class="btn good sm" data-med-status="fulfilled" data-med-id="${esc(m.id)}">Mark supplied</button><button class="btn ghost sm" data-med-status="declined" data-med-id="${esc(m.id)}">Decline</button>`:'—'}</td></tr>`).join('')||'<tr><td colspan="7" class="muted">No medicine requests.</td></tr>'}</tbody></table></div>`;
    document.querySelectorAll('[data-med-id]').forEach(button=>button.onclick=async()=>{const list=Meds.all(),item=list.find(x=>x.id===button.dataset.medId);if(!item)return;item.status=button.dataset.medStatus;Meds.save(list);audit(button.dataset.medStatus==='fulfilled'?'Fulfil medicine request':'Decline medicine request','MedicineRequest',item.id,item.medicine);await commit({ok:true},button.dataset.medStatus==='fulfilled'?'Marked as supplied.':'Request declined.')});
  }
  function renderAccounts(){
    const rows=Users.all().slice().sort((a,b)=>a.name.localeCompare(b.name));
    $('#accounts').innerHTML=`<div class="section-head"><div><h2>Accounts and roles</h2><p class="muted">Only shelter managers can create, deactivate, reset passwords, or change account roles.</p></div><button class="btn" type="button" id="createAccount">Add staff account</button></div><div class="tw"><table><thead><tr><th>Name</th><th>Email / phone</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows.map(u=>`<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.email)}<br><span class="muted">${esc(u.phone||'')}</span></td><td>${esc(ROLE[u.role])}</td><td>${u.active===false?'<span class="badge rejected">Inactive</span>':'<span class="badge available">Active</span>'}</td><td><div class="table-actions">${u.id===manager.id?'<span class="muted">Signed in</span>':`<button class="btn ghost sm" data-role-user="${esc(u.id)}">Change role</button><button class="btn ghost sm" data-toggle-user="${esc(u.id)}" data-active="${u.active===false?'1':'0'}">${u.active===false?'Reactivate':'Deactivate'}</button>`}<button class="btn ghost sm" data-password-user="${esc(u.id)}">Reset password</button></div></td></tr>`).join('')}</tbody></table></div>`;
    $('#createAccount').onclick=()=>accountForm();
    document.querySelectorAll('[data-role-user]').forEach(button=>button.onclick=()=>accountRoleForm(button.dataset.roleUser));
    document.querySelectorAll('[data-toggle-user]').forEach(button=>button.onclick=async()=>{const row=Users.get(button.dataset.toggleUser),result=setUser(row.id,{active:button.dataset.active==='1'});await commit(result,button.dataset.active==='1'?'Account reactivated.':'Account deactivated.')});
    document.querySelectorAll('[data-password-user]').forEach(button=>button.onclick=()=>passwordForm(button.dataset.passwordUser));
  }
  function accountRoleForm(id){
    const row=Users.get(id);if(!row)return;
    openModal('Change account role',`<p class="muted">${esc(row.name)} · ${esc(row.email)}</p><form id="roleForm" class="form"><label>Role<select name="role">${Object.entries(ROLE).map(([key,label])=>`<option value="${key}" ${row.role===key?'selected':''}>${esc(label)}</option>`).join('')}</select></label><button class="btn" type="submit">Save role</button></form>`);
    $('#roleForm').onsubmit=async event=>{event.preventDefault();const role=new FormData(event.currentTarget).get('role'),result=setUser(id,{role});if(await commit(result,'Account role updated.'))closeModal()};
  }
  function accountForm(){
    openModal('Create a shelter account',`<form id="accountForm" class="form"><label>Full name<input name="name" required maxlength="100"></label><label>Email<input name="email" type="email" required maxlength="254"></label><label>Mobile number<input name="phone" type="tel" maxlength="24"></label><label>Role<select name="role"><option value="staff">Shelter staff</option><option value="vet">Veterinarian</option><option value="admin">Shelter manager</option></select></label><label>Temporary password<input name="pw" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label><p class="muted">Use 8+ characters with a capital letter and a number. The account holder can change it later.</p><button class="btn" type="submit">Create account</button></form>`);
    $('#accountForm').onsubmit=async event=>{event.preventDefault();const result=createUser(Object.fromEntries(new FormData(event.currentTarget)));if(await commit(result,'Account created.'))closeModal()};
  }
  function passwordForm(id){
    const row=Users.get(id);if(!row)return;
    openModal('Reset account password',`<p class="muted">${esc(row.name)} · ${esc(row.email)}</p><form id="passwordForm" class="form"><label>New password<input name="password" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label><label>Confirm new password<input name="confirm" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label><p class="err" id="passwordError" role="alert"></p><button class="btn" type="submit">Save password</button></form>`);
    $('#passwordForm').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget,password=new FormData(form).get('password'),confirmPassword=new FormData(form).get('confirm');if(password.length<8||!/[A-Z]/.test(password)||!/[0-9]/.test(password)){$('#passwordError').textContent='Use at least 8 characters, one capital letter, and one number.';return}if(password!==confirmPassword){$('#passwordError').textContent='The passwords do not match.';return}const result=setUser(id,{pw:password});if(await commit(result,'Password reset.'))closeModal()};
  }
  function renderActivity(){
    const rows=Audit.all().slice().reverse();
    $('#activity').innerHTML=`<div class="section-head"><div><h2>Activity log</h2><p class="muted">Timestamped changes to animal, application, health and account records.</p></div><span class="muted">Showing ${Math.min(rows.length,500)} recent entries</span></div><div class="activity-list">${rows.map(a=>`<article class="activity-row"><span class="activity-dot"></span><div><b>${esc(a.action)}</b><span class="muted">${esc(a.user)} · ${esc(a.entity)} · ${esc(a.detail)}</span></div><time>${esc(when(a.at))}</time></article>`).join('')||'<p class="muted">No activity entries yet.</p>'}</div>`;
  }
  $('#adminApp').addEventListener('click',event=>{const button=event.target.closest('[data-t]');if(!button)return;setTimeout(()=>window.scrollTo({top:0,behavior:'smooth'}),0)});
  window.addEventListener('ss:reloaded',()=>{try{renderAll()}catch{}});
  renderAll();
 } catch(error) {
   const app=$('#adminApp');
   if(app) app.innerHTML=`<section class="load-error" role="alert"><h1>Dashboard couldn’t load</h1><p>${esc(error?.message||'The shelter records could not be displayed.')}</p><button class="btn" type="button" onclick="location.reload()">Try again</button></section>`;
   console.error('ShelterSync dashboard render failed',error);
 }
});
