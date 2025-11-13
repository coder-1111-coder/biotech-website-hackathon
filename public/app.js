// public/app.js
// Frontend JS: talks to backend API at same origin
let samples = [];
let filteredSamples = [];
let techFilteredSamples = [];
let adminFilteredSamples = [];
let activityLogs = [];
let currentUserRole = null;
let token = null;

const api = {
  login: async (email, password) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    return res.json();
  },
  me: async () => {
    const res = await fetch('/api/me', { headers: authHeader() });
    return res.json();
  },
  listSamples: async (query = '') => {
    const res = await fetch('/api/samples' + query, { headers: authHeader() });
    return res.json();
  },
  getSample: async (id) => {
    const res = await fetch(`/api/samples/${id}`, { headers: authHeader() });
    return res.json();
  },
  createSample: async (body) => {
    const res = await fetch('/api/samples', { method: 'POST', headers: {...authHeader(), 'Content-Type':'application/json'}, body: JSON.stringify(body) });
    return res.json();
  },
  deleteSample: async (id) => {
    const res = await fetch(`/api/samples/${id}`, { method: 'DELETE', headers: {...authHeader(), 'Content-Type':'application/json'}, body: JSON.stringify({ notes: 'Deleted via UI' }) });
    return res.json();
  },
  getAudit: async (id) => {
    const res = await fetch(`/api/audit/${id}`, { headers: authHeader() });
    return res.json();
  }
};

