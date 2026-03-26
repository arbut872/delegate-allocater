// App state
let state = {
  connected: false,
  sheetId: null,
  committees: [],
  delegates: [],
  activeTab: 'All',
};

// Global DOM Elements
const els = {
  statusDot: document.getElementById('status-dot'),
  statusText: document.getElementById('status-text'),
  connectionSection: document.getElementById('connection-section'),
  allocationSection: document.getElementById('allocation-section'),
  allocationsSection: document.getElementById('allocations-section'),
  connectBtn: document.getElementById('connect-btn'),
  sheetIdInput: document.getElementById('sheet-id-input'),
  committeeSelect: document.getElementById('delegate-committee'),
  countryInput: document.getElementById('delegate-country'),
  countryList: document.getElementById('country-list'),
  allocateBtn: document.getElementById('allocate-btn'),
  delegateName: document.getElementById('delegate-name'),
  delegateInstitution: document.getElementById('delegate-institution'),
  committeeTabs: document.getElementById('committee-tabs'),
  statsBar: document.getElementById('stats-bar'),
  delegatesTbody: document.getElementById('delegates-tbody'),
  emptyState: document.getElementById('empty-state'),
  toastContainer: document.getElementById('toast-container'),
};

// UN Member States list for autocomplete
const UN_COUNTRIES = [
  "Afghanistan","Albania","Algeria","Andorra","Angola","Antigua and Barbuda","Argentina","Armenia",
  "Australia","Austria","Azerbaijan","Bahamas","Bahrain","Bangladesh","Barbados","Belarus","Belgium",
  "Belize","Benin","Bhutan","Bolivia","Bosnia and Herzegovina","Botswana","Brazil","Brunei","Bulgaria",
  "Burkina Faso","Burundi","Cabo Verde","Cambodia","Cameroon","Canada","Central African Republic",
  "Chad","Chile","China","Colombia","Comoros","Congo (Congo-Brazzaville)","Costa Rica","Croatia",
  "Cuba","Cyprus","Czechia","Democratic Republic of the Congo","Denmark","Djibouti","Dominica",
  "Dominican Republic","Ecuador","Egypt","El Salvador","Equatorial Guinea","Eritrea","Estonia",
  "Eswatini","Ethiopia","Fiji","Finland","France","Gabon","Gambia","Georgia","Germany","Ghana",
  "Greece","Grenada","Guatemala","Guinea","Guinea-Bissau","Guyana","Haiti","Honduras","Hungary",
  "Iceland","India","Indonesia","Iran","Iraq","Ireland","Israel","Italy","Jamaica","Japan","Jordan",
  "Kazakhstan","Kenya","Kiribati","Kuwait","Kyrgyzstan","Laos","Latvia","Lebanon","Lesotho","Liberia",
  "Libya","Liechtenstein","Lithuania","Luxembourg","Madagascar","Malawi","Malaysia","Maldives","Mali",
  "Malta","Marshall Islands","Mauritania","Mauritius","Mexico","Micronesia","Moldova","Monaco",
  "Mongolia","Montenegro","Morocco","Mozambique","Myanmar","Namibia","Nauru","Nepal","Netherlands",
  "New Zealand","Nicaragua","Niger","Nigeria","North Korea","North Macedonia","Norway","Oman",
  "Pakistan","Palau","Palestine","Panama","Papua New Guinea","Paraguay","Peru","Philippines","Poland",
  "Portugal","Qatar","Romania","Russia","Rwanda","Saint Kitts and Nevis","Saint Lucia",
  "Saint Vincent and the Grenadines","Samoa","San Marino","Sao Tome and Principe","Saudi Arabia",
  "Senegal","Serbia","Seychelles","Sierra Leone","Singapore","Slovakia","Slovenia","Solomon Islands",
  "Somalia","South Africa","South Korea","South Sudan","Spain","Sri Lanka","Sudan","Suriname",
  "Sweden","Switzerland","Syria","Tajikistan","Tanzania","Thailand","Timor-Leste","Togo","Tonga",
  "Trinidad and Tobago","Tunisia","Turkey","Turkmenistan","Tuvalu","Uganda","Ukraine",
  "United Arab Emirates","United Kingdom","United States of America","Uruguay","Uzbekistan",
  "Vanuatu","Vatican City","Venezuela","Vietnam","Yemen","Zambia","Zimbabwe"
];

