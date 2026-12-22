const API_BASE_URL = (window.VLS_API_BASE_URL || "").replace(/\/$/, "");
const apiUrl = (path) => `${API_BASE_URL}${path}`;

// ---------- Tab switching ----------
const tabButtons = document.querySelectorAll(".tab-btn");
const panels = {
  submit: document.getElementById("submit-panel"),
  list: document.getElementById("list-panel"),
};

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => {
      b.classList.remove("active");
      b.setAttribute("aria-selected", "false");
    });
    btn.classList.add("active");
    btn.setAttribute("aria-selected", "true");

    Object.values(panels).forEach((p) => p.classList.remove("active"));
    panels[btn.dataset.tab].classList.add("active");

    if (btn.dataset.tab === "list") {
      loadAppointments();
    }
  });
});

// ---------- Submit form ----------
const form = document.getElementById("appointment-form");
const statusMsg = document.getElementById("submit-status");

// ---------- Reminder message dropdown ----------
const messageTemplate = document.getElementById("message_template");
const customMessageField = document.getElementById("custom-message-field");
const customMessageInput = document.getElementById("message_custom");

messageTemplate.addEventListener("change", () => {
  const isCustom = messageTemplate.value === "custom";
  customMessageField.hidden = !isCustom;
  if (!isCustom) customMessageInput.value = "";
});

function resolveMessage() {
  if (messageTemplate.value === "custom") {
    return customMessageInput.value.trim();
  }
  return messageTemplate.value;
}

// ---------- Form submit ----------
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const submitBtn = form.querySelector("button[type=submit]");
  const dateVal = document.getElementById("appointment_date").value;
  const timeVal = document.getElementById("appointment_time").value;

  if (!dateVal || !timeVal) {
    showStatus("Please pick both a date and a time.", "error");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Booking…";

  const payload = {
    name: document.getElementById("name").value.trim(),
    email: document.getElementById("email").value.trim(),
    appointment_time: `${dateVal}T${timeVal}`,
    message: resolveMessage(),
    reminder_lead_minutes: document.getElementById("reminder_lead").value,
  };

  try {
    const res = await fetch(apiUrl("/api/appointments"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    showStatus(data.message, data.success ? "success" : "error");

    if (data.success) {
      form.reset();
      customMessageField.hidden = true;
    }
  } catch (err) {
    showStatus("Could not reach the server. Please try again.", "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Take a number";
  }
});

function showStatus(text, kind) {
  statusMsg.textContent = text;
  statusMsg.className = "status-msg show " + kind;
}

// ---------- List appointments ----------
const listContainer = document.getElementById("list-container");
const refreshBtn = document.getElementById("refresh-btn");

refreshBtn.addEventListener("click", loadAppointments);

async function loadAppointments() {
  if (!listContainer.querySelector(".ticket-row")) {
    listContainer.innerHTML = '<p class="empty-state">Loading…</p>';
  }

  try {
    const res = await fetch(apiUrl("/api/appointments"));
    const data = await res.json();

    if (!data.success) {
      listContainer.innerHTML = `<p class="empty-state">Could not load list: ${escapeHtml(data.message)}</p>`;
      return;
    }

    if (data.appointments.length === 0) {
      listContainer.innerHTML = '<p class="empty-state">No appointments booked yet.</p>';
      return;
    }

    listContainer.innerHTML = data.appointments
      .map((appt, i) => renderTicket(appt, i + 1))
      .join("");
  } catch (err) {
    listContainer.innerHTML = '<p class="empty-state">Could not reach the server.</p>';
  }
}

function renderTicket(appt, index) {
  const time = formatTime(appt.appointment_time);
  const statusClass = appt.reminder_sent ? "sent" : "pending";
  const statusText = appt.reminder_sent ? "Reminder sent" : "Pending";

  return `
    <div class="ticket-row" data-id="${escapeHtml(appt.id)}">
      <div class="ticket-num">#${String(index).padStart(3, "0")}</div>
      <div class="ticket-info">
        <div class="ticket-name">${escapeHtml(appt.name)}</div>
        <div class="ticket-email">${escapeHtml(appt.email)}</div>
      </div>
      <div class="ticket-time">
        ${time}
        <span class="ticket-status ${statusClass}">${statusText}</span>
      </div>
      <button class="ticket-delete" type="button" data-id="${escapeHtml(appt.id)}" 
              title="Delete this appointment" 
              aria-label="Delete appointment for ${escapeHtml(appt.name)}">✕</button>
    </div>
  `;
}

function formatTime(isoString) {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (isNaN(d)) return isoString;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

// ---------- Delete single appointment ----------
listContainer.addEventListener("click", async (e) => {
  const btn = e.target.closest(".ticket-delete");
  if (!btn) return;

  const id = btn.dataset.id;
  const row = btn.closest(".ticket-row");

  if (!confirm("Delete this appointment? This cannot be undone.")) return;

  btn.disabled = true;

  try {
    const res = await fetch(apiUrl(`/api/appointments/${encodeURIComponent(id)}`), {
      method: "DELETE",
    });
    const data = await res.json();

    if (data.success) {
      if (row) row.remove();
      if (!listContainer.querySelector(".ticket-row")) {
        listContainer.innerHTML = '<p class="empty-state">No appointments booked yet.</p>';
      }
    } else {
      alert(data.message || "Could not delete appointment.");
      btn.disabled = false;
    }
  } catch (err) {
    alert("Could not reach the server.");
    btn.disabled = false;
  }
});

// ---------- Clear all appointments ----------
const clearAllBtn = document.getElementById("clear-all-btn");

clearAllBtn.addEventListener("click", async () => {
  if (!confirm("Delete ALL appointments? This cannot be undone.")) return;

  clearAllBtn.disabled = true;

  try {
    const res = await fetch(apiUrl("/api/appointments"), { method: "DELETE" });
    const data = await res.json();

    if (data.success) {
      loadAppointments();
    } else {
      alert(data.message || "Could not clear appointments.");
    }
  } catch (err) {
    alert("Could not reach the server.");
  } finally {
    clearAllBtn.disabled = false;
  }
});

// Load list on page load
loadAppointments();