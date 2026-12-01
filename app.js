const $ = (selector) => document.querySelector(selector);

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    credentials: "same-origin",
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Something went wrong.");
  return data;
}
function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("error", isError);
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
}

$("#clientForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const result = await api("/api/clients", { method:"POST", body:JSON.stringify(form) });
    showMessage($("#clientMessage"), result.message);
    event.currentTarget.reset();
  } catch (err) { showMessage($("#clientMessage"), err.message, true); }
});

$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const result = await api("/api/login", { method:"POST", body:JSON.stringify(form) });
    showMessage($("#loginMessage"), result.message);
    $("#loginForm").reset();
    await loadDashboard(result.user);
  } catch (err) { showMessage($("#loginMessage"), err.message, true); }
});

$("#logoutBtn").addEventListener("click", async () => {
  await api("/api/logout", { method:"POST", body:"{}" });
  $("#dashboard").classList.add("hidden");
  $("#dashboardContent").innerHTML = "";
  window.scrollTo({ top:0, behavior:"smooth" });
});

async function loadDashboard(user) {
  $("#dashboard").classList.remove("hidden");
  $("#welcome").textContent = `Welcome, ${user.name}`;
  $("#roleLabel").textContent = user.role === "admin" ? "ADMIN DASHBOARD" : "EMPLOYEE DASHBOARD";
  if (user.role === "admin") await loadAdmin();
  else await loadEmployee(user);
  $("#dashboard").scrollIntoView({ behavior:"smooth" });
}

async function loadEmployee(user) {
  const { clients } = await api("/api/employee/clients");
  const rows = clients.map(c => `<tr>
    <td>${escapeHTML(c.client_name)}</td><td>${escapeHTML(c.company_name)}</td>
    <td>${escapeHTML(c.mobile)}</td><td><span class="status">${escapeHTML(c.status)}</span></td>
    <td>${new Date(c.submitted_at).toLocaleDateString()}</td></tr>`).join("");
  $("#dashboardContent").innerHTML = `
    <div class="stats">
      <div class="stat"><small>My referral code</small><strong style="font-size:20px">${escapeHTML(user.referralCode)}</strong></div>
      <div class="stat"><small>Total referrals</small><strong>${clients.length}</strong></div>
      <div class="stat"><small>Successful</small><strong>${clients.filter(c=>c.status==="Successful").length}</strong></div>
    </div>
    <h3 class="subheading">My referred clients</h3>
    <div class="table-wrap"><table><thead><tr><th>Client</th><th>Company</th><th>Mobile</th><th>Status</th><th>Date</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="5">No referrals submitted yet.</td></tr>'}</tbody></table></div>`;
}

async function loadAdmin() {
  const data = await api("/api/admin/summary");
  const clientRows = data.clients.map(c => `<tr>
    <td>${escapeHTML(c.client_name)}</td><td>${escapeHTML(c.company_name)}</td>
    <td>${escapeHTML(c.employee_name)} (${escapeHTML(c.referral_code)})</td>
    <td>${escapeHTML(c.mobile)}</td><td><select data-client-id="${c.id}" class="statusSelect">
      ${["Pending","Contacted","Successful","Rejected"].map(s=>`<option ${c.status===s?"selected":""}>${s}</option>`).join("")}
    </select></td></tr>`).join("");
  const employeeRows = data.employees.map(e => `<tr><td>${escapeHTML(e.name)}</td>
    <td>${escapeHTML(e.referral_code)}</td><td>${e.referral_count || 0}</td><td>${e.successful_count || 0}</td></tr>`).join("");
  $("#dashboardContent").innerHTML = `
    <div class="stats">
      <div class="stat"><small>Total employees</small><strong>${data.stats.employeeCount}</strong></div>
      <div class="stat"><small>Total clients</small><strong>${data.stats.clientCount}</strong></div>
      <div class="stat"><small>Successful clients</small><strong>${data.stats.successfulCount}</strong></div>
    </div>
    <h3 class="subheading">Employee performance</h3>
    <div class="table-wrap"><table><thead><tr><th>Employee</th><th>Referral code</th><th>Referrals</th><th>Successful</th></tr></thead>
    <tbody>${employeeRows || '<tr><td colspan="4">No employees added yet.</td></tr>'}</tbody></table></div>
    <h3 class="subheading">All client submissions · Change status here</h3>
    <div class="table-wrap"><table><thead><tr><th>Client</th><th>Company</th><th>Referred by</th><th>Mobile</th><th>Status</th></tr></thead>
    <tbody>${clientRows || '<tr><td colspan="5">No clients submitted yet.</td></tr>'}</tbody></table></div>
    <h3 class="subheading">Add an employee</h3>
    <form id="employeeForm" class="employee-form">
      <input name="name" required placeholder="Employee name">
      <input name="email" type="email" required placeholder="Employee email">
      <input name="referralCode" required placeholder="Unique code e.g. EMP001">
      <input name="password" type="password" minlength="8" required placeholder="Temporary password (8+ chars)">
      <button class="primary" type="submit">Create employee</button><p id="employeeMessage" class="message"></p>
    </form>`;

  document.querySelectorAll(".statusSelect").forEach(select => {
    select.addEventListener("change", async () => {
      try {
        await api(`/api/admin/clients/${select.dataset.clientId}/status`, {
          method:"PATCH", body:JSON.stringify({status:select.value})
        });
        await loadAdmin();
      } catch (err) { alert(err.message); }
    });
  });
  $("#employeeForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const message = $("#employeeMessage");
    try {
      const result = await api("/api/admin/employees", {method:"POST", body:JSON.stringify(form)});
      showMessage(message, result.message);
      event.currentTarget.reset();
      await loadAdmin();
    } catch (err) { showMessage(message, err.message, true); }
  });
}

// Restore the active session after a page refresh.
(async function restoreSession() {
  try {
    const { user } = await api("/api/me");
    if (user) await loadDashboard(user);
  } catch (_) {}
})();