// ────────────────────────────────────────────
// INIT
// ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  checkStatus();
  setupParticles();
  setupAutocomplete();
});

// ────────────────────────────────────────────
// Background particles
// ────────────────────────────────────────────
function setupParticles() {
  const container = document.getElementById('particles');
  if (!container) return;
  const colours = ['#6366f1','#8b5cf6','#06b6d4','#10b981'];
  for (let i = 0; i < 25; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 4 + 2;
    p.style.cssText = [
      'width:' + size + 'px',
      'height:' + size + 'px',
      'left:' + Math.random() * 100 + '%',
      'background:' + colours[Math.floor(Math.random() * colours.length)],
      'animation-duration:' + (Math.random() * 20 + 15) + 's',
      'animation-delay:' + Math.random() * 20 + 's',
    ].join(';');
    container.appendChild(p);
  }
}

// ────────────────────────────────────────────
// Generic API helper
// ────────────────────────────────────────────
async function api(endpoint, options) {
  options = options || {};
  const res = await fetch('/api' + endpoint, Object.assign({}, options, {
    headers: Object.assign({ 'Content-Type': 'application/json' }, options.headers || {})
  }));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'API request failed');
  return data;
}

// ────────────────────────────────────────────
// Flow handlers
// ────────────────────────────────────────────
async function checkStatus() {
  try {
    const data = await api('/status');
    if (data.connected) {
      updateConnectionState(true, data.sheetId);
      loadCommittees();
      loadDelegates();
    } else {
      updateConnectionState(false);
    }
  } catch (err) {
    console.warn('Status check failed', err);
    updateConnectionState(false);
  }
}

async function connectSheet() {
  const id = els.sheetIdInput.value.trim();
  if (!id) { showToast('Error', 'Please enter a valid Google Sheet ID', 'error'); return; }

  setLoading(els.connectBtn, true);
  try {
    await api('/connect', { method: 'POST', body: JSON.stringify({ sheetId: id }) });
    updateConnectionState(true, id);
    await loadCommittees();
    await loadDelegates();
    showToast('Connected!', 'Successfully connected to Google Sheet', 'success');
  } catch (err) {
    showToast('Connection Failed', err.message, 'error');
  } finally {
    setLoading(els.connectBtn, false);
  }
}

async function loadCommittees() {
  try {
    const data = await api('/committees');
    state.committees = data.committees || [];
    els.committeeSelect.innerHTML = '<option value="" disabled selected>Select a committee...</option>';
    state.committees.forEach(function(c) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      els.committeeSelect.appendChild(opt);
    });
  } catch (err) {
    showToast('Error', 'Could not load committees: ' + err.message, 'error');
  }
}

async function loadDelegates() {
  try {
    const data = await api('/delegates');
    state.delegates = data.delegates || [];
    if (data.committees && data.committees.length) {
      state.committees = data.committees;
    }
    renderTabs();
    renderDelegates();
  } catch (err) {
    showToast('Error', 'Could not load delegates: ' + err.message, 'error');
  }
}

async function handleAllocate(e) {
  e.preventDefault();

  const name = els.delegateName.value.trim();
  const institution = els.delegateInstitution.value.trim();
  const committee = els.committeeSelect.value;
  const country = els.countryInput.value.trim();

  if (!name) { showToast('Validation', 'Please enter a delegate name', 'error'); return; }
  if (!committee) { showToast('Validation', 'Please select a committee', 'error'); return; }
  if (!country) { showToast('Validation', 'Please select a country', 'error'); return; }

  setLoading(els.allocateBtn, true);
  try {
    const res = await api('/allocate', {
      method: 'POST',
      body: JSON.stringify({ name, institution, committee, country })
    });
    showToast('Allocated!', res.message, 'success');
    // Reset fields
    els.delegateName.value = '';
    els.delegateInstitution.value = '';
    els.countryInput.value = '';
    els.committeeSelect.value = '';
    await loadDelegates();
  } catch (err) {
    showToast('Allocation Failed', err.message, 'error');
  } finally {
    setLoading(els.allocateBtn, false);
  }
}

