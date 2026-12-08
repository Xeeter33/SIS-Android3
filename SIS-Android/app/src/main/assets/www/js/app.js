/* Students Information Management System - offline application logic */
(function () {
  'use strict';

  var DEPARTMENTS = ['Computer Science', 'Statistics', 'Electrical/Electronic Engineering', 'Agricultural Technology',
    'Science Laboratory Technology', 'Business Administration', 'Accountancy', 'Mass Communication'];
  var LEVELS = ['Pre-ND', 'ND I', 'ND II', 'HND I', 'HND II'];
  var STATUSES = ['Active', 'Graduated', 'Withdrawn', 'Suspended'];
  var KEYS = ['reg_no', 'surname', 'firstname', 'middlename', 'gender', 'marital_status', 'nationality', 'state_of_origin',
    'lga', 'home_address', 'residential_address', 'phone', 'department', 'level', 'acad_session', 'clinic_no', 'library_no',
    'nok_name', 'nok_address', 'nok_phone'];

  var app = document.getElementById('app');
  var session = null;
  try { session = JSON.parse(sessionStorage.getItem('sis_session')); } catch (e) { session = null; }
  var flashMsg = null;
  var filters = { students: { q: '', department: '', level: '' }, reports: { department: '', level: '', acad_session: '', status: '' } };
  var views = {};

  /* ---------- helpers ---------- */
  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function stamp() { var d = new Date(); return today() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function go(hash) { if (location.hash === '#' + hash) { render(); } else { location.hash = hash; } }
  function flash(msg, type) { flashMsg = { m: msg, t: type || 'success' }; }
  function flashHtml() {
    if (!flashMsg) { return ''; }
    var h = '<div class="alert ' + esc(flashMsg.t) + '">' + esc(flashMsg.m) + '</div>';
    flashMsg = null;
    return h;
  }
  function setSession(s) {
    session = s;
    if (s) { sessionStorage.setItem('sis_session', JSON.stringify(s)); } else { sessionStorage.removeItem('sis_session'); }
  }
  function badge(status) {
    var map = { Active: 'green', Graduated: 'blue', Withdrawn: 'grey', Suspended: 'red', active: 'green', suspended: 'red', Borrowed: 'amber', Returned: 'green' };
    return '<span class="badge ' + (map[status] || 'grey') + '">' + esc(status) + '</span>';
  }
  function options(list, sel) {
    return '<option value="">-- Select --</option>' + list.map(function (o) {
      return '<option value="' + esc(o) + '"' + (o === sel ? ' selected' : '') + '>' + esc(o) + '</option>';
    }).join('');
  }
  function field(name, label, v, type, extra) {
    return '<div class="form-group"><label>' + label + '</label><input type="' + (type || 'text') + '" name="' + name +
      '" value="' + esc(v) + '" ' + (extra || '') + '></div>';
  }
  function selectField(name, label, list, v) {
    return '<div class="form-group"><label>' + label + '</label><select name="' + name + '">' + options(list, v) + '</select></div>';
  }
  function textArea(name, label, v) {
    return '<div class="form-group"><label>' + label + '</label><textarea name="' + name + '" rows="2">' + esc(v) + '</textarea></div>';
  }
  function bind(id, fn) {
    var f = document.getElementById(id);
    if (f) { f.addEventListener('submit', function (e) { e.preventDefault(); fn(new FormData(f), f); }); }
  }
  function val(fd, k) { return String(fd.get(k) || '').trim(); }
  function fullName(s) { return [s.surname, s.firstname, s.middlename].filter(Boolean).join(' '); }

  /* ---------- security ---------- */
  function b64e(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) { s += String.fromCharCode(bytes[i]); } return btoa(s); }
  function b64d(str) { var s = atob(str), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) { out[i] = s.charCodeAt(i); } return out; }
  function hashPassword(pw, saltB64) {
    var enc = new TextEncoder();
    var salt = saltB64 ? b64d(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (key) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
    }).then(function (bits) { return 'pbkdf2$' + b64e(salt) + '$' + b64e(new Uint8Array(bits)); });
  }
  function verifyPassword(pw, stored) {
    var parts = String(stored).split('$');
    return hashPassword(pw, parts[1]).then(function (h) { return h === stored; });
  }
  function audit(action, detail) {
    DB.insert('audit', { actor_role: session ? session.role : 'system', actor_id: session ? session.id : 0,
      actor_name: session ? session.name : 'System', action: action, detail: detail || '', logged_at: stamp() });
  }

  /* ---------- validation and calculations ---------- */
  function validRegNo(v) { return /^[A-Z]{2,8}\/\d{4}\/\d{1,5}$/.test(v); }
  function validSession(v) { var m = /^(\d{4})\/(\d{4})$/.exec(v); return !!m && Number(m[2]) === Number(m[1]) + 1; }
  function validPhone(v) { return /^[0-9+\s-]{7,20}$/.test(v); }
  function classify(c) {
    if (c === null) { return '-'; }
    if (c >= 3.5) { return 'Distinction'; }
    if (c >= 3.0) { return 'Upper Credit'; }
    if (c >= 2.5) { return 'Lower Credit'; }
    if (c >= 2.0) { return 'Pass'; }
    return 'Fail';
  }
  function cgpaOf(id) {
    var rows = DB.data.academic.filter(function (r) { return r.student_id === id; });
    if (!rows.length) { return null; }
    var num = 0, den = 0;
    rows.forEach(function (r) { num += r.gpa * r.credit_units; den += r.credit_units; });
    return Math.round(num / den * 100) / 100;
  }
  function printPage(title) {
    if (window.Android && window.Android.print) { window.Android.print(title); } else { window.print(); }
  }

  /* ---------- layout ---------- */
  function authPage(title, inner) {
    app.innerHTML = '<div class="auth-body"><div class="auth-card"><h2>' + esc(title) + '</h2>' + inner + '</div></div>';
  }
  function shell(title, active, body) {
    var menu = session.role === 'admin'
      ? [['dashboard', 'Dashboard'], ['students', 'Students'], ['register', 'Register Student'], ['staffmgmt', 'Staff'], ['reports', 'Reports'], ['audit', 'Audit Log'], ['backup', 'Backup &amp; Restore']]
      : [['dashboard', 'Dashboard'], ['students', 'Students'], ['register', 'Register Student'], ['reports', 'Reports']];
    var links = menu.map(function (m) {
      return '<a href="#/' + m[0] + '" class="' + (m[0] === active ? 'active' : '') + '">' + m[1] + '</a>';
    }).join('');
    app.innerHTML = '<div id="scrim" class="scrim hidden"></div>' +
      '<aside id="drawer" class="drawer"><div class="side-brand"><span class="logo">SI</span><div><strong>SIS</strong><small>' +
      (session.role === 'admin' ? 'ADMIN PANEL' : 'STAFF PORTAL') + '</small></div></div>' + links +
      '<a href="#" id="logoutLink">Logout</a></aside>' +
      '<div class="appbar"><button class="menu-btn" id="menuBtn" aria-label="Menu">&#9776;</button><div class="title">' + esc(title) +
      '</div><div class="acct">' + esc(session.name) + '</div></div>' +
      '<main class="content">' + flashHtml() + body + '</main>';
    var drawer = document.getElementById('drawer'), scrim = document.getElementById('scrim');
    function toggle(open) { drawer.classList.toggle('open', open); scrim.classList.toggle('hidden', !open); }
    document.getElementById('menuBtn').addEventListener('click', function () { toggle(!drawer.classList.contains('open')); });
    scrim.addEventListener('click', function () { toggle(false); });
    drawer.addEventListener('click', function (e) { if (e.target.tagName === 'A') { toggle(false); } });
    document.getElementById('logoutLink').addEventListener('click', function (e) {
      e.preventDefault();
      audit(session.role + '_logout', session.name);
      setSession(null);
      flash('You have been logged out.');
      go('/');
    });
  }

  /* ---------- public views ---------- */
  views.home = function () {
    var needSetup = DB.data.admins.length === 0;
    app.innerHTML = '<div class="landing"><header class="topbar"><div class="brand"><div class="logo">SI</div><div>' +
      '<div class="brand-title">Students Information Management System</div><div class="brand-sub">Binyaminu Usman Polytechnic, Hadejia</div></div></div></header>' +
      '<section class="hero"><div class="eyebrow">OFFLINE STUDENT RECORDS APP</div><h1>Register, Manage &amp; Report Student Records</h1>' +
      '<p>An offline app for registering students, keeping academic, clinic and library records, and printing student reports. No internet connection is needed.</p>' +
      '<div class="actions">' + (needSetup
        ? '<a class="btn btn-gold" href="#/setup">First-Time Setup</a>'
        : '<a class="btn btn-gold" href="#/login/staff">Staff Login</a><a class="btn btn-light" href="#/signup">Staff Sign Up</a><a class="btn btn-light" href="#/login/admin">Admin</a>') +
      '</div></section><section class="features">' +
      '<div class="feature"><h3>Student Registration</h3><p>Record personal, department and next-of-kin details.</p></div>' +
      '<div class="feature"><h3>Academic, Clinic &amp; Library</h3><p>Keep semester results, clinic visits and library loans per student.</p></div>' +
      '<div class="feature"><h3>Search &amp; Reports</h3><p>Search records and print reports by department, level, session and status.</p></div></section>' +
      (flashMsg ? '<div style="padding:0 16px">' + flashHtml() + '</div>' : '') + '</div>';
  };

  views.setup = function () {
    if (DB.data.admins.length) { go('/'); return; }
    drawSetup('');
  };
  function drawSetup(msg) {
    authPage('First-Time Setup', '<p class="muted">Create the first administrator account for this device.</p>' +
      (msg ? '<div class="alert error">' + esc(msg) + '</div>' : '') +
      '<form id="setupForm">' + field('full_name', 'Full Name', '', 'text', 'required') + field('username', 'Username', '', 'text', 'required autocapitalize="none"') +
      field('password', 'Password (minimum 8 characters)', '', 'password', 'required') + field('confirm', 'Confirm Password', '', 'password', 'required') +
      '<button class="btn btn-primary" type="submit">Create Administrator</button></form><div class="links"><a href="#/">&larr; Back to home</a></div>');
    bind('setupForm', function (fd) {
      var pw = String(fd.get('password') || '');
      if (!val(fd, 'full_name') || !val(fd, 'username')) { drawSetup('Enter a full name and a username.'); return; }
      if (pw.length < 8) { drawSetup('Password must be at least 8 characters.'); return; }
      if (pw !== String(fd.get('confirm') || '')) { drawSetup('Passwords do not match.'); return; }
      hashPassword(pw).then(function (h) {
        DB.insert('admins', { username: val(fd, 'username'), password: h, full_name: val(fd, 'full_name'), created_at: stamp() });
        flash('Setup complete. You can now log in as administrator.');
        go('/login/admin');
      }, function () { drawSetup('Secure storage is not available on this device.'); });
    });
  }

  views.login = function (r) {
    var role = r.arg === 'admin' ? 'admin' : 'staff';
    drawLogin(role, '');
  };
  function drawLogin(role, msg) {
    var f = flashHtml();
    authPage(role === 'admin' ? 'Administrator Login' : 'Staff Login',
      '<p class="muted">Students Information Management System</p>' + f +
      (msg ? '<div class="alert error">' + esc(msg) + '</div>' : '') +
      '<form id="loginForm">' + field('login', role === 'admin' ? 'Username' : 'Staff No. or Email', '', 'text', 'required autocapitalize="none"') +
      field('password', 'Password', '', 'password', 'required') + '<button class="btn btn-primary" type="submit">Login</button></form>' +
      '<div class="links">' + (role === 'staff' ? '<a href="#/signup">Create a staff account</a> &middot; ' : '') + '<a href="#/">Home</a></div>');
    bind('loginForm', function (fd) {
      var login = val(fd, 'login').toLowerCase();
      var list = role === 'admin' ? DB.data.admins : DB.data.staff;
      var u = list.find(function (x) {
        return role === 'admin' ? x.username.toLowerCase() === login : (x.staff_no.toLowerCase() === login || x.email.toLowerCase() === login);
      });
      if (!u) { drawLogin(role, 'Invalid login details.'); return; }
      verifyPassword(String(fd.get('password') || ''), u.password).then(function (ok) {
        if (!ok) { drawLogin(role, 'Invalid login details.'); return; }
        if (role === 'staff' && u.status !== 'active') { drawLogin(role, 'This account has been suspended. Contact the administrator.'); return; }
        setSession({ role: role, id: u.id, name: u.full_name });
        audit(role + '_login', role === 'admin' ? u.username : u.staff_no);
        go('/dashboard');
      }, function () { drawLogin(role, 'Secure storage is not available on this device.'); });
    });
  }

  views.signup = function () { drawSignup({ staff_no: '', full_name: '', email: '', phone: '', department: '' }, []); };
  function drawSignup(d, errors) {
    authPage('Staff Sign Up', errors.map(function (e) { return '<div class="alert error">' + esc(e) + '</div>'; }).join('') +
      '<form id="signupForm">' + field('staff_no', 'Staff No.', d.staff_no, 'text', 'required') + field('full_name', 'Full Name', d.full_name, 'text', 'required') +
      field('email', 'Email', d.email, 'email', 'required autocapitalize="none"') + field('phone', 'Phone', d.phone) +
      selectField('department', 'Department / Unit', DEPARTMENTS, d.department) +
      field('password', 'Password (minimum 8 characters)', '', 'password', 'required') + field('confirm', 'Confirm Password', '', 'password', 'required') +
      '<button class="btn btn-primary" type="submit">Create Account</button></form><div class="links"><a href="#/login/staff">Already registered? Log in</a></div>');
    bind('signupForm', function (fd) {
      var v = { staff_no: val(fd, 'staff_no'), full_name: val(fd, 'full_name'), email: val(fd, 'email'), phone: val(fd, 'phone'), department: val(fd, 'department') };
      var pw = String(fd.get('password') || ''), errs = [];
      if (!v.staff_no || !v.full_name) { errs.push('Staff number and full name are required.'); }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { errs.push('Enter a valid email address.'); }
      if (v.phone && !validPhone(v.phone)) { errs.push('Phone number is not valid.'); }
      if (pw.length < 8) { errs.push('Password must be at least 8 characters.'); }
      if (pw !== String(fd.get('confirm') || '')) { errs.push('Passwords do not match.'); }
      var dup = DB.data.staff.some(function (s) { return s.staff_no.toLowerCase() === v.staff_no.toLowerCase() || s.email.toLowerCase() === v.email.toLowerCase(); });
      if (dup) { errs.push('That staff number or email is already registered.'); }
      if (errs.length) { drawSignup(v, errs); return; }
      hashPassword(pw).then(function (h) {
        DB.insert('staff', { staff_no: v.staff_no, email: v.email, password: h, full_name: v.full_name, phone: v.phone, department: v.department, status: 'active', created_at: stamp() });
        flash('Account created. You can now log in.');
        go('/login/staff');
      }, function () { drawSignup(v, ['Secure storage is not available on this device.']); });
    });
  }

  /* ---------- dashboard ---------- */
  views.dashboard = function () {
    var S = DB.data.students;
    var active = S.filter(function (s) { return s.status === 'Active'; }).length;
    var grad = S.filter(function (s) { return s.status === 'Graduated'; }).length;
    var fourthLabel, fourth;
    if (session.role === 'admin') { fourthLabel = 'Staff Accounts'; fourth = DB.data.staff.length; }
    else { fourthLabel = 'Registered By Me'; fourth = S.filter(function (s) { return s.registered_by_role === 'staff' && s.registered_by_id === session.id; }).length; }
    var counts = {};
    S.forEach(function (s) { counts[s.department] = (counts[s.department] || 0) + 1; });
    var byDept = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
    var recent = S.slice().sort(function (a, b) { return b.id - a.id; }).slice(0, 6);
    var body = '<div class="flex-between"><h2>Welcome back, ' + esc(session.name) + '</h2><a class="btn btn-primary" href="#/register">+ Register Student</a></div>' +
      '<div class="grid cols-4" style="margin-bottom:16px">' +
      '<div class="stat-card"><div class="label">Total Students</div><div class="num">' + S.length + '</div></div>' +
      '<div class="stat-card"><div class="label">Active Students</div><div class="num">' + active + '</div></div>' +
      '<div class="stat-card"><div class="label">Graduated</div><div class="num">' + grad + '</div></div>' +
      '<div class="stat-card"><div class="label">' + fourthLabel + '</div><div class="num">' + fourth + '</div></div></div>' +
      '<div class="grid cols-2"><div class="card"><div class="flex-between"><h3>Recently Registered</h3><a href="#/students">View all &rarr;</a></div><div class="table-wrap"><table><thead><tr><th>Reg. No.</th><th>Name</th><th>Level</th><th>Status</th></tr></thead><tbody>' +
      (recent.map(function (s) { return '<tr><td><a href="#/student/' + s.id + '">' + esc(s.reg_no) + '</a></td><td>' + esc(s.surname + ' ' + s.firstname) + '</td><td>' + esc(s.level) + '</td><td>' + badge(s.status) + '</td></tr>'; }).join('') ||
        '<tr><td colspan="4" class="muted">No students registered yet.</td></tr>') +
      '</tbody></table></div></div><div class="card"><h3>Students by Department</h3><div class="table-wrap"><table><thead><tr><th>Department</th><th>Students</th></tr></thead><tbody>' +
      (byDept.map(function (d) { return '<tr><td>' + esc(d) + '</td><td>' + counts[d] + '</td></tr>'; }).join('') || '<tr><td colspan="2" class="muted">No data yet.</td></tr>') +
      '</tbody></table></div></div></div>';
    shell('Dashboard', 'dashboard', body);
  };

  /* ---------- students list ---------- */
  views.students = function () {
    var f = filters.students, q = f.q.toLowerCase();
    var list = DB.data.students.filter(function (s) {
      if (q && [s.reg_no, s.surname, s.firstname, s.phone].join(' ').toLowerCase().indexOf(q) < 0) { return false; }
      if (f.department && s.department !== f.department) { return false; }
      if (f.level && s.level !== f.level) { return false; }
      return true;
    }).sort(function (a, b) { return (a.surname + a.firstname).localeCompare(b.surname + b.firstname); });
    var body = '<div class="card"><form id="filterForm" class="filters">' +
      '<div class="form-group"><label>Search</label><input type="search" name="q" value="' + esc(f.q) + '" placeholder="Reg. no., name or phone"></div>' +
      selectField('department', 'Department', DEPARTMENTS, f.department) + selectField('level', 'Level', LEVELS, f.level) +
      '<div class="form-group"><label>&nbsp;</label><button class="btn btn-primary" type="submit">Search</button></div></form>' +
      '<h3>Student Records (' + list.length + ')</h3><div class="table-wrap"><table><thead><tr><th>Reg. No.</th><th>Name</th><th>Department</th><th>Level</th><th>Session</th><th>Status</th></tr></thead><tbody>' +
      (list.map(function (s) {
        return '<tr><td><a href="#/student/' + s.id + '">' + esc(s.reg_no) + '</a></td><td>' + esc(s.surname + ' ' + s.firstname) + '</td><td>' + esc(s.department) +
          '</td><td>' + esc(s.level) + '</td><td>' + esc(s.acad_session) + '</td><td>' + badge(s.status) + '</td></tr>';
      }).join('') || '<tr><td colspan="6" class="muted">No matching student records.</td></tr>') + '</tbody></table></div></div>';
    shell('Students', 'students', body);
    bind('filterForm', function (fd) { filters.students = { q: val(fd, 'q'), department: val(fd, 'department'), level: val(fd, 'level') }; render(); });
  };

  /* ---------- register / edit student ---------- */
  views.register = function (r) {
    var id = r.arg ? Number(r.arg) : 0;
    var ex = id ? DB.find('students', id) : null;
    if (id && !ex) { flash('Student not found.', 'error'); go('/students'); return; }
    var d = {};
    KEYS.forEach(function (k) { d[k] = ex ? (ex[k] || '') : ''; });
    if (!ex) { d.nationality = 'Nigerian'; d.state_of_origin = 'Jigawa'; }
    drawStudentForm(id, d, []);
  };
  function drawStudentForm(id, d, errors) {
    var body = '<div class="card"><h2>' + (id ? 'Edit Student Record' : 'Student Registration Form') + '</h2><p class="muted">Fields marked * are required.</p>' +
      errors.map(function (e) { return '<div class="alert error">' + esc(e) + '</div>'; }).join('') +
      '<form id="studentForm" autocomplete="off"><div class="grid cols-2">' +
      field('reg_no', 'Registration No. *', d.reg_no, 'text', 'autocapitalize="characters"') + field('surname', 'Surname *', d.surname) +
      field('firstname', 'First Name *', d.firstname) + field('middlename', 'Middle Name', d.middlename) +
      selectField('gender', 'Gender *', ['Male', 'Female'], d.gender) + selectField('marital_status', 'Marital Status', ['Single', 'Married', 'Divorced', 'Widowed'], d.marital_status) +
      field('nationality', 'Nationality', d.nationality) + field('state_of_origin', 'State of Origin', d.state_of_origin) +
      field('lga', 'Local Government Area', d.lga) + field('phone', 'Phone No. *', d.phone, 'text', 'inputmode="tel"') +
      selectField('department', 'Department *', DEPARTMENTS, d.department) + selectField('level', 'Level *', LEVELS, d.level) +
      field('acad_session', 'Session * (e.g. 2025/2026)', d.acad_session) + field('clinic_no', 'Clinic No.', d.clinic_no) +
      field('library_no', 'Library No.', d.library_no) + '<div></div>' +
      textArea('home_address', 'Home Address', d.home_address) + textArea('residential_address', 'Residential Address', d.residential_address) +
      field('nok_name', 'Next of Kin', d.nok_name) + field('nok_phone', 'Next of Kin Phone', d.nok_phone, 'text', 'inputmode="tel"') +
      textArea('nok_address', 'Next of Kin Address', d.nok_address) + '</div>' +
      '<div class="row-btns"><button class="btn btn-primary" type="submit">' + (id ? 'Update Record' : 'Save Student') + '</button>' +
      '<a class="btn btn-light" href="#/students">Close</a></div></form></div>';
    shell('Student Registration', 'register', body);
    bind('studentForm', function (fd) {
      var v = {};
      KEYS.forEach(function (k) { v[k] = val(fd, k); });
      v.reg_no = v.reg_no.toUpperCase();
      var errs = [];
      [['reg_no', 'Registration number'], ['surname', 'Surname'], ['firstname', 'First name'], ['gender', 'Gender'], ['phone', 'Phone number'],
        ['department', 'Department'], ['level', 'Level'], ['acad_session', 'Session']].forEach(function (p) { if (!v[p[0]]) { errs.push(p[1] + ' is required.'); } });
      if (v.reg_no && !validRegNo(v.reg_no)) { errs.push('Registration number must look like NDCSC/2016/238.'); }
      if (v.department && DEPARTMENTS.indexOf(v.department) < 0) { errs.push('Select a valid department.'); }
      if (v.level && LEVELS.indexOf(v.level) < 0) { errs.push('Select a valid level.'); }
      if (v.acad_session && !validSession(v.acad_session)) { errs.push('Session must look like 2025/2026.'); }
      if (v.phone && !validPhone(v.phone)) { errs.push('Phone number is not valid.'); }
      if (v.nok_phone && !validPhone(v.nok_phone)) { errs.push('Next-of-kin phone is not valid.'); }
      if (v.reg_no && DB.data.students.some(function (s) { return s.reg_no === v.reg_no && s.id !== id; })) { errs.push('A student with this registration number already exists.'); }
      if (errs.length) { drawStudentForm(id, v, errs); window.scrollTo(0, 0); return; }
      if (id) {
        var row = DB.find('students', id);
        KEYS.forEach(function (k) { row[k] = v[k]; });
        DB.save();
        audit('student_updated', v.reg_no);
        flash('Student record updated.');
        go('/student/' + id);
      } else {
        var rec = {}; KEYS.forEach(function (k) { rec[k] = v[k]; });
        rec.status = 'Active'; rec.registered_by_role = session.role; rec.registered_by_id = session.id; rec.created_at = stamp();
        var saved = DB.insert('students', rec);
        audit('student_registered', v.reg_no);
        flash('Student registered successfully.');
        go('/student/' + saved.id);
      }
    });
  }

  /* ---------- student profile ---------- */
  function kv(k, v) { return '<div><div class="k">' + esc(k) + '</div><div class="v">' + (v ? esc(v) : '-') + '</div></div>'; }
  views.student = function (r) {
    var id = Number(r.arg), s = DB.find('students', id);
    if (!s) { flash('Student not found.', 'error'); go('/students'); return; }
    var academic = DB.data.academic.filter(function (x) { return x.student_id === id; }).sort(function (a, b) { return (a.acad_session + a.semester).localeCompare(b.acad_session + b.semester); });
    var clinic = DB.data.clinic.filter(function (x) { return x.student_id === id; }).sort(function (a, b) { return b.id - a.id; });
    var library = DB.data.library.filter(function (x) { return x.student_id === id; }).sort(function (a, b) { return b.id - a.id; });
    var cg = cgpaOf(id), admin = session.role === 'admin';
    var body = '<div class="flex-between"><h2>' + esc(fullName(s)) + ' ' + badge(s.status) + '</h2><div class="row-btns no-print">' +
      '<a class="btn btn-light btn-sm" href="#/register/' + id + '">Edit</a><button class="btn btn-light btn-sm" id="printBtn">Print</button></div></div>' +
      '<div class="card"><h3>Personal and Academic Details</h3><div class="profile">' +
      kv('Registration No.', s.reg_no) + kv('Department', s.department) + kv('Level / Session', s.level + ' / ' + s.acad_session) + kv('Gender', s.gender) +
      kv('Marital Status', s.marital_status) + kv('Nationality', s.nationality) + kv('State / LGA', [s.state_of_origin, s.lga].filter(Boolean).join(' / ')) +
      kv('Phone', s.phone) + kv('Clinic No. / Library No.', [s.clinic_no, s.library_no].filter(Boolean).join(' / ')) + kv('Home Address', s.home_address) +
      kv('Residential Address', s.residential_address) + kv('Next of Kin', [s.nok_name, s.nok_phone].filter(Boolean).join(' ')) + '</div>' +
      (admin ? '<form id="statusForm" class="no-print" style="margin-top:14px">' + selectField('status', 'Change Status', STATUSES, s.status) +
        '<div class="row-btns"><button class="btn btn-primary btn-sm" type="submit">Update Status</button><button class="btn btn-danger btn-sm" type="button" id="deleteBtn">Delete Student</button></div></form>' : '') +
      '</div>' +
      '<div class="card"><h3>Academic Records' + (cg !== null ? ' <span class="muted">&mdash; CGPA ' + cg.toFixed(2) + ' (' + classify(cg) + ')</span>' : '') + '</h3>' +
      '<div class="table-wrap"><table><thead><tr><th>Session</th><th>Semester</th><th>GPA</th><th>Credit Units</th><th>Recorded By</th></tr></thead><tbody>' +
      (academic.map(function (a) { return '<tr><td>' + esc(a.acad_session) + '</td><td>' + esc(a.semester) + '</td><td>' + a.gpa.toFixed(2) + '</td><td>' + a.credit_units + '</td><td>' + esc(a.recorded_by) + '</td></tr>'; }).join('') ||
        '<tr><td colspan="5" class="muted">No academic records yet.</td></tr>') + '</tbody></table></div>' +
      '<form id="academicForm" class="no-print" style="margin-top:14px"><div class="grid cols-4">' + field('acad_session', 'Session', '', 'text', 'placeholder="2025/2026" required') +
      selectField('semester', 'Semester', ['First', 'Second'], '') + field('gpa', 'GPA', '', 'number', 'step="0.01" min="0" max="4" required inputmode="decimal"') +
      field('credit_units', 'Credit Units', '', 'number', 'min="1" max="40" required inputmode="numeric"') + '</div><button class="btn btn-primary btn-sm" type="submit">Add Academic Record</button></form></div>' +
      '<div class="grid cols-2"><div class="card"><h3>Clinic Records</h3><div class="table-wrap"><table><thead><tr><th>Date</th><th>Ailment</th><th>Treatment</th></tr></thead><tbody>' +
      (clinic.map(function (c) { return '<tr><td>' + esc(c.visit_date) + '</td><td>' + esc(c.ailment) + '</td><td>' + esc(c.treatment) + '</td></tr>'; }).join('') || '<tr><td colspan="3" class="muted">No clinic records.</td></tr>') +
      '</tbody></table></div><form id="clinicForm" class="no-print" style="margin-top:14px">' + field('visit_date', 'Visit Date', today(), 'date', 'required') +
      field('ailment', 'Ailment', '', 'text', 'required') + field('treatment', 'Treatment', '') + '<button class="btn btn-primary btn-sm" type="submit">Add Clinic Record</button></form></div>' +
      '<div class="card"><h3>Library Records</h3><div class="table-wrap"><table><thead><tr><th>Book</th><th>Borrowed</th><th>Status</th><th class="no-print"></th></tr></thead><tbody>' +
      (library.map(function (l) {
        return '<tr><td>' + esc(l.book_title) + '</td><td>' + esc(l.borrow_date) + '</td><td>' + badge(l.status) + '</td><td class="no-print">' +
          (l.status === 'Borrowed' ? '<button class="btn btn-light btn-sm ret" data-id="' + l.id + '">Mark Returned</button>' : '') + '</td></tr>';
      }).join('') || '<tr><td colspan="4" class="muted">No library records.</td></tr>') +
      '</tbody></table></div><form id="libraryForm" class="no-print" style="margin-top:14px">' + field('book_title', 'Book Title', '', 'text', 'required') +
      field('borrow_date', 'Borrow Date', today(), 'date', 'required') + '<button class="btn btn-primary btn-sm" type="submit">Add Library Record</button></form></div></div>';
    shell('Student Profile', 'students', body);

    document.getElementById('printBtn').addEventListener('click', function () { printPage(s.reg_no); });
    bind('statusForm', function (fd) {
      var st = val(fd, 'status');
      if (STATUSES.indexOf(st) < 0) { return; }
      s.status = st; DB.save(); audit('student_status', s.reg_no + ' -> ' + st); flash('Status updated.'); render();
    });
    var del = document.getElementById('deleteBtn');
    if (del) {
      del.addEventListener('click', function () {
        if (!confirm('Delete this student and all related records?')) { return; }
        DB.remove('students', id);
        ['academic', 'clinic', 'library'].forEach(function (t) { DB.data[t] = DB.data[t].filter(function (x) { return x.student_id !== id; }); });
        DB.save(); audit('student_deleted', s.reg_no); flash('Student record deleted.'); go('/students');
      });
    }
    bind('academicForm', function (fd) {
      var sess = val(fd, 'acad_session'), sem = val(fd, 'semester'), gpa = parseFloat(fd.get('gpa')), units = parseInt(fd.get('credit_units'), 10);
      if (validSession(sess) && (sem === 'First' || sem === 'Second') && gpa >= 0 && gpa <= 4 && units >= 1 && units <= 40) {
        DB.insert('academic', { student_id: id, acad_session: sess, semester: sem, gpa: Math.round(gpa * 100) / 100, credit_units: units, recorded_by: session.name, created_at: stamp() });
        audit('academic_added', s.reg_no + ' ' + sess + ' ' + sem); flash('Academic record added.');
      } else { flash('Enter a valid session, semester, GPA (0.00 to 4.00) and credit units (1 to 40).', 'error'); }
      render();
    });
    bind('clinicForm', function (fd) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(val(fd, 'visit_date')) && val(fd, 'ailment')) {
        DB.insert('clinic', { student_id: id, visit_date: val(fd, 'visit_date'), ailment: val(fd, 'ailment'), treatment: val(fd, 'treatment'), recorded_by: session.name, created_at: stamp() });
        audit('clinic_added', s.reg_no); flash('Clinic record added.');
      } else { flash('Enter the visit date and the ailment.', 'error'); }
      render();
    });
    bind('libraryForm', function (fd) {
      if (val(fd, 'book_title') && /^\d{4}-\d{2}-\d{2}$/.test(val(fd, 'borrow_date'))) {
        DB.insert('library', { student_id: id, book_title: val(fd, 'book_title'), borrow_date: val(fd, 'borrow_date'), return_date: '', status: 'Borrowed', recorded_by: session.name, created_at: stamp() });
        audit('library_added', s.reg_no); flash('Library record added.');
      } else { flash('Enter the book title and the borrow date.', 'error'); }
      render();
    });
    Array.prototype.forEach.call(document.querySelectorAll('.ret'), function (b) {
      b.addEventListener('click', function () {
        var rec = DB.find('library', b.getAttribute('data-id'));
        if (rec) { rec.status = 'Returned'; rec.return_date = today(); DB.save(); audit('library_returned', s.reg_no); flash('Book marked as returned.'); }
        render();
      });
    });
  };

  /* ---------- staff management (admin) ---------- */
  views.staffmgmt = function () {
    var list = DB.data.staff.slice().sort(function (a, b) { return b.id - a.id; });
    var body = '<div class="card"><h3>Staff Accounts (' + list.length + ')</h3><div class="table-wrap"><table><thead><tr><th>Staff No.</th><th>Name</th><th>Email</th><th>Department</th><th>Status</th><th></th></tr></thead><tbody>' +
      (list.map(function (u) {
        return '<tr><td>' + esc(u.staff_no) + '</td><td>' + esc(u.full_name) + '</td><td>' + esc(u.email) + '</td><td>' + esc(u.department) + '</td><td>' + badge(u.status) +
          '</td><td><button class="btn btn-light btn-sm tog" data-id="' + u.id + '">' + (u.status === 'active' ? 'Suspend' : 'Activate') + '</button></td></tr>';
      }).join('') || '<tr><td colspan="6" class="muted">No staff accounts yet.</td></tr>') + '</tbody></table></div></div>';
    shell('Staff', 'staffmgmt', body);
    Array.prototype.forEach.call(document.querySelectorAll('.tog'), function (b) {
      b.addEventListener('click', function () {
        var u = DB.find('staff', b.getAttribute('data-id'));
        if (u) { u.status = u.status === 'active' ? 'suspended' : 'active'; DB.save(); audit('staff_status', u.staff_no + ' -> ' + u.status); flash('Staff account updated.'); }
        render();
      });
    });
  };

  /* ---------- reports ---------- */
  views.reports = function () {
    var f = filters.reports;
    var rows = DB.data.students.filter(function (s) {
      return (!f.department || s.department === f.department) && (!f.level || s.level === f.level) &&
        (!f.acad_session || s.acad_session === f.acad_session) && (!f.status || s.status === f.status);
    }).sort(function (a, b) { return (a.department + a.level + a.surname + a.firstname).localeCompare(b.department + b.level + b.surname + b.firstname); });
    var sum = {};
    rows.forEach(function (s) { sum[s.status] = (sum[s.status] || 0) + 1; });
    var body = '<div class="card"><form id="reportForm" class="filters">' + selectField('department', 'Department', DEPARTMENTS, f.department) + selectField('level', 'Level', LEVELS, f.level) +
      field('acad_session', 'Session', f.acad_session, 'text', 'placeholder="2025/2026"') + selectField('status', 'Status', STATUSES, f.status) +
      '<div class="row-btns"><button class="btn btn-primary" type="submit">Generate</button><button class="btn btn-light" type="button" id="printBtn">Print</button></div></form>' +
      '<h3>Student Report &mdash; ' + rows.length + ' record(s)</h3><p class="muted">Binyaminu Usman Polytechnic, Hadejia &middot; Generated ' + esc(stamp()) +
      Object.keys(sum).map(function (k) { return ' &middot; ' + esc(k) + ': ' + sum[k]; }).join('') + '</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Reg. No.</th><th>Name</th><th>Gender</th><th>Department</th><th>Level</th><th>Session</th><th>Phone</th><th>Status</th></tr></thead><tbody>' +
      (rows.map(function (s) {
        return '<tr><td>' + esc(s.reg_no) + '</td><td>' + esc(fullName(s)) + '</td><td>' + esc(s.gender) + '</td><td>' + esc(s.department) + '</td><td>' + esc(s.level) +
          '</td><td>' + esc(s.acad_session) + '</td><td>' + esc(s.phone) + '</td><td>' + esc(s.status) + '</td></tr>';
      }).join('') || '<tr><td colspan="8" class="muted">No records match the selected filters.</td></tr>') + '</tbody></table></div></div>';
    shell('Reports', 'reports', body);
    bind('reportForm', function (fd) { filters.reports = { department: val(fd, 'department'), level: val(fd, 'level'), acad_session: val(fd, 'acad_session'), status: val(fd, 'status') }; render(); });
    document.getElementById('printBtn').addEventListener('click', function () { printPage('Student Report'); });
  };

  /* ---------- audit log (admin) ---------- */
  views.audit = function () {
    var rows = DB.data.audit.slice().reverse().slice(0, 200);
    var body = '<div class="card"><h3>Recent Activity (last 200 entries)</h3><div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Role</th><th>Action</th><th>Detail</th></tr></thead><tbody>' +
      (rows.map(function (r) { return '<tr><td>' + esc(r.logged_at) + '</td><td>' + esc(r.actor_name) + '</td><td>' + esc(r.actor_role) + '</td><td>' + esc(r.action) + '</td><td>' + esc(r.detail) + '</td></tr>'; }).join('') ||
        '<tr><td colspan="5" class="muted">No activity recorded yet.</td></tr>') + '</tbody></table></div></div>';
    shell('Audit Log', 'audit', body);
  };

  /* ---------- backup and restore (admin) ---------- */
  views.backup = function () {
    var body = '<div class="card"><h3>Backup</h3><p class="muted">Save a copy of all records. Keep the backup file in a safe place, for example on a memory card or another device.</p>' +
      '<button class="btn btn-primary" id="exportBtn">Create Backup File</button><p id="exportMsg" class="muted"></p></div>' +
      '<div class="card"><h3>Restore</h3><p class="muted">Restoring replaces all records on this device with the records in the backup file.</p>' +
      '<div class="form-group"><input type="file" id="restoreFile" accept=".json,application/json"></div></div>';
    shell('Backup & Restore', 'backup', body);
    document.getElementById('exportBtn').addEventListener('click', function () {
      var name = 'SIS-backup-' + today() + '.json', json = DB.exportJSON(), msg = document.getElementById('exportMsg');
      audit('backup_created', name);
      if (window.Android && window.Android.saveFile) {
        var path = window.Android.saveFile(name, DB.exportJSON());
        msg.textContent = path ? 'Backup saved to: ' + path : 'The backup could not be saved.';
      } else {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        a.download = name; document.body.appendChild(a); a.click(); a.remove();
        msg.textContent = 'Backup file created: ' + name;
      }
    });
    document.getElementById('restoreFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) { return; }
      var reader = new FileReader();
      reader.onload = function () {
        if (!confirm('Replace all records on this device with this backup?')) { return; }
        try {
          DB.importJSON(String(reader.result));
          setSession(null);
          flash('Backup restored. Please log in again.');
          go('/');
        } catch (err) { flash(err.message || 'The backup file could not be read.', 'error'); render(); }
      };
      reader.readAsText(file);
    });
  };

  /* ---------- router ---------- */
  function parseRoute() {
    var parts = (location.hash || '#/').slice(1).split('/').filter(Boolean);
    return { name: parts[0] || 'home', arg: parts[1] };
  }
  function render() {
    var r = parseRoute();
    window.scrollTo(0, 0);
    if (['home', 'setup', 'login', 'signup'].indexOf(r.name) >= 0) { views[r.name](r); return; }
    if (!session) { go('/login/staff'); return; }
    if (session.role === 'staff') {
      var u = DB.find('staff', session.id);
      if (!u || u.status !== 'active') { setSession(null); flash('This account is not active. Contact the administrator.', 'error'); go('/login/staff'); return; }
    } else if (!DB.find('admins', session.id)) { setSession(null); go('/'); return; }
    if (['staffmgmt', 'audit', 'backup'].indexOf(r.name) >= 0 && session.role !== 'admin') { go('/dashboard'); return; }
    if (!views[r.name]) { go('/dashboard'); return; }
    views[r.name](r);
  }
  window.addEventListener('hashchange', render);
  render();
})();
