window.addEventListener('ss:ready',()=>{
  const grid=petGrid($('#grid'),{available:true});
  const pets=Pets.all().filter(p=>p.status==='available');
  $('#stats').innerHTML=[[pets.length,'pets looking for a home'],[new Set(pets.map(p=>p.species)).size,'species represented']]
    .map(([count,label])=>`<div><b>${count}</b><small>${label}</small></div>`).join('');
  const featured=['Dog','Cat','Rabbit','Bird','Hamster','Turtle'];
  const speciesPhotos={
    Dog:'/assets/pets/buddy.jpg',
    Cat:'/assets/pets/luna.jpg',
    Rabbit:'/assets/pets/mochi.jpg',
    Bird:'/assets/pets/kiko.jpg',
    Hamster:'/assets/pets/biscuit.jpg',
    Turtle:'/assets/pets/turtle.jpg'
  };
  $('#chips').innerHTML=featured.map(species=>`<button class="chip" type="button" data-s="${species}">
    <img src="${speciesPhotos[species]}" alt="${esc(species)} available for adoption">
    <span>${species}s</span>
  </button>`).join('');
  document.querySelectorAll('.chip').forEach(chip=>chip.addEventListener('click',()=>{grid.setSpecies(chip.dataset.s);location.hash='pets'}));
  const form=$('#surrenderForm');
  if(form)form.addEventListener('submit',async event=>{
    event.preventDefault();const button=form.querySelector('button[type="submit"]'),error=$('#surrenderError');
    const fields=Object.fromEntries(new FormData(form));fields.ack=$('#surrenderAck').checked;error.textContent='';button.disabled=true;button.textContent='Sending request…';
    const result=submitSurrender(fields);
    if(fail(result)){button.disabled=false;button.textContent='Send surrender inquiry';return}
    try{await DB.flush();form.reset();toast('Inquiry sent. Shelter staff will review it; submission does not guarantee acceptance.');}
    catch(problem){error.textContent=problem.message||'The inquiry could not be saved. Please try again.';}
    button.disabled=false;button.textContent='Send surrender inquiry';
  });
});
