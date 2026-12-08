/* Offline data store: all records are kept on the device in localStorage. */
(function () {
  var KEY = 'sis_db_v1';
  function empty() {
    return { version: 1, seq: {}, admins: [], staff: [], students: [], academic: [], clinic: [], library: [], audit: [] };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { return Object.assign(empty(), JSON.parse(raw)); }
    } catch (e) { /* fall through to an empty database */ }
    return empty();
  }
  var data = load();
  function save() { localStorage.setItem(KEY, JSON.stringify(data)); }
  function nextId(table) {
    data.seq[table] = (data.seq[table] || 0) + 1;
    return data.seq[table];
  }
  window.DB = {
    get data() { return data; },
    save: save,
    insert: function (table, row) { row.id = nextId(table); data[table].push(row); save(); return row; },
    find: function (table, id) { return data[table].find(function (r) { return r.id === Number(id); }); },
    remove: function (table, id) {
      data[table] = data[table].filter(function (r) { return r.id !== Number(id); });
      save();
    },
    exportJSON: function () { return JSON.stringify(data, null, 2); },
    importJSON: function (text) {
      var obj = JSON.parse(text);
      if (!obj || !Array.isArray(obj.admins) || !Array.isArray(obj.students)) {
        throw new Error('This is not a valid SIS backup file.');
      }
      data = Object.assign(empty(), obj);
      save();
    }
  };
})();
