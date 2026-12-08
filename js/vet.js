window.addEventListener('ss:ready',()=>{
  const vet=Auth.guard('vet');if(!vet)return;
  $('#vetApp').innerHTML=`<div class="page-heading"><div><h1>Veterinary desk</h1><p class="muted" id="who"></p></div><div class="privacy-note">Clinical entries are limited to veterinary accounts. ShelterSync records care; it does not diagnose or prescribe.</div></div>
    <div class="tabs"><button class="on" data-t="health">Health records</button><button data-t="followups">Follow-ups</button><button data-t="medicine">Medicine requests</button></div>
    <section class="pane" id="health"><div class="filters"><input type="search" id="petQuery" placeholder="Search by name, species, breed or Shelter ID" aria-label="Search animal records"></div><div class="vets" id="healthCards"></div></section>
    <section class="pane" id="followups" hidden><div id="followupList"></div></section>
    <section class="pane" id="medicine" hidden><div class="tw"><table><thead><tr><th>Requested</th><th>Animal</th><th>Medicine</th><th>Dosage</th><th>Urgency</th><th>Status</th></tr></thead><tbody id="medicineRows"></tbody></table></div></section>`;
  $('#who').textContent=`Signed in as ${vet.name}`;tabs();
  const commit=async(result,message,render)=>{if(fail(result))return false;try{await DB.flush();if(render)render();if(message)toast(message);return true}catch(error){toast(error.message||'Could not save changes.');return false}};
  function renderHealth(){
    const query=$('#petQuery').value.trim().toLowerCase();
    const pets=Pets.all().filter(p=>`${p.name} ${p.species} ${p.breed} ${p.shelterId}`.toLowerCase().includes(query));
    $('#healthCards').innerHTML=pets.length?pets.map(pet=>{
      const records=recsFor(pet.id);
      return `<article class="vc"><div class="row"><h3 class="who">${pic(pet,'th')} ${esc(pet.name)}</h3>${badge(pet.status)}</div><p class="muted">${esc(pet.shelterId)} · ${esc(pet.species)} · ${esc(pet.breed)} · ${esc(pet.age)}</p>
        ${pet.medicalCare?'<span class="badge medical">Under medical care</span>':''}<ul class="rec clinical-list">${records.slice(0,4).map(record=>`<li><div class="row"><b>${esc(record.visitType)}</b><span class="muted">${esc(record.date)}</span></div><span>${esc(record.findings)}</span>${record.treatment?`<br><span class="muted">${esc(record.treatment)}</span>`:''}${record.followUpDate?`<br><span class="follow-label">Follow-up ${esc(record.followUpDate)} · ${esc(record.followUpStatus==='completed'?'completed':(record.followUpDate<today()?'overdue':'scheduled'))}</span>`:''}<div class="row record-actions"><button class="btn ghost sm" type="button" data-edit-record="${esc(record.id)}">Correct entry</button></div></li>`).join('')||'<li class="muted">No clinical entries recorded.</li>'}</ul>
        <div class="row action-row"><button class="btn sm" type="button" data-add-record="${esc(pet.id)}">Add health entry</button><button class="btn ghost sm" type="button" data-request-medicine="${esc(pet.id)}">Request medicine</button></div></article>`;
    }).join(''):'<p class="empty">No animals match this search.</p>';
    document.querySelectorAll('[data-add-record]').forEach(button=>button.onclick=()=>recordForm(button.dataset.addRecord));
    document.querySelectorAll('[data-request-medicine]').forEach(button=>button.onclick=()=>medicineForm(button.dataset.requestMedicine));
    document.querySelectorAll('[data-edit-record]').forEach(button=>button.onclick=()=>editRecord(button.dataset.editRecord));
  }
  function recordForm(petId,record){
    const pet=Pets.get(petId);if(!pet)return;
    const editing=!!record;
    openModal(editing?'Correct clinical entry':`Add health entry · ${esc(pet.name)}`,`<p class="muted">Corrections keep the previous entry and the reason for the change.</p><form id="recordForm" class="form">
      <div class="two"><label>Visit type<select name="visitType">${VISITS.map(type=>`<option ${record?.visitType===type?'selected':''}>${type}</option>`).join('')}</select></label><label>Visit date<input type="date" name="date" required value="${esc(record?.date||today())}"></label></div>
      <label>Observations and findings<textarea name="findings" rows="3" required maxlength="3000">${esc(record?.findings||'')}</textarea></label>
      <label>Treatment or vaccination details<textarea name="treatment" rows="2" maxlength="2000">${esc(record?.treatment||'')}</textarea></label>
      <div class="two"><label>Next follow-up date (optional)<input type="date" name="followUpDate" value="${esc(record?.followUpDate||'')}"></label><label class="check-card"><input type="checkbox" name="medicalCare" ${pet.medicalCare?'checked':''}><span>Animal currently requires medical monitoring</span></label></div>
      ${editing?'<label>Reason for correction<textarea name="reason" rows="2" required maxlength="1000"></textarea></label>':''}<p class="muted">ShelterSync stores the entry and reminder date; clinical decisions remain with veterinary personnel.</p>
      <button class="btn" type="submit">${editing?'Save correction':'Save health entry'}</button></form>`);
    $('#recordForm').addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,fields=Object.fromEntries(new FormData(form));fields.medicalCare=form.elements.medicalCare.checked;
      const result=editing?correctRecord(record.id,fields):addRecord(petId,fields);
      if(await commit(result,editing?'Clinical correction saved.':'Health entry saved.',renderHealth))closeModal();
    });
  }
  function editRecord(id){const record=Records.get(id);if(record)recordForm(record.petId,record)}
  function renderFollowups(){
    const rows=followUps();
    $('#followupList').innerHTML=rows.length?`<div class="followup-summary"><div><b>${rows.filter(row=>row.overdue).length}</b><span>Overdue</span></div><div><b>${rows.filter(row=>!row.overdue).length}</b><span>Upcoming</span></div></div><div class="case-list">${rows.map(({rec,pet,overdue})=>`<article class="case-card follow-card ${overdue?'overdue':''}"><div class="row"><div><h3>${esc(pet.name)} <span class="sid">${esc(pet.shelterId)}</span></h3><span class="muted">${esc(rec.visitType)} · follow-up ${esc(rec.followUpDate)}</span></div><span class="badge ${overdue?'rejected':'scheduled'}">${overdue?'Overdue':'Upcoming'}</span></div><p>${esc(rec.findings)}</p><button class="btn sm" type="button" data-complete-followup="${esc(rec.id)}">Record follow-up complete</button></article>`).join('')}</div>`:'<div class="empty-panel"><h3>No scheduled follow-ups</h3><p class="muted">Follow-up dates entered in a health record appear here until completed.</p></div>';
    document.querySelectorAll('[data-complete-followup]').forEach(button=>button.onclick=()=>followupForm(button.dataset.completeFollowup));
  }
  function followupForm(id){
    const record=Records.get(id);if(!record)return;
    openModal('Complete health follow-up',`<p class="muted">${esc(petName(record.petId))} · ${esc(record.followUpDate)}</p><form id="followupForm" class="form"><label>Visit notes<textarea name="notes" rows="4" maxlength="2000" placeholder="Add a short completion note"></textarea></label><button class="btn" type="submit">Mark complete</button></form>`);
    $('#followupForm').onsubmit=async event=>{event.preventDefault();const notes=new FormData(event.currentTarget).get('notes'),result=completeFollowUp(id,notes);if(await commit(result,'Follow-up marked complete.',()=>{renderFollowups();renderHealth()}))closeModal()};
  }
  function renderMedicine(){
    const rows=Meds.all().filter(item=>item.byId===vet.id||item.by===vet.name).slice().reverse();
    $('#medicineRows').innerHTML=rows.map(item=>`<tr><td>${esc(item.date)}</td><td>${esc(petName(item.petId))}</td><td><b>${esc(item.medicine)}</b><br><span class="muted">${esc(item.notes)}</span></td><td>${esc(item.dosage)}</td><td>${esc(item.urgency)}</td><td>${badge(item.status)}</td></tr>`).join('')||'<tr><td colspan="6" class="muted">No requests yet. Use “Request medicine” from an animal record.</td></tr>';
  }
  function medicineForm(petId){
    const pet=Pets.get(petId);if(!pet)return;
    openModal(`Request supply · ${esc(pet.name)}`,`<form id="medicineForm" class="form"><label>Medicine or supply<input name="medicine" required maxlength="160"></label><div class="two"><label>Dosage or quantity<input name="dosage" required maxlength="200" placeholder="As recorded in the treatment plan"></label><label>Urgency<select name="urgency"><option>Normal</option><option>Urgent</option></select></label></div><label>Reason<textarea name="notes" rows="3" required maxlength="1000"></textarea></label><button class="btn" type="submit">Send request to the shelter</button></form>`);
    $('#medicineForm').onsubmit=async event=>{
      event.preventDefault();const fields=Object.fromEntries(new FormData(event.currentTarget)),rows=Meds.all();
      rows.push({id:uid(),petId,...fields,by:vet.name,byId:vet.id,date:today(),status:'requested'});Meds.save(rows);audit('Request medicine','MedicineRequest',rows.at(-1).id,`${pet.shelterId} ${fields.medicine}`);
      try{await DB.flush();closeModal();renderMedicine();toast('Request sent to shelter staff.')}catch(error){toast(error.message||'Could not save the request.')}
    };
  }
  $('#petQuery').oninput=renderHealth;
  const refresh=()=>{renderHealth();renderFollowups();renderMedicine()};
  window.addEventListener('ss:reloaded',refresh);
  refresh();
  function petName(id){return (Pets.get(id)||{name:'Animal record'}).name}
});