// ────────────────────────────────────────────
// UI Renderers
// ────────────────────────────────────────────
function updateConnectionState(isConnected, sheetId) {
  state.connected = isConnected;
  state.sheetId = sheetId || null;

  if (isConnected) {
    els.statusDot.className = 'status-dot connected';
    els.statusText.textContent = 'Connected';
    els.connectionSection.classList.add('hidden');
    els.allocationSection.classList.remove('hidden');
    els.allocationsSection.classList.remove('hidden');
  } else {
    els.statusDot.className = 'status-dot disconnected';
    els.statusText.textContent = 'Disconnected';
    els.connectionSection.classList.remove('hidden');
    els.allocationSection.classList.add('hidden');
    els.allocationsSection.classList.add('hidden');
  }
}

function renderTabs() {
  els.committeeTabs.innerHTML = '';

  const allTab = document.createElement('button');
  allTab.className = 'committee-tab' + (state.activeTab === 'All' ? ' active' : '');
  allTab.textContent = 'All Committees';
  allTab.onclick = function() { setTab('All'); };
  els.committeeTabs.appendChild(allTab);

  state.committees.forEach(function(c) {
    const tab = document.createElement('button');
    tab.className = 'committee-tab' + (state.activeTab === c ? ' active' : '');
    tab.textContent = c;
    tab.onclick = function() { setTab(c); };
    els.committeeTabs.appendChild(tab);
  });
}

function setTab(tabName) {
  state.activeTab = tabName;
  renderTabs();
  renderDelegates();
}

function renderDelegates() {
  els.delegatesTbody.innerHTML = '';

  const filtered = state.activeTab === 'All'
    ? state.delegates
    : state.delegates.filter(function(d) { return d.committee === state.activeTab; });

  // Stats bar
  const countsByCommittee = {};
  state.committees.forEach(function(c) { countsByCommittee[c] = 0; });
  state.delegates.forEach(function(d) {
    if (countsByCommittee[d.committee] !== undefined) countsByCommittee[d.committee]++;
  });

  let statsHTML = '<div class="stat"><span class="stat-value">' + filtered.length + '</span>'
    + '<span class="stat-label">' + (state.activeTab === 'All' ? 'Total Delegates' : 'In Committee') + '</span></div>';

  if (state.activeTab === 'All' && state.committees.length > 0) {
    statsHTML += '<div class="stat"><span class="stat-value">' + state.committees.length + '</span>'
      + '<span class="stat-label">Committees</span></div>';
  }
  els.statsBar.innerHTML = statsHTML;

  if (filtered.length === 0) {
    els.emptyState.classList.remove('hidden');
    return;
  }

  els.emptyState.classList.add('hidden');
  filtered.forEach(function(d, i) {
    const tr = document.createElement('tr');
    tr.style.animationDelay = (i * 0.03) + 's';

    const tdNum = document.createElement('td');
    tdNum.textContent = i + 1;

    const tdName = document.createElement('td');
    const strong = document.createElement('strong');
    strong.textContent = d.name;
    tdName.appendChild(strong);

    const tdCountry = document.createElement('td');
    tdCountry.textContent = d.country;

    const tdInst = document.createElement('td');
    const instSpan = document.createElement('span');
    instSpan.style.color = 'var(--text-muted)';
    instSpan.textContent = d.institution || '—';
    tdInst.appendChild(instSpan);

    const tdComm = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = 'committee-badge';
    badge.textContent = d.committee;
    tdComm.appendChild(badge);

    tr.appendChild(tdNum);
    tr.appendChild(tdName);
    tr.appendChild(tdCountry);
    tr.appendChild(tdInst);
    tr.appendChild(tdComm);
    els.delegatesTbody.appendChild(tr);
  });
}