function authHeader() {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/* UI helpers */
function showPage(pageId) {
  document.querySelectorAll('.page-content').forEach(p => p.classList.add('hidden'));
  const page = document.getElementById(pageId + '-page');
  if (page) page.classList.remove('hidden');
}

function showNotification(message, type='info') {
  const notification = document.createElement('div');
  notification.className = `fixed top-4 right-4 z-50 p-4 rounded-lg shadow-lg text-white ${type==='success'?'bg-green-600':type==='error'?'bg-red-600':'bg-blue-600'}`;
  notification.textContent = message;
  document.body.appendChild(notification);
  setTimeout(()=> notification.remove(), 3000);
}

/* Login handling */
let currentRole = 'technician';
function switchRole(role) {
  currentRole = role;
  document.getElementById('current-role').textContent = role === 'technician' ? 'Technician' : 'Administrator';
  document.getElementById('login-btn-text').textContent = role === 'technician' ? 'Login as Technician' : 'Login as Administrator';
  document.getElementById('technician-tab').classList.toggle('bg-blue-600', role === 'technician');
  document.getElementById('admin-tab').classList.toggle('bg-blue-600', role === 'admin');
}

async function simulateLogin(event) {
  event && event.preventDefault();
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  if (!username || !password) { showNotification('Please enter both username and password', 'error'); return; }

  // Try real API login
  const result = await api.login(username, password);
  if (!result.success) {
    showNotification(result.error || 'Login failed', 'error');
    return;
  }

  token = result.data.token;
  localStorage.setItem('sample_token', token);

  // get user info
  const me = await api.me();
  if (me.success) {
    currentUserRole = me.data.role;
    document.getElementById('welcome-message').textContent = `Welcome ${me.data.name}`;
    loginSuccess(currentUserRole);
    await loadSamples();
    showNotification('Login successful', 'success');
  } else {
    showNotification('Failed to fetch user profile', 'error');
  }
}

function loginSuccess(role) {
  currentUserRole = role;
  document.getElementById('login-nav-btn').classList.add('hidden');
  document.getElementById('portal-nav').classList.remove('hidden');
  if (role === 'technician') {
    document.getElementById('technician-nav').classList.remove('hidden');
    document.getElementById('admin-nav').classList.add('hidden');
    showPage('tech-dashboard');
  } else {
    document.getElementById('admin-nav').classList.remove('hidden');
    document.getElementById('technician-nav').classList.add('hidden');
    showPage('admin-dashboard');
  }
}

function logout() {
  token = null;
  localStorage.removeItem('sample_token');
  currentUserRole = null;
  document.getElementById('login-nav-btn').classList.remove('hidden');
  document.getElementById('portal-nav').classList.add('hidden');
  document.getElementById('technician-nav').classList.add('hidden');
  document.getElementById('admin-nav').classList.add('hidden');
  document.getElementById('login-form').reset();
  switchRole('technician');
  showPage('home');
  showNotification('Logged out successfully', 'success');
}

/* Data handling */
async function loadSamples() {
  const rsp = await api.listSamples();
  if (!rsp.success) { showNotification(rsp.error || 'Failed to load', 'error'); return; }
  samples = rsp.data || [];
  filteredSamples = [...samples];
  techFilteredSamples = [...samples];
  adminFilteredSamples = [...samples];
  updateDashboardStats();
  updateAdminDashboardStats();
  renderSamplesTable();
  renderTechSamplesTable();
  renderAdminSamplesTable();
  updateRecentActivity();
  updateAdminRecentActivity();
}

function updateDashboardStats() {
  const totalSamples = samples.length;
  const activeSamples = samples.filter(s => s.status === 'Active').length;
  const pendingSamples = samples.filter(s => s.status === 'Pending').length;
  const experiments = new Set(samples.map(s => s.experiment_name)).size;
  document.getElementById('total-samples').textContent = totalSamples;
  document.getElementById('active-samples').textContent = activeSamples;
  document.getElementById('pending-samples').textContent = pendingSamples;
  document.getElementById('total-experiments').textContent = experiments;
}

function updateAdminDashboardStats() {
  document.getElementById('admin-total-samples').textContent = samples.length;
  document.getElementById('admin-active-samples').textContent = samples.filter(s=>s.status==='Active').length;
  document.getElementById('admin-pending-samples').textContent = samples.filter(s=>s.status==='Pending').length;
  document.getElementById('admin-total-experiments').textContent = new Set(samples.map(s => s.experiment_name)).size;
}

function updateRecentActivity() {
  const recentActivityEl = document.getElementById('recent-activity');
  if (!recentActivityEl) return;
  if (samples.length === 0) {
    recentActivityEl.innerHTML = '<p class="text-gray-500 text-center py-8">No recent activity. Add samples to see updates here.</p>';
    return;
  }
  const recentSamples = samples.slice(-5).reverse();
  recentActivityEl.innerHTML = recentSamples.map(sample => `
    <div class="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
      <div class="flex-shrink-0"><svg class="h-5 w-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg></div>
      <div class="flex-1"><p class="text-sm font-medium text-gray-900">Sample ${sample.sample_id} added</p><p class="text-sm text-gray-500">Patient: ${sample.patient_name} • Type: ${sample.sample_type}</p></div>
      <div class="text-sm text-gray-500">${sample.created_date}</div>
    </div>
  `).join('');
}

function updateAdminRecentActivity() {
  const adminRecentActivityEl = document.getElementById('admin-recent-activity');
  if (!adminRecentActivityEl) return;
  if (samples.length === 0) {
    adminRecentActivityEl.innerHTML = '<p class="text-gray-500 text-center py-8">No recent activity. Add samples to see updates here.</p>';
    return;
  }
  const recentSamples = samples.slice(-5).reverse();
  adminRecentActivityEl.innerHTML = recentSamples.map(sample => `
    <div class="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
      <div class="flex-shrink-0"><svg class="h-5 w-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg></div>
      <div class="flex-1"><p class="text-sm font-medium text-gray-900">Sample ${sample.sample_id} added</p><p class="text-sm text-gray-500">Patient: ${sample.patient_name} • Type: ${sample.sample_type}</p></div>
      <div class="text-sm text-gray-500">${sample.created_date}</div>
    </div>
  `).join('');
}

/* Render tables */
function renderSamplesTable() {
  const tbody = document.getElementById('samples-table-body');
  if (!tbody) return;
  if (filteredSamples.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-6 py-8 text-center text-gray-500">No samples found.</td></tr>';
    return;
  }
  tbody.innerHTML = filteredSamples.map(sample => `
    <tr class="hover:bg-gray-50">
      <td class="px-6 py-4 text-sm font-medium">${sample.sample_id}</td>
      <td class="px-6 py-4 text-sm">${sample.patient_name}</td>
      <td class="px-6 py-4 text-sm">${sample.sample_type}</td>
      <td class="px-6 py-4 text-sm">${sample.experiment_name}</td>
      <td class="px-6 py-4 text-sm">${sample.storage_location}</td>
      <td class="px-6 py-4"><span class="px-2 py-1 text-xs font-semibold rounded-full text-white ${getStatusClass(sample.status)}">${sample.status}</span></td>
      <td class="px-6 py-4 text-sm font-medium">
        <button onclick="showSampleDetails('${sample.__backendId}')" class="text-blue-600 hover:text-blue-900 mr-3">View</button>
        <button onclick="deleteSample('${sample.__backendId}')" class="text-red-600 hover:text-red-900">Delete</button>
      </td>
    </tr>
  `).join('');
}

function renderTechSamplesTable() {
  const tbody = document.getElementById('tech-samples-table-body');
  if (!tbody) return;
  if (techFilteredSamples.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-6 py-8 text-center text-gray-500">No samples found.</td></tr>';
    return;
  }
  tbody.innerHTML = techFilteredSamples.map(sample => `
    <tr class="hover:bg-gray-50">
      <td class="px-6 py-4 text-sm font-medium">${sample.sample_id}</td>
      <td class="px-6 py-4 text-sm">${sample.patient_name}</td>
      <td class="px-6 py-4 text-sm">${sample.sample_type}</td>
      <td class="px-6 py-4 text-sm">${sample.experiment_name}</td>
      <td class="px-6 py-4 text-sm">${sample.storage_location}</td>
      <td class="px-6 py-4"><span class="px-2 py-1 text-xs font-semibold rounded-full text-white ${getStatusClass(sample.status)}">${sample.status}</span></td>
      <td class="px-6 py-4 text-sm font-medium"><button onclick="showSampleDetails('${sample.__backendId}')" class="text-blue-600 hover:text-blue-900">View Details</button></td>
    </tr>
  `).join('');
}

function renderAdminSamplesTable() {
  const tbody = document.getElementById('admin-samples-table-body');
  if (!tbody) return;
  if (adminFilteredSamples.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-6 py-8 text-center text-gray-500">No samples found. Add samples using the form above.</td></tr>';
    return;
  }
  tbody.innerHTML = adminFilteredSamples.map(sample => `
    <tr class="hover:bg-gray-50">
      <td class="px-6 py-4 text-sm font-medium">${sample.sample_id}</td>
      <td class="px-6 py-4 text-sm">${sample.patient_name}</td>
      <td class="px-6 py-4 text-sm">${sample.sample_type}</td>
      <td class="px-6 py-4 text-sm">${sample.experiment_name}</td>
      <td class="px-6 py-4 text-sm">${sample.storage_location}</td>
      <td class="px-6 py-4"><span class="px-2 py-1 text-xs font-semibold rounded-full text-white ${getStatusClass(sample.status)}">${sample.status}</span></td>
      <td class="px-6 py-4 text-sm font-medium">
        <button onclick="showSampleDetails('${sample.__backendId}')" class="text-blue-600 hover:text-blue-900 mr-3">View</button>
        <button onclick="deleteSample('${sample.__backendId}')" class="text-red-600 hover:text-red-900">Delete</button>
      </td>
    </tr>
  `).join('');
}

function getStatusClass(status) {
  switch(status) {
    case 'Active': return 'status-active';
    case 'Pending': return 'status-pending';
    case 'Archived': return 'status-archived';
    default: return 'status-pending';
  }
}

/* Sample details modal */
async function showSampleDetails(backendId) {
  const rsp = await api.getSample(backendId);
  if (!rsp.success) { showNotification(rsp.error || 'Failed', 'error'); return; }
  const sample = rsp.data;
  const modal = document.getElementById('sample-details-modal');
  const content = document.getElementById('sample-details-content');
  content.innerHTML = `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div>
        <h4 class="text-sm font-medium text-gray-500 mb-2">Sample Information</h4>
        <div class="space-y-2">
          <p><span class="font-medium">Sample ID:</span> ${sample.sample_id}</p>
          <p><span class="font-medium">Patient:</span> ${sample.patient_name}</p>
          <p><span class="font-medium">Type:</span> ${sample.sample_type}</p>
          <p><span class="font-medium">Status:</span> <span class="px-2 py-1 text-xs font-semibold rounded-full text-white ${getStatusClass(sample.status)}">${sample.status}</span></p>
        </div>
      </div>
      <div>
        <h4 class="text-sm font-medium text-gray-500 mb-2">Experiment & Storage</h4>
        <div class="space-y-2">
          <p><span class="font-medium">Experiment:</span> ${sample.experiment_name}</p>
          <p><span class="font-medium">Storage Location:</span> ${sample.storage_location}</p>
          <p><span class="font-medium">Created:</span> ${sample.created_date}</p>
        </div>
      </div>
      <div class="md:col-span-2">
        <h4 class="text-sm font-medium text-gray-500 mb-2">Notes</h4>
        <p class="text-gray-900">${sample.notes || 'No notes available'}</p>
      </div>
      <div class="md:col-span-2">
        <h4 class="text-sm font-medium text-gray-500 mb-2">Custody History</h4>
        <div class="bg-gray-50 rounded-lg p-4">
          ${sample.custodyLogs && sample.custodyLogs.length ? sample.custodyLogs.map(log => `
            <div class="flex items-center space-x-3 py-2">
              <div class="w-2 h-2 bg-blue-600 rounded-full"></div>
              <div>
                <p class="text-sm font-medium">${log.action} by ${log.actorName}</p>
                <p class="text-sm text-gray-500">${new Date(log.timestamp).toLocaleString()}</p>
                <p class="text-sm text-gray-600">${log.notes || ''}</p>
              </div>
            </div>
          `).join('') : '<p class="text-gray-500">No custody history available.</p>'}
        </div>
      </div>
    </div>
  `;
  modal.classList.remove('hidden');
}

function closeSampleDetails() {
  document.getElementById('sample-details-modal').classList.add('hidden');
}

/* Delete sample (admin only) */
async function deleteSample(backendId) {
  if (!confirm('Are you sure you want to delete this sample?')) return;
  const rsp = await api.deleteSample(backendId);
  if (!rsp.success) { showNotification(rsp.error || 'Delete failed', 'error'); return; }
  showNotification('Sample deleted', 'success');
  activityLogs.unshift({ timestamp: new Date().toLocaleString(), action: `Sample ${backendId} deleted`, type: 'delete' });
  await loadSamples();
}

/* Add sample (admin) */
document.getElementById('add-sample-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const addBtn = document.getElementById('add-sample-btn');
  addBtn.disabled = true; addBtn.textContent = 'Adding...';

  const body = {
    sampleId: document.getElementById('sample-id').value,
    patientId: document.getElementById('patient-name').value,
    type: document.getElementById('sample-type').value,
    experimentId: document.getElementById('experiment-name').value,
    storage: { freezer: document.getElementById('storage-location').value, shelf:'', box:'' },
    metadata: { notes: document.getElementById('notes').value },
    initialNotes: `Added by ${document.getElementById('handler').value}`,
  };

  const rsp = await api.createSample(body);
  if (!rsp.success) { showNotification(rsp.error || 'Failed to add', 'error'); addBtn.disabled = false; addBtn.textContent = 'Add Sample'; return; }
  showNotification('Sample added successfully', 'success');
  activityLogs.unshift({ timestamp: new Date().toLocaleString(), action: `Sample ${body.sampleId} added by ${body.initialNotes}`, type:'create' });
  document.getElementById('add-sample-form').reset();
  await loadSamples();
  addBtn.disabled = false; addBtn.textContent = 'Add Sample';
});

