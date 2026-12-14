import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const DATA_DIR = join(ROOT, 'data');
const DB_PATH = join(DATA_DIR, 'sheltersync.sqlite');
const PORT = Number(process.env.PORT || 4173);
mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','staff','vet','adopter')),
    phone TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
    password_hash TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS animals (
    id TEXT PRIMARY KEY, shelter_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    species TEXT NOT NULL, breed TEXT NOT NULL, operational_status TEXT NOT NULL,
    intake_date TEXT NOT NULL, profile_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS animal_status_history (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL REFERENCES animals(id),
    from_status TEXT NOT NULL DEFAULT '', to_status TEXT NOT NULL, reason TEXT NOT NULL,
    changed_by TEXT NOT NULL, changed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS animal_location_history (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL REFERENCES animals(id),
    location TEXT NOT NULL, changed_by TEXT NOT NULL, changed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS medical_records (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL REFERENCES animals(id),
    recorder_id TEXT REFERENCES users(id), visit_type TEXT NOT NULL, visit_date TEXT NOT NULL,
    follow_up_date TEXT, follow_up_status TEXT NOT NULL DEFAULT '', record_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS adoption_applications (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL REFERENCES animals(id),
    applicant_id TEXT REFERENCES users(id), submitted_at TEXT NOT NULL,
    status TEXT NOT NULL, application_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS adoption_appointments (
    id TEXT PRIMARY KEY, application_id TEXT NOT NULL UNIQUE REFERENCES adoption_applications(id),
    appointment_date TEXT NOT NULL, appointment_time TEXT NOT NULL, status TEXT NOT NULL,
    staff_id TEXT REFERENCES users(id), appointment_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS surrender_requests (
    id TEXT PRIMARY KEY, linked_animal_id TEXT REFERENCES animals(id), submitted_at TEXT NOT NULL,
    status TEXT NOT NULL, request_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS adoption_records (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL UNIQUE REFERENCES animals(id),
    application_id TEXT REFERENCES adoption_applications(id), adopter_id TEXT REFERENCES users(id),
    release_date TEXT NOT NULL, adoption_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS foster_placements (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL REFERENCES animals(id), status TEXT NOT NULL,
    placement_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS medicine_requests (
    id TEXT PRIMARY KEY, animal_id TEXT NOT NULL REFERENCES animals(id),
    requester_id TEXT REFERENCES users(id), status TEXT NOT NULL, request_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), occurred_at TEXT NOT NULL,
    action TEXT NOT NULL, entity TEXT NOT NULL, detail TEXT NOT NULL, log_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), entity TEXT NOT NULL,
    entity_id TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT
  );
  CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_animals_status ON animals(operational_status);
  CREATE INDEX IF NOT EXISTS idx_medical_followups ON medical_records(follow_up_date, follow_up_status);
  CREATE INDEX IF NOT EXISTS idx_applications_status ON adoption_applications(status);
  CREATE INDEX IF NOT EXISTS idx_surrenders_status ON surrender_requests(status);
  CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(occurred_at);
`);

const seed = JSON.parse(readFileSync(join(ROOT, 'seed-state.json'), 'utf8'));
const passwordHash = password => {
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${key}`;
};
const verifyPassword = (password, saved) => {
  if(String(password).length>128)return false;
  const [salt, key] = String(saved || '').split(':');
  if (!salt || !key) return false;
  const expected = Buffer.from(key, 'hex');
  const actual = scryptSync(String(password), salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};
const read = sql => db.prepare(sql).all();
const parse = text => JSON.parse(text);
const json = value => JSON.stringify(value);
const uid = () => randomBytes(12).toString('hex');
const now = () => new Date().toISOString();
const sha = value => createHash('sha256').update(value).digest('hex');
const loginAttempts = new Map();
const purgeExpiredSessions = () => {
  db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now());
};
const checkLoginRate = req => {
  const ip = String(req.socket?.remoteAddress || 'local');
  const t = Date.now();
  let entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= t) entry = { count: 0, resetAt: t + 15 * 60 * 1000 };
  entry.count += 1;
  loginAttempts.set(ip, entry);
  if (entry.count > 20) {
    throw Object.assign(new Error('Too many sign-in attempts. Try again in a few minutes.'), { status: 429 });
  }
};
const clearLoginRate = req => {
  loginAttempts.delete(String(req.socket?.remoteAddress || 'local'));
};

function bootstrap() {
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n) return;
  const pw = {
    'admin@sheltersync.ph': 'admin123',
    'vet@sheltersync.ph': 'vet123',
    'staff@sheltersync.ph': 'staff123',
    'adopter@sheltersync.ph': 'adopt123'
  };
  db.exec('BEGIN');
  try {
    for (const user of seed.users) {
      db.prepare(`INSERT INTO users(id,email,name,role,phone,active,password_hash,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(user.id, user.email, user.name, user.role,
        user.phone || '', 1, passwordHash(pw[user.email]), now());
    }
    for (const key of ['pets','records','apps','surrenders','adoptions','fosters','meds','audit','seq','ver']) {
      saveCollection(key, seed[key]);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function saveCollection(key, value) {
  if (key === 'seq' || key === 'ver' || key === 'seeded') {
    db.prepare('INSERT INTO app_state(key,value_json) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json')
      .run(key, json(value));
    return;
  }
  if (!Array.isArray(value)) throw new Error('Expected a list of records.');
  if (key === 'users') {
    const put = db.prepare(`INSERT INTO users(id,email,name,role,phone,active,password_hash,created_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,name=excluded.name,
      role=excluded.role,phone=excluded.phone,active=excluded.active,password_hash=excluded.password_hash`);
    const byEmail = new Map(read('SELECT email,password_hash,created_at FROM users').map(u => [u.email.toLowerCase(), u]));
    for (const u of value) {
      if(u.pw&&(String(u.pw).length<8||String(u.pw).length>128||!/[A-Z]/.test(u.pw)||!/[0-9]/.test(u.pw)))throw Object.assign(new Error('Use 8 to 128 characters, including a capital letter and a number.'),{status:400});
      const old = byEmail.get(String(u.email).toLowerCase());
      const hash = u.pw ? passwordHash(u.pw) : (old?.password_hash || passwordHash(randomBytes(24).toString('hex')));
      put.run(u.id || uid(), u.email, u.name, u.role, u.phone || '', u.active === false ? 0 : 1,
        hash, old?.created_at || now());
    }
    return;
  }
  const upsert = (table, columns, row) => {
    const names = ['id', ...columns.map(([name]) => name)];
    const placeholders = names.map(() => '?').join(',');
    const updates = names.slice(1).map(name => `${name}=excluded.${name}`).join(',');
    const statement = db.prepare(`INSERT INTO ${table}(${names.join(',')}) VALUES(${placeholders}) ON CONFLICT(id) DO UPDATE SET ${updates}`);
    statement.run(row.id, ...columns.map(([, get]) => get(row)));
  };
  for (const row of value) {
    if (!row?.id) throw new Error(`${key} records need an ID.`);
    switch (key) {
      case 'pets':
        upsert('animals', [['shelter_id',x=>x.shelterId],['name',x=>x.name],['species',x=>x.species],['breed',x=>x.breed||'Unknown'],['operational_status',x=>x.status],['intake_date',x=>x.intakeDate||''],['profile_json',x=>{const {statusHistory,locationHistory,...profile}=x;return json(profile)}]], row);
        for (const h of row.statusHistory || []) {
          upsert('animal_status_history', [['animal_id',()=>row.id],['from_status',x=>x.from||''],['to_status',x=>x.to],['reason',x=>x.reason||''],['changed_by',x=>x.user||''],['changed_at',x=>x.at||now()]], { ...h, id:`${row.id}-${h.at}-${h.to}` });
        }
        for (const h of row.locationHistory || []) {
          upsert('animal_location_history', [['animal_id',()=>row.id],['location',x=>x.location||''],['changed_by',x=>x.user||''],['changed_at',x=>x.at||now()]], { ...h, id:`${row.id}-${h.at}-${h.location}` });
        }
        break;
      case 'records':
        upsert('medical_records', [['animal_id',x=>x.petId],['recorder_id',x=>x.byId||null],['visit_type',x=>x.visitType],['visit_date',x=>x.date],['follow_up_date',x=>x.followUpDate||null],['follow_up_status',x=>x.followUpStatus||''],['record_json',json]], row);
        break;
      case 'apps': {
        upsert('adoption_applications', [['animal_id',x=>x.petId],['applicant_id',x=>x.userId||null],['submitted_at',x=>x.date||now()],['status',x=>x.status],['application_json',json]], row);
        const ap = row.appointment;
        if (ap) upsert('adoption_appointments', [['application_id',()=>row.id],['appointment_date',x=>x.date||''],['appointment_time',x=>x.time||''],['status',x=>x.status||'scheduled'],['staff_id',x=>x.staffId||null],['appointment_json',()=>json(ap)]], { ...ap, id:`appointment-${row.id}` });
        break;
      }
      case 'surrenders':
        upsert('surrender_requests', [['linked_animal_id',x=>x.petId||null],['submitted_at',x=>x.date||now()],['status',x=>x.status],['request_json',json]], row);
        break;
      case 'adoptions':
        upsert('adoption_records', [['animal_id',x=>x.petId],['application_id',x=>x.appId||null],['adopter_id',x=>x.userId||null],['release_date',x=>x.releaseDate],['adoption_json',json]], row);
        break;
      case 'fosters':
        upsert('foster_placements', [['animal_id',x=>x.petId],['status',x=>x.status],['placement_json',json]], row);
        break;
      case 'meds':
        upsert('medicine_requests', [['animal_id',x=>x.petId],['requester_id',x=>x.byId||null],['status',x=>x.status],['request_json',json]], row);
        break;
      case 'audit':
        upsert('audit_logs', [['user_id',x=>x.userId||null],['occurred_at',x=>x.at||now()],['action',x=>x.action||''],['entity',x=>x.entity||''],['detail',x=>x.detail||''],['log_json',json]], row);
        break;
      case 'notifications':
        upsert('notifications', [['user_id',x=>x.userId],['entity',x=>x.entity],['entity_id',x=>x.entityId],['message',x=>x.message],['created_at',x=>x.createdAt],['read_at',x=>x.readAt||null]], row);
        break;
      default: throw new Error('That data collection cannot be changed.');
    }
  }
}

function allData() {
  const users = read('SELECT id,name,email,role,phone,active FROM users ORDER BY name').map(u => ({...u,active:!!u.active}));
  const collection = (table, field) => read(`SELECT ${field} FROM ${table}`).map(x => parse(x[field]));
  const state = {
    users,
    pets: collection('animals','profile_json'),
    records: collection('medical_records','record_json'),
    apps: collection('adoption_applications','application_json'),
    surrenders: collection('surrender_requests','request_json'),
    adoptions: collection('adoption_records','adoption_json'),
    fosters: collection('foster_placements','placement_json'),
    meds: collection('medicine_requests','request_json'),
    audit: collection('audit_logs','log_json'),
    notifications: read('SELECT id,user_id AS userId,entity,entity_id AS entityId,message,created_at AS createdAt,read_at AS readAt FROM notifications ORDER BY created_at DESC').map(n=>n)
  };
  const histories=read('SELECT id,animal_id,from_status,to_status,reason,changed_by,changed_at FROM animal_status_history ORDER BY changed_at,id');
  const locations=read('SELECT id,animal_id,location,changed_by,changed_at FROM animal_location_history ORDER BY changed_at,id');
  for(const animal of state.pets){
    animal.statusHistory=histories.filter(h=>h.animal_id===animal.id).map(h=>({from:h.from_status,to:h.to_status,reason:h.reason,user:h.changed_by,at:h.changed_at}));
    animal.locationHistory=locations.filter(h=>h.animal_id===animal.id).map(h=>({location:h.location,user:h.changed_by,at:h.changed_at}));
  }
  for (const row of read('SELECT key,value_json FROM app_state')) state[row.key] = parse(row.value_json);
  return state;
}

function userFor(req) {
  const cookie = req.headers.cookie || '';
  const token = cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('ss_session='))?.slice('ss_session='.length);
  if (!token) return null;
  const found = db.prepare(`SELECT users.id,users.name,users.email,users.role,users.phone,users.active
    FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE sessions.token_hash=? AND sessions.expires_at>?`).get(sha(decodeURIComponent(token)),now());
  return found && found.active ? found : null;
}
const publicPet = pet => ({ ...pet, medicalCare: false, statusHistory: undefined, locationHistory: undefined, location: undefined, intakeDate: undefined, intakeSource: undefined, photo: pet.photo || '' });
const currentVer = () => {
  const row = db.prepare(`SELECT value_json FROM app_state WHERE key='ver'`).get();
  return row ? Number(parse(row.value_json)) || 0 : 0;
};
const bumpVer = () => {
  const next = currentVer() + 1;
  saveCollection('ver', next);
  return next;
};
function stateFor(user) {
  const s = allData();
  const ver = Number(s.ver) || 0;
  if (user?.role === 'admin') {
    delete s.notifications;
    s.records=s.records.map(r=>({id:r.id,petId:r.petId,visitType:r.visitType,date:r.date,followUpDate:r.followUpDate,followUpStatus:r.followUpStatus}));
    s.ver = ver;
    return s;
  }
  if (user?.role === 'staff') {
    delete s.notifications;
    s.users = s.users.filter(u=>u.role==='admin'||u.role==='staff').map(u=>({id:u.id,name:u.name,role:u.role,active:u.active}));
    s.records = s.records.map(r=>({id:r.id,petId:r.petId,visitType:r.visitType,date:r.date,followUpDate:r.followUpDate,followUpStatus:r.followUpStatus}));
    s.ver = ver;
    return s;
  }
  if (user?.role === 'vet') {
    return { pets:s.pets, records:s.records, meds:s.meds.filter(m=>m.byId===user.id||m.by===user.name), users:s.users.filter(u=>u.id===user.id), seq:s.seq, ver };
  }
  const available = s.pets.filter(p=>p.status==='available').map(publicPet);
  if (user?.role === 'adopter') {
    const apps = s.apps.filter(a => a.userId === user.id);
    const adoptions = s.adoptions.filter(a => a.userId === user.id);
    const linkedIds = new Set([...apps.map(a => a.petId), ...adoptions.map(a => a.petId)].filter(Boolean));
    const petsById = new Map(available.map(p => [p.id, p]));
    for (const pet of s.pets) {
      if (linkedIds.has(pet.id) && !petsById.has(pet.id)) petsById.set(pet.id, publicPet(pet));
    }
    const pets = [...petsById.values()];
    const vaccination = s.records
      .filter(r => r.visitType === 'Vaccination' && pets.some(p => p.id === r.petId))
      .map(r => ({ id: r.id, petId: r.petId, visitType: r.visitType, date: r.date }));
    return {
      pets,
      records: vaccination,
      users: s.users.filter(u => u.id === user.id),
      apps,
      adoptions,
      notifications: s.notifications.filter(n => n.userId === user.id),
      ver
    };
  }
  const vaccination = s.records.filter(r=>r.visitType==='Vaccination'&&available.some(p=>p.id===r.petId)).map(r=>({id:r.id,petId:r.petId,visitType:r.visitType,date:r.date}));
  return { pets:available, records:vaccination, ver };
}

function auditFor(user, action, entity, entityId, detail) {
  const record = { id:uid(),at:now(),userId:user?.id||'',user:user?.name||'Public',action,entity,entityId:entityId||'',detail:detail||'' };
  saveCollection('audit',[...allData().audit,record]);
}
function writeCollection(key, value, user, inTransaction=false) {
  if (key === 'session') throw Object.assign(new Error('Session data is managed by the server.'),{status:400});
  const role = user?.role;
  let publicSurrenderAudit = [];
  const allowed = {
    users: role==='admin', pets: ['admin','staff'].includes(role)||role==='vet', records: role==='vet',
    apps: ['admin','staff','adopter'].includes(role) || !user,
    meds: ['admin','staff','vet'].includes(role), surrenders: ['admin','staff','adopter'].includes(role) || !user,
    adoptions: ['admin','staff','adopter'].includes(role), fosters: ['admin','staff'].includes(role),
    notifications: role==='adopter', audit: true, seq: ['admin','staff'].includes(role), ver: ['admin','staff'].includes(role), seeded: ['admin','staff'].includes(role)
  };
  if (!allowed[key]) throw Object.assign(new Error('You do not have permission to update that record.'),{status:403});
  const previous = allData()[key] || [];
  if(key==='users'){
    if(!Array.isArray(value)||value.some(u=>!u.id||!u.name||!/^\S+@\S+\.\S+$/.test(String(u.email||''))||!['admin','staff','vet','adopter'].includes(u.role)))throw Object.assign(new Error('Each account needs a name, valid email, and supported role.'),{status:400});
    const merged=new Map(previous.map(u=>[u.id,u]));value.forEach(u=>merged.set(u.id,{...merged.get(u.id),...u}));
    if(!Array.from(merged.values()).some(u=>u.role==='admin'&&u.active!==false))throw Object.assign(new Error('Keep at least one active shelter manager.'),{status:400});
    const self=merged.get(user.id);if(!self||self.role!=='admin'||self.active===false)throw Object.assign(new Error('You cannot remove your own manager access.'),{status:403});
  }
  if (key === 'apps' && role==='adopter') {
    if (!value.every(x=>x.userId===user.id)) throw Object.assign(new Error('You can only update your own applications.'),{status:403});
    const own = new Map(previous.filter(x=>x.userId===user.id).map(x=>[x.id,x]));
    const animals = new Map(allData().pets.map(p=>[p.id,p]));
    const seenPets = new Set();
    value = value.map(row=>{
      const old=own.get(row.id);
      if(!old){
        if(row.status!=='pending'||!animals.has(row.petId)||animals.get(row.petId).status!=='available') throw Object.assign(new Error('Applications can only be submitted for animals currently listed as available.'),{status:400});
        if(seenPets.has(row.petId)||previous.some(x=>x.userId===user.id&&x.petId===row.petId&&['pending','needs_info','approved'].includes(x.status))) throw Object.assign(new Error('You already have an open application for this animal.'),{status:409});
        seenPets.add(row.petId);
        return {...row,userId:user.id,name:user.name,status:'pending',appointment:null,checklist:{},decisionReason:''};
      }
      if(JSON.stringify(old)===JSON.stringify(row))return old;
      if(old.status!=='needs_info'||row.status!=='pending') throw Object.assign(new Error('Only an application marked as needing information can be updated.'),{status:403});
      return {...old,contact:row.contact,address:row.address,housing:row.housing,otherPets:row.otherPets,reason:row.reason,preferredVisit:row.preferredVisit,status:'pending',decisionReason:''};
    });
    const merged = previous.filter(x=>x.userId!==user.id).concat(value);
    value = merged;
  }
  if (key === 'apps') {
    const activeAppointments=value.filter(x=>x.appointment&&!['cancelled','no_show'].includes(x.appointment.status));
    for(let i=0;i<activeAppointments.length;i++)for(let j=i+1;j<activeAppointments.length;j++){
      const a=activeAppointments[i],b=activeAppointments[j],x=a.appointment,y=b.appointment;
      if(x.date===y.date&&x.time===y.time&&(x.staffId===y.staffId||a.petId===b.petId))
        throw Object.assign(new Error('That appointment time conflicts with another animal or staff booking.'),{status:409});
    }
    for(const application of value){
      if(!['pending','needs_info','approved','rejected'].includes(application.status))throw Object.assign(new Error('Choose a valid application status.'),{status:400});
      if(['needs_info','rejected'].includes(application.status)&&!String(application.decisionReason||'').trim())throw Object.assign(new Error('Add a reason for the application decision.'),{status:400});
      if(application.status==='approved'&&['idok','home','household','follow','policy'].some(k=>!application.checklist?.[k]))throw Object.assign(new Error('Complete the screening checklist before approval.'),{status:400});
      if(application.appointment){
        const assigned=db.prepare('SELECT role,active FROM users WHERE id=?').get(application.appointment.staffId);
        if(!application.appointment.date||!application.appointment.time||!assigned||!assigned.active||!['admin','staff'].includes(assigned.role))throw Object.assign(new Error('Appointments need a date, time, and active staff assignee.'),{status:400});
      }
    }
  }
  if (key === 'apps' && !user) {
    throw Object.assign(new Error('Sign in before changing applications.'),{status:401});
  }
  if (key === 'adoptions' && role==='adopter') {
    const originals = new Map(previous.filter(x=>x.userId===user.id).map(x=>[x.id,x]));
    const updated = value.map(x=>{
      const old=originals.get(x.id);
      if(!old) throw Object.assign(new Error('You cannot create adoption records.'),{status:403});
      return {...old,feedback:x.feedback};
    });
    value = previous.filter(x=>x.userId!==user.id).concat(updated);
  }
  if (key === 'surrenders' && (!user || role==='adopter')) {
    if(!Array.isArray(value)||value.some(x=>x.status!=='inquiry'||x.reviewedBy||x.petId||previous.some(old=>old.id===x.id))) throw Object.assign(new Error('Public forms can only create a new inquiry.'),{status:403});
    publicSurrenderAudit = value.map(row => ({
      id: uid(), at: now(), userId: user?.id || '', user: user?.name || 'Public',
      action: 'Submit surrender inquiry', entity: 'SurrenderRequest', entityId: row.id || '',
      detail: `${row.partyName || 'Inquiry'} · ${row.species || ''}`
    }));
    value = previous.concat(value);
  }
  if (key === 'meds' && role==='vet') {
    const own=new Map(previous.filter(x=>x.byId===user.id||x.by===user.name).map(x=>[x.id,x]));
    if(!Array.isArray(value)||value.some(x=>(x.byId&&x.byId!==user.id)||(x.by&&x.by!==user.name))) throw Object.assign(new Error('You can only submit your own medicine requests.'),{status:403});
    for(const request of value){
      const old=own.get(request.id);
      if(old&&JSON.stringify(old)!==JSON.stringify(request))throw Object.assign(new Error('Veterinarians can submit requests but cannot change their fulfillment status.'),{status:403});
      if(!old&&(request.status!=='requested'||!request.petId||!String(request.medicine||'').trim()||!String(request.dosage||'').trim()))throw Object.assign(new Error('A medicine request needs an animal, item, dosage, and requested status.'),{status:400});
    }
    value = previous.filter(x=>x.byId!==user.id&&x.by!==user.name).concat(value.map(x=>({...x,byId:user.id,by:user.name})));
  }
  if (key === 'meds' && ['admin','staff'].includes(role)) {
    if (!Array.isArray(value)) throw Object.assign(new Error('Medicine requests must be sent as a list.'), { status: 400 });
    const before = new Map(previous.map(row => [row.id, row]));
    const incoming = new Map(value.map(row => [row.id, row]));
    if (previous.some(row => !incoming.has(row.id)) || value.some(row => !before.has(row.id))) {
      throw Object.assign(new Error('Shelter staff can only update existing medicine requests.'), { status: 400 });
    }
    value = previous.map(old => {
      const next = incoming.get(old.id);
      if (JSON.stringify(old) === JSON.stringify(next)) return old;
      if (old.status !== 'requested' || !['fulfilled', 'declined'].includes(next.status)) {
        throw Object.assign(new Error('Medicine requests can only be marked as fulfilled or declined.'), { status: 400 });
      }
      return { ...old, status: next.status, reviewedBy: user.name, reviewedAt: now() };
    });
  }
  if(key==='notifications'&&role==='adopter'){
    const own=new Map(previous.filter(n=>n.userId===user.id).map(n=>[n.id,n]));
    for(const row of value){const old=own.get(row.id),validRead=!row.readAt||(!old?.readAt&&!Number.isNaN(new Date(row.readAt).getTime()));if(!old||row.userId!==user.id||row.message!==old.message||row.createdAt!==old.createdAt||row.entity!==old.entity||row.entityId!==old.entityId||!validRead||(old.readAt&&row.readAt!==old.readAt))throw Object.assign(new Error('You can only mark your own notifications as read.'),{status:403});}
    value=previous.filter(n=>n.userId!==user.id).concat(value);
  }
  if (key === 'pets') {
    const beforeRows=allData().pets,before=new Map(beforeRows.map(p=>[p.id,p]));
    if(role==='vet'){
      if(value.length!==beforeRows.length||value.some(animal=>{
        const old=before.get(animal.id);if(!old)return true;
        const {medicalCare:oldCare,...oldProfile}=old,{medicalCare:newCare,...newProfile}=animal;
        return JSON.stringify(oldProfile)!==JSON.stringify(newProfile);
      }))throw Object.assign(new Error('Veterinary accounts can update the medical monitoring flag, not the animal profile or operational status.'),{status:403});
    }
    const validStatuses=new Set(['new_intake','in_shelter','available','on_hold','adopted','transferred','deceased']);
    const adoptions=allData().adoptions;
    for(const animal of value){
      if(!validStatuses.has(animal.status)||!animal.shelterId||!animal.intakeDate||!animal.location) throw Object.assign(new Error('Animal records need a Shelter ID, intake date, location, and valid operational status.'),{status:400});
      const old=before.get(animal.id);
      if(!old&&animal.status==='available')throw Object.assign(new Error('Create an intake record before listing an animal for adoption.'),{status:400});
      if(old&&['adopted','transferred','deceased'].includes(old.status)&&animal.status!==old.status)throw Object.assign(new Error('Released or closed animal records cannot be reopened through the normal workflow.'),{status:400});
      if(animal.status==='available'&&animal.medicalCare&&!animal.medicalClearedAt) throw Object.assign(new Error('A veterinarian clearance is required before listing an animal under medical care.'),{status:400});
      if(animal.status==='adopted'&&old?.status!=='adopted'&&!adoptions.some(record=>record.petId===animal.id)) throw Object.assign(new Error('Create a finalized adoption record before changing an animal to adopted.'),{status:400});
      if(old&&old.status!==animal.status&&!(animal.statusHistory||[]).some(entry=>entry.from===old.status&&entry.to===animal.status&&entry.reason&&entry.user&&entry.at)) throw Object.assign(new Error('A status change needs a reason, staff member, and timestamp.'),{status:400});
    }
  }
  if (key === 'records') {
    const before=new Map(allData().records.map(record=>[record.id,record]));
    for(const record of value){
      if(!record.petId||!record.visitType||!record.date||!String(record.findings||'').trim()) throw Object.assign(new Error('Health entries need an animal, visit type, date, and findings.'),{status:400});
      if(record.followUpDate&&record.followUpDate<record.date)throw Object.assign(new Error('A follow-up cannot be before the visit date.'),{status:400});
      if(!['','scheduled','completed'].includes(record.followUpStatus||''))throw Object.assign(new Error('Choose a valid follow-up status.'),{status:400});
      const old=before.get(record.id);
      if(old&&JSON.stringify(old)!==JSON.stringify(record)){
        const clinicalFields=['petId','visitType','date','findings','treatment','by','byId'];
        const clinicalUnchanged=clinicalFields.every(key=>old[key]===record[key])&&old.followUpDate===record.followUpDate;
        const completing=clinicalUnchanged&&old.followUpStatus!=='completed'&&record.followUpStatus==='completed'&&!!old.followUpDate&&record.completedBy===user.name&&!!record.completedAt;
        if(clinicalUnchanged&&!completing)throw Object.assign(new Error('Follow-up records can only be changed when a veterinarian completes the scheduled visit.'),{status:400});
        const preserved=(record.history||[]).some(entry=>entry.findings===old.findings&&entry.date===old.date&&String(entry.reason||'').trim());
        if(!clinicalUnchanged&&!preserved)throw Object.assign(new Error('Corrections must preserve the previous entry and include a reason.'),{status:400});
      }
    }
  }
  if(key==='adoptions'){
    const oldIds=new Set(previous.map(x=>x.id)),apps=new Map(allData().apps.map(x=>[x.id,x]));
    for(const adoption of value){
      if(oldIds.has(adoption.id))continue;
      const application=apps.get(adoption.appId);
      if(!adoption.petId||!adoption.releaseDate||!String(adoption.adopterName||'').trim()||!String(adoption.contact||'').trim()||!String(adoption.agreementRef||'').trim()||!application||application.petId!==adoption.petId||application.status!=='approved'||application.appointment?.status!=='completed'||application.appointment?.outcome!=='proceed')
        throw Object.assign(new Error('Final release needs an approved application, a completed visit marked ready, and a complete adoption record.'),{status:400});
    }
  }
  if (key === 'audit') {
    const oldIds=new Set(previous.map(x=>x.id));
    const additions=value.filter(x=>!oldIds.has(x.id));
    if (additions.length > 30) throw Object.assign(new Error('Too many audit entries in one save.'), { status: 400 });
    if (!user) {
      // Public clients no longer write audit directly; surrender audit is server-authored.
      if (additions.length) throw Object.assign(new Error('Sign in before recording activity.'), { status: 401 });
      value = previous;
    } else if (role !== 'admin') {
      value = previous.concat(additions.map(entry => ({
        ...entry,
        userId: user.id,
        user: user.name,
        at: entry.at || now()
      })));
    } else {
      value = previous.concat(additions);
    }
  }
  try {
    if(!inTransaction)db.exec('BEGIN');
    saveCollection(key,value);
    if (publicSurrenderAudit.length) saveCollection('audit', [...allData().audit, ...publicSurrenderAudit]);
    if(key==='apps'&&['admin','staff'].includes(role)){
      const oldApps=new Map(previous.map(app=>[app.id,app])),notices=[];
      for(const app of value){
        const old=oldApps.get(app.id);if(!old?.userId)continue;
        const pet=allData().pets.find(row=>row.id===app.petId),petName=pet?.name||'your animal';
        let message='';
        if(old.status!==app.status)message=`Your application for ${petName} is now ${app.status.replace('_',' ')}.${app.decisionReason?` ${app.decisionReason}`:''}`;
        else if(JSON.stringify(old.appointment)!==JSON.stringify(app.appointment)&&app.appointment){
          const a=app.appointment;
          message=a.status==='scheduled'?`A meet-and-greet for ${petName} is scheduled for ${a.date} at ${a.time}.`:a.status==='completed'?`The meet-and-greet for ${petName} is complete${a.publicNote?`. ${a.publicNote}`:''}`:`The meet-and-greet for ${petName} was ${a.status.replace('_',' ')}.`;
        }
        if(message)notices.push({id:uid(),userId:app.userId,entity:'AdoptionApplication',entityId:app.id,message,createdAt:now(),readAt:''});
      }
      if(notices.length)saveCollection('notifications',[...allData().notifications,...notices]);
    }
    if(key==='adoptions'&&['admin','staff'].includes(role)){
      const oldIds=new Set(previous.map(row=>row.id)),notices=value.filter(row=>!oldIds.has(row.id)&&row.userId).map(row=>({id:uid(),userId:row.userId,entity:'AdoptionRecord',entityId:row.id,message:`The adoption of ${row.adopterName||'your animal'} has been finalized.`,createdAt:now(),readAt:''}));
      if(notices.length)saveCollection('notifications',[...allData().notifications,...notices]);
    }
    if(!inTransaction)db.exec('COMMIT');
  } catch (error) {
    if(!inTransaction)db.exec('ROLLBACK');
    if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') error = Object.assign(new Error('This change refers to a record that is not on file.'),{status:400});
    throw error;
  }
}

function send(res, status, value, headers={}) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
  res.end(JSON.stringify(value));
}
async function body(req) {
  let raw='';
  for await (const chunk of req) { raw += chunk; if(raw.length>8_000_000) throw Object.assign(new Error('Request is too large.'),{status:413}); }
  try { return JSON.parse(raw || '{}'); } catch { throw Object.assign(new Error('Request body must be valid JSON.'),{status:400}); }
}
const rolesHome = role => ({admin:'admin.html',staff:'admin.html',vet:'vet.html',adopter:'adopter.html'}[role]||'index.html');

async function handle(req,res) {
  const url = new URL(req.url,'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    try {
      purgeExpiredSessions();
      const user=userFor(req);
      if(req.method==='GET'&&url.pathname==='/api/state') return send(res,200,{user:user?{id:user.id,name:user.name,email:user.email,role:user.role,phone:user.phone}:null,data:stateFor(user)});
      if(req.method==='POST'&&url.pathname==='/api/animal-id') {
        if(!['admin','staff'].includes(user?.role))return send(res,403,{error:'Only shelter staff can create animal intake records.'});
        const state=allData(),used=new Set(state.pets.map(p=>p.shelterId));let n=Number(state.seq||0),shelterId='';
        do{n++;shelterId=`SS-${new Date().getFullYear()}-${String(n).padStart(4,'0')}`}while(used.has(shelterId));
        db.exec('BEGIN');try{saveCollection('seq',n);db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}
        return send(res,200,{shelterId,seq:n});
      }
      if(req.method==='POST'&&url.pathname==='/api/auth/login') {
        checkLoginRate(req);
        const {email,password}=await body(req), row=db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE').get(String(email||'').trim());
        if(!row||!verifyPassword(password||'',row.password_hash)||!row.active) return send(res,401,{error:'Email or password is incorrect.'});
        clearLoginRate(req);
        const token=randomBytes(32).toString('base64url'), expires=new Date(Date.now()+1000*60*60*12).toISOString();
        db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(token),row.id,expires);
        auditFor(row,'Sign in','User',row.id,row.role);
        return send(res,200,{user:{id:row.id,name:row.name,email:row.email,role:row.role,phone:row.phone},next:rolesHome(row.role)}, {'Set-Cookie':`ss_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`});
      }
      if(req.method==='POST'&&url.pathname==='/api/auth/register') {
        const form=await body(req), name=String(form.name||'').trim(), email=String(form.email||'').trim().toLowerCase(), phone=String(form.phone||'').trim(), password=String(form.password||'');
        if(name.length<2||!/^\S+@\S+\.\S+$/.test(email)||password.length<8||password.length>128||!/[A-Z]/.test(password)||!/[0-9]/.test(password)) return send(res,400,{error:'Enter a valid name, email, and a password with 8 to 128 characters, a capital letter, and a number.'});
        if(!/^(09|\+639)\d{9}$/.test(phone.replace(/[\s-]/g,''))) return send(res,400,{error:'Enter a valid Philippine mobile number.'});
        const id=uid();
        try { db.prepare(`INSERT INTO users(id,email,name,role,phone,active,password_hash,created_at) VALUES(?,?,?,'adopter',?,1,?,?)`).run(id,email,name,phone,passwordHash(password),now()); }
        catch { return send(res,409,{error:'That email already has an account. Sign in instead.'}); }
        const token=randomBytes(32).toString('base64url'), expires=new Date(Date.now()+1000*60*60*12).toISOString();
        db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(token),id,expires);
        auditFor({id,name},'Create adopter account','User',id,email);
        return send(res,201,{user:{id,name,email,role:'adopter',phone},next:'adopter.html'}, {'Set-Cookie':`ss_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`});
      }
      if(req.method==='POST'&&url.pathname==='/api/auth/logout') {
        const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('ss_session='))?.slice(11);
        if(user)auditFor(user,'Sign out','User',user.id,'');
        if(cookie) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(decodeURIComponent(cookie)));
        return send(res,200,{ok:true},{'Set-Cookie':'ss_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'});
      }
      if(req.method==='PUT'&&url.pathname.startsWith('/api/data/')) {
        const key=decodeURIComponent(url.pathname.slice('/api/data/'.length));
        const payload=await body(req);
        if(payload.baseVer!==undefined&&payload.baseVer!==null&&Number(payload.baseVer)!==currentVer()){
          return send(res,409,{error:'Someone else saved first. Refresh and try again.',ver:currentVer()});
        }
        db.exec('BEGIN');
        try{
          writeCollection(key,payload.value,user,true);
          const ver=bumpVer();
          db.exec('COMMIT');
          return send(res,200,{ok:true,ver});
        }catch(error){db.exec('ROLLBACK');throw error}
      }
      if(req.method==='PUT'&&url.pathname==='/api/batch') {
        const payload=await body(req),changes=payload.changes;
        if(!Array.isArray(changes)||changes.length>20)return send(res,400,{error:'A save batch must contain between 1 and 20 changes.'});
        if(payload.baseVer!==undefined&&payload.baseVer!==null&&Number(payload.baseVer)!==currentVer()){
          return send(res,409,{error:'Someone else saved first. Refresh and try again.',ver:currentVer()});
        }
        db.exec('BEGIN');
        try{
          for(const change of changes){
            if(change.key==='ver')continue;
            writeCollection(change.key,change.value,user,true);
          }
          const ver=bumpVer();
          db.exec('COMMIT');
          return send(res,200,{ok:true,ver});
        }catch(error){db.exec('ROLLBACK');throw error}
      }
      return send(res,404,{error:'API route not found.'});
    } catch(error) {
      return send(res,error.status||400,{error:error.message||'The request could not be completed.'});
    }
  }
  if(req.method!=='GET'&&req.method!=='HEAD') return send(res,405,{error:'Method not allowed.'});
  const pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  const target=resolve(ROOT,'.'+normalize(pathname));
  if(!target.startsWith(ROOT+sep)&&target!==ROOT) return send(res,403,{error:'Forbidden.'});
  const relative=target.slice(ROOT.length+1),staticPages=new Set(['index.html','login.html','register.html','admin.html','vet.html','adopter.html']);
  if(!staticPages.has(relative)&&!relative.startsWith(`css${sep}`)&&!relative.startsWith(`js${sep}`)&&!relative.startsWith(`assets${sep}`))return send(res,404,{error:'Not found.'});
  if(!existsSync(target)||!statSync(target).isFile()) return send(res,404,{error:'Not found.'});
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
  res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
  if(req.method==='HEAD') return res.end();
  createReadStream(target).pipe(res);
}

bootstrap();
purgeExpiredSessions();
const server=createServer(handle);
server.listen(PORT,'127.0.0.1',()=>console.log(`ShelterSync is running at http://127.0.0.1:${PORT}`));
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{server.close(()=>{db.close();process.exit(0);});});