// ────────────────────────────────────────────
// Country autocomplete
// ────────────────────────────────────────────
function setupAutocomplete() {
  const input = els.countryInput;
  const list = els.countryList;
  let activeIndex = -1;

  input.addEventListener('input', function() {
    const val = input.value.trim().toLowerCase();
    list.innerHTML = '';
    activeIndex = -1;

    if (!val) { list.hidden = true; return; }

    const matches = UN_COUNTRIES.filter(function(c) {
      return c.toLowerCase().includes(val);
    });

    if (matches.length > 0) {
      list.hidden = false;
      matches.slice(0, 10).forEach(function(match) {
        const li = document.createElement('li');
        // Highlight matched portion safely
        const lower = match.toLowerCase();
        const start = lower.indexOf(val);
        if (start !== -1) {
          li.appendChild(document.createTextNode(match.slice(0, start)));
          const mark = document.createElement('mark');
          mark.textContent = match.slice(start, start + val.length);
          li.appendChild(mark);
          li.appendChild(document.createTextNode(match.slice(start + val.length)));
        } else {
          li.textContent = match;
        }
        li.addEventListener('click', function() {
          input.value = match;
          list.hidden = true;
          activeIndex = -1;
        });
        list.appendChild(li);
      });
    } else {
      list.hidden = true;
    }
  });

  document.addEventListener('click', function(e) {
    if (!e.target.closest('.autocomplete-wrapper')) {
      list.hidden = true;
    }
  });

  input.addEventListener('keydown', function(e) {
    const items = list.querySelectorAll('li');
    if (list.hidden || !items.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % items.length;
      updateActive(items);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + items.length) % items.length;
      updateActive(items);
    } else if (e.key === 'Enter' && activeIndex > -1) {
      e.preventDefault();
      items[activeIndex].click();
    } else if (e.key === 'Escape') {
      list.hidden = true;
    }
  });

  function updateActive(items) {
    items.forEach(function(item) { item.classList.remove('active'); });
    if (activeIndex >= 0) {
      items[activeIndex].classList.add('active');
      items[activeIndex].scrollIntoView({ block: 'nearest' });
    }
  }
}

// ────────────────────────────────────────────
// Button loading state
// ────────────────────────────────────────────
function setLoading(btn, isLoading) {
  const text = btn.querySelector('.btn-text');
  const loader = btn.querySelector('.btn-loader');
  if (!text || !loader) return;
  text.hidden = isLoading;
  loader.hidden = !isLoading;
  btn.disabled = isLoading;
}

// ────────────────────────────────────────────
// Toast notifications
// ────────────────────────────────────────────
function showToast(title, message, type) {
  type = type || 'info';
  const toast = document.createElement('div');
  toast.className = 'toast ' + type;

  const icons = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    error:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    info:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
  };

  const iconDiv = document.createElement('div');
  iconDiv.className = 'toast-icon';
  iconDiv.innerHTML = icons[type] || icons.info;

  const bodyDiv = document.createElement('div');
  bodyDiv.className = 'toast-body';

  const titleDiv = document.createElement('div');
  titleDiv.className = 'toast-title';
  titleDiv.textContent = title;

  const msgDiv = document.createElement('div');
  msgDiv.className = 'toast-message';
  msgDiv.textContent = message;

  bodyDiv.appendChild(titleDiv);
  bodyDiv.appendChild(msgDiv);
  toast.appendChild(iconDiv);
  toast.appendChild(bodyDiv);
  els.toastContainer.appendChild(toast);

  setTimeout(function() {
    toast.classList.add('toast-out');
    toast.addEventListener('animationend', function() { toast.remove(); });
  }, 5000);
}