/* Filters */
function applyFilters() {
  const patientFilter = document.getElementById('filter-patient')?.value.toLowerCase() || '';
  const experimentFilter = document.getElementById('filter-experiment')?.value.toLowerCase() || '';
  const typeFilter = document.getElementById('filter-type')?.value || '';
  filteredSamples = samples.filter(sample => {
    const matchesPatient = !patientFilter || sample.patient_name.toLowerCase().includes(patientFilter);
    const matchesExperiment = !experimentFilter || sample.experiment_name.toLowerCase().includes(experimentFilter);
    const matchesType = !typeFilter || sample.sample_type === typeFilter;
    return matchesPatient && matchesExperiment && matchesType;
  });
  renderSamplesTable();
}
function clearFilters() {
  document.getElementById('filter-patient') && (document.getElementById('filter-patient').value = '');
  document.getElementById('filter-experiment') && (document.getElementById('filter-experiment').value = '');
  document.getElementById('filter-type') && (document.getElementById('filter-type').value = '');
  filteredSamples = [...samples];
  renderSamplesTable();
}

function applyTechFilters() {
  const patientFilter = document.getElementById('tech-filter-patient')?.value.toLowerCase() || '';
  const experimentFilter = document.getElementById('tech-filter-experiment')?.value.toLowerCase() || '';
  const typeFilter = document.getElementById('tech-filter-type')?.value || '';
  techFilteredSamples = samples.filter(sample => {
    const matchesPatient = !patientFilter || sample.patient_name.toLowerCase().includes(patientFilter);
    const matchesExperiment = !experimentFilter || sample.experiment_name.toLowerCase().includes(experimentFilter);
    const matchesType = !typeFilter || sample.sample_type === typeFilter;
    return matchesPatient && matchesExperiment && matchesType;
  });
  renderTechSamplesTable();
}
function clearTechFilters() {
  document.getElementById('tech-filter-patient') && (document.getElementById('tech-filter-patient').value = '');
  document.getElementById('tech-filter-experiment') && (document.getElementById('tech-filter-experiment').value = '');
  document.getElementById('tech-filter-type') && (document.getElementById('tech-filter-type').value = '');
  techFilteredSamples = [...samples];
  renderTechSamplesTable();
}

function applyAdminFilters() {
  const patientFilter = document.getElementById('admin-filter-patient')?.value.toLowerCase() || '';
  const experimentFilter = document.getElementById('admin-filter-experiment')?.value.toLowerCase() || '';
  const typeFilter = document.getElementById('admin-filter-type')?.value || '';
  adminFilteredSamples = samples.filter(sample => {
    const matchesPatient = !patientFilter || sample.patient_name.toLowerCase().includes(patientFilter);
    const matchesExperiment = !experimentFilter || sample.experiment_name.toLowerCase().includes(experimentFilter);
    const matchesType = !typeFilter || sample.sample_type === typeFilter;
    return matchesPatient && matchesExperiment && matchesType;
  });
  renderAdminSamplesTable();
}
function clearAdminFilters() {
  document.getElementById('admin-filter-patient') && (document.getElementById('admin-filter-patient').value = '');
  document.getElementById('admin-filter-experiment') && (document.getElementById('admin-filter-experiment').value = '');
  document.getElementById('admin-filter-type') && (document.getElementById('admin-filter-type').value = '');
  adminFilteredSamples = [...samples];
  renderAdminSamplesTable();
}

/* Wire up login form */
document.getElementById('login-form')?.addEventListener('submit', simulateLogin);
document.getElementById('technician-tab')?.addEventListener('click', ()=> switchRole('technician'));
document.getElementById('admin-tab')?.addEventListener('click', ()=> switchRole('admin'));

/* Close modal on outside click */
document.getElementById('sample-details-modal')?.addEventListener('click', function(e) { if (e.target === this) closeSampleDetails(); });

/* Init: try to reuse token from localStorage */
(async function init() {
  const t = localStorage.getItem('sample_token');
  if (t) {
    token = t;
    const me = await api.me();
    if (me.success) {
      currentUserRole = me.data.role;
      document.getElementById('welcome-message').textContent = `Welcome ${me.data.name}`;
      loginSuccess(currentUserRole);
      await loadSamples();
    } else {
      token = null;
      localStorage.removeItem('sample_token');
    }
  }
  showPage('home');
})();
