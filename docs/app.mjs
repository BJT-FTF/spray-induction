import {
  activeItems, clean, createDraft, DEFAULT_COMPANY, displayDate, emptyProduct, INDUCTION_ITEMS, nameKey,
  newParticipant, participants, readDirectoryTransfer, validate,
} from "./model.mjs";
import {
  completeInduction, discardDraft, editDirectoryEntry, importDirectory, readStorage, removeDirectoryEntry, saveDraft,
} from "./storage.mjs";
import { downloadFile, pdfFile, sharePdf } from "./pdf.mjs";
import { signaturePad } from "./signature.mjs";
import { directoryFields, directoryView, doneView, formView, homeView, html } from "./views.mjs";

const app = document.querySelector("#app");
const dialog = document.querySelector("#dialog");
const notice = document.querySelector("#notice");
const connection = document.querySelector("#connection");
const companyLabel = document.querySelector("#company-name");
const companyKey = "ftf-spray-induction-company-name";

let data;
let screen = "loading";
let completed;
let busy = false;
let saveTimer;
let revision = 0;
let pendingSave = Promise.resolve();
let draftConflict = false;
let saveStatus = "Saved on this device";
let noticeTimer;
let companyName;
const pads = new Map();

function updateCompanyName(name) {
  companyName = clean(name) || DEFAULT_COMPANY;
  companyLabel.textContent = companyName;
  companyLabel.parentElement.setAttribute("aria-label", `Edit company name: ${companyName}`);
  document.title = `Spray Induction · ${companyName}`;
}

try {
  updateCompanyName(localStorage.getItem(companyKey));
} catch {
  updateCompanyName();
}
window.addEventListener("storage", (event) => {
  if (event.key === companyKey || event.key === null) updateCompanyName(event.newValue);
});

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 6500);
}

function updateConnection() {
  const ready = Boolean(navigator.serviceWorker?.controller);
  connection.textContent = navigator.onLine ? (ready ? "Offline ready" : "Preparing offline access…") : "Offline";
}

if ("serviceWorker" in navigator) {
  updateConnection();
  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  navigator.serviceWorker.addEventListener("controllerchange", updateConnection);
  navigator.serviceWorker.register("./sw.js").catch(() => {
    connection.textContent = "Offline setup unavailable";
  });
} else {
  connection.textContent = "Offline setup unavailable";
}

async function refresh() {
  const state = await readStorage();
  state.history.sort((first, second) => second.completedAt.localeCompare(first.completedAt));
  data = state;
}

function openScreen(next, { preserveScroll = false } = {}) {
  const scroll = window.scrollY;
  const checklistScroll = app.querySelector("#checklist")?.scrollLeft;
  screen = next;
  for (const pad of pads.values()) pad.disconnect();
  pads.clear();
  document.body.classList.toggle("has-draft", next === "form");
  if (next === "home") app.innerHTML = homeView(data);
  if (next === "done") app.innerHTML = doneView(completed);
  if (next === "directory") app.innerHTML = directoryView(data.people, data.products);
  if (next === "form") {
    app.innerHTML = formView(data.draft, data.people, data.products);
    paintSaveStatus();
    app.querySelector('[data-action="finish"]').disabled = draftConflict;
    for (const person of participants(data.draft)) {
      const card = app.querySelector(`[data-signature="${person.id}"]`);
      const pad = signaturePad(card.querySelector("canvas"), person.signature, (signature) => {
        person.signature = signature;
        updateSignature(card, person);
        markChanged(true);
      });
      pads.set(person.id, pad);
    }
    if (preserveScroll && checklistScroll) app.querySelector("#checklist").scrollLeft = checklistScroll;
  }
  window.scrollTo(0, preserveScroll ? scroll : 0);
}

function paintSaveStatus() {
  const status = app.querySelector("#save-status");
  if (status) status.textContent = saveStatus;
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (!data?.draft || busy || draftConflict) return;
  const draft = data.draft;
  const snapshot = structuredClone(draft);
  const savingRevision = revision;
  pendingSave = pendingSave.then(async () => {
    draft.version = await saveDraft(snapshot, { expectedVersion: draft.version });
    if (data.draft !== draft || revision !== savingRevision || busy) return;
    saveStatus = "Saved on this device";
    paintSaveStatus();
  }).catch((error) => {
    if (data.draft !== draft) return;
    if (error.name === "DraftConflictError") {
      draftConflict = true;
      saveStatus = "Draft changed in another tab";
      const finishButton = app.querySelector('[data-action="finish"]');
      if (finishButton) finishButton.disabled = true;
      paintSaveStatus();
      notify(error.message);
      return;
    }
    if (data.draft !== draft || revision !== savingRevision || busy) return;
    saveStatus = "Draft couldn’t be saved";
    paintSaveStatus();
    if (screen !== "form") notify("The draft couldn’t be saved on this device.");
  });
}

function markChanged(immediate = false) {
  if (draftConflict) return;
  revision++;
  saveStatus = "Saving draft…";
  paintSaveStatus();
  clearTimeout(saveTimer);
  if (immediate) saveNow();
  else saveTimer = setTimeout(saveNow, 400);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && saveTimer) saveNow();
});
window.addEventListener("pagehide", () => {
  if (saveTimer) saveNow();
});

async function start(previous) {
  if (data.draft) return;
  busy = true;
  const draft = createDraft(previous);
  try {
    draft.version = await saveDraft(draft, { create: true });
    data.draft = draft;
    draftConflict = false;
    saveStatus = "Saved on this device";
    openScreen("form");
  } catch (error) {
    notify(error.message || "Couldn’t start an induction on this device.");
    if (error.name === "DraftConflictError") {
      await refresh();
      openScreen("home");
    }
  } finally {
    busy = false;
  }
}

function updateSignature(card, person) {
  card.querySelector("[data-signer]").textContent = person.name ? ` · ${person.name}` : "";
  card.querySelector("[data-signature-date]").textContent = person.signature
    ? `Signed ${displayDate(person.signature.date)}`
    : "Sign here with a finger or Apple Pencil.";
}

function clearSignature(person) {
  person.signature = null;
  pads.get(person.id).clear();
  updateSignature(app.querySelector(`[data-signature="${person.id}"]`), person);
}

function draftValue(path) {
  return path.split(".").reduce((parent, key) => parent[key], data.draft);
}

function updateName(person, path, oldName) {
  if (!person.id) return;
  if (person.signature && nameKey(person.name) !== nameKey(oldName)) clearSignature(person);
  updateSignature(app.querySelector(`[data-signature="${person.id}"]`), person);
  const number = Number(path.split(".")[1]) + 1;
  const label = path === "inductor" ? "Inductor" : clean(person.name).split(/\s+/)[0] || `Inductee ${number}`;
  app.querySelector(`[data-column="${person.id}"]`).textContent = label;
  const tickAll = app.querySelector(`[data-action="tick-all"][data-value="${person.id}"]`);
  tickAll.setAttribute("aria-label", `Tick all for ${label}`);
  for (const tick of app.querySelectorAll(`input[data-person="${person.id}"]`)) {
    tick.setAttribute("aria-label", `${label}, item ${Number(tick.dataset.tick) + 1}`);
  }
}

function showValidationErrors(errors) {
  const box = app.querySelector("#errors");
  box.hidden = false;
  box.innerHTML = `<h2>Complete these fields</h2><ul>${errors.map((error) => `<li>${html(error)}</li>`).join("")}</ul>`;
  box.focus();
  box.scrollIntoView({ block: "start" });
}

function hideValidationErrors() {
  const box = app.querySelector("#errors");
  if (box && !box.hidden && !validate(data.draft).required.length) box.hidden = true;
}

app.addEventListener("submit", (event) => {
  if (event.target.id === "induction") event.preventDefault();
});

app.addEventListener("input", (event) => {
  const field = event.target;
  if (screen !== "form" || busy || !field.name) return;
  const path = field.name.split(".");
  const key = path.pop();
  const target = path.length ? draftValue(path.join(".")) : data.draft;
  const previous = target[key];
  target[key] = field.value;
  if (key === "name") updateName(target, path.join("."), previous);
  if (field.name === "job.date") {
    document.getElementById("job.date-hint").textContent = displayDate(field.value) || "DD/MM/YYYY";
  }
  if (path[0] === "customItems") {
    const index = INDUCTION_ITEMS.length + Number(key);
    const active = Boolean(clean(field.value));
    for (const tick of app.querySelectorAll(`[data-tick="${index}"]`)) {
      tick.disabled = !active;
      if (!active) {
        tick.checked = false;
        participants(data.draft).find((person) => person.id === tick.dataset.person).ticks[index] = false;
      }
    }
  }
  hideValidationErrors();
  markChanged();
});

function setFields(path, target) {
  for (const [field, value] of Object.entries(target)) {
    const input = document.getElementById(`${path}.${field}`);
    if (input) input.value = value;
  }
}

app.addEventListener("change", (event) => {
  const field = event.target;
  if (field.id === "import-file") {
    const file = field.files[0];
    field.value = "";
    if (file) importFile(file);
    return;
  }
  if (screen !== "form" || busy) return;
  if (field.dataset.tick !== undefined) {
    const person = participants(data.draft).find((entry) => entry.id === field.dataset.person);
    person.ticks[Number(field.dataset.tick)] = field.checked;
    markChanged();
    return;
  }
  if (!field.dataset.picker || !field.value) return;
  const path = field.dataset.path;
  if (field.dataset.picker === "person") {
    const person = draftValue(path);
    const oldName = person.name;
    const saved = data.people.find((entry) => entry.id === field.value);
    person.name = saved?.name || "";
    person.phone = saved?.phone || "";
    person.email = saved?.email || "";
    setFields(path, { name: person.name, phone: person.phone, email: person.email });
    updateName(person, path, oldName);
    if (!saved) document.getElementById(`${path}.name`).focus();
  } else {
    const product = data.products.find((entry) => nameKey(entry.product) === field.value);
    if (product) {
      data.draft.products[Number(path)] = { ...product };
      setFields(`products.${path}`, product);
    }
  }
  field.value = "";
  hideValidationErrors();
  markChanged();
});

function confirmAction(title, body, label, action) {
  dialog.innerHTML = `<h2 id="dialog-title">${html(title)}</h2>${body}
    <form method="dialog" class="actions">
      <button class="button" value="cancel" autofocus>Cancel</button>
      <button class="button primary" id="confirm-action" type="button">${html(label)}</button>
    </form>`;
  dialog.querySelector("#confirm-action").addEventListener("click", () => {
    dialog.close();
    action();
  });
  dialog.showModal();
}

function editCompany() {
  dialog.innerHTML = `<h2 id="dialog-title">Edit company name</h2>
    <form>
      <label class="field" for="company-input"><span>Company name</span>
        <input id="company-input" type="text" autocomplete="organization" required autofocus>
      </label>
      <p role="alert"></p>
      <div class="actions"><button type="button" class="button" id="cancel-company">Cancel</button>
      <button type="submit" class="button primary">Save company name</button></div>
    </form>`;
  const field = dialog.querySelector("#company-input");
  field.value = companyName;
  dialog.querySelector("#cancel-company").addEventListener("click", () => dialog.close());
  dialog.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = clean(field.value);
    const error = dialog.querySelector('[role="alert"]');
    if (!name) {
      error.textContent = "Enter a company name.";
      field.focus();
      return;
    }
    try {
      localStorage.setItem(companyKey, name);
    } catch {
      error.textContent = "The company name couldn’t be saved on this device.";
      return;
    }
    updateCompanyName(name);
    dialog.close();
  });
  dialog.showModal();
}

function shareRecord(record) {
  try {
    sharePdf(pdfFile(record)).catch(() => notify("The PDF couldn’t be shared. Try again from the completed record."));
  } catch (error) {
    console.error(error);
    notify("The PDF couldn’t be created. Try again.");
  }
}

function finish() {
  const result = validate(data.draft);
  if (result.required.length) {
    showValidationErrors(result.required);
    return;
  }
  if (result.warnings.length) {
    confirmAction("Finish anyway?", `<ul>${result.warnings.map((warning) => `<li>${html(warning)}</li>`).join("")}</ul>`,
      "Finish & share PDF", commitRecord);
  } else {
    commitRecord();
  }
}

function commitRecord() {
  if (busy) return;
  const record = structuredClone(data.draft);
  record.completedAt = new Date().toISOString();
  record.companyName = companyName;
  let file;
  try {
    file = pdfFile(record);
  } catch (error) {
    console.error(error);
    notify("The PDF couldn’t be created. Your draft is still open.");
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = undefined;
  busy = true;
  const form = app.querySelector("#induction");
  const finishButton = app.querySelector('[data-action="finish"]');
  form.inert = true;
  finishButton.disabled = true;
  saveStatus = "Saving record…";
  paintSaveStatus();

  const write = pendingSave.then(() => completeInduction(record, data.draft.version));
  // The native file share needs the same tap that finished the form.
  try {
    sharePdf(file).catch(() => notify("The PDF couldn’t be shared. You can try again from the completed record."));
  } catch (error) {
    console.error(error);
    notify("The PDF couldn’t be shared. You can try again from the completed record.");
  }
  write.then(async () => {
    completed = record;
    data.draft = undefined;
    data.history.unshift(record);
    openScreen("done");
    await refresh();
  }, (error) => {
    console.error(error);
    form.inert = false;
    draftConflict = error.name === "DraftConflictError";
    finishButton.disabled = draftConflict;
    saveStatus = draftConflict ? "Draft changed in another tab" : "Record couldn’t be saved";
    paintSaveStatus();
    notify(draftConflict ? error.message : "The record couldn’t be saved on this device. Your draft is still open.");
  }).catch(() => notify("The record was saved. Reopen the app to refresh saved names.")).finally(() => { busy = false; });
}

function editEntry(collection, key) {
  const person = collection === "people";
  const field = person ? "name" : "product";
  const entry = data[collection].find((row) => nameKey(row[field]) === key) || {};
  const label = person ? "person" : "chemical";
  dialog.innerHTML = `<h2 id="dialog-title">${key ? "Edit" : "Add"} ${label}</h2>
    <form id="directory-editor" novalidate>
      ${directoryFields(collection, entry)}
      <p role="alert" id="entry-error"></p>
      <div class="actions"><button type="button" class="button" id="cancel-edit">Cancel</button>
      <button type="submit" class="button primary">Save ${label}</button></div>
    </form>`;
  const form = dialog.querySelector("form");
  dialog.querySelector("#cancel-edit").addEventListener("click", () => dialog.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const values = Object.fromEntries([...fields].map(([name, value]) => [name, clean(value)]));
    const error = dialog.querySelector("#entry-error");
    if (!values[field]) {
      error.textContent = "Enter a name.";
      form.elements.namedItem(field).focus();
      return;
    }
    if (person) {
      values.id = entry.id || crypto.randomUUID();
      values.roles = fields.getAll("roles");
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await editDirectoryEntry(collection, key, nameKey(values[field]), values);
      await refresh();
      dialog.close();
      openScreen("directory", { preserveScroll: true });
    } catch (failure) {
      error.textContent = failure.message || "The entry couldn’t be saved.";
    } finally {
      submit.disabled = false;
    }
  });
  dialog.showModal();
}

function deleteEntry(collection, key) {
  const field = collection === "people" ? "name" : "product";
  const entry = data[collection].find((row) => nameKey(row[field]) === key);
  if (!entry) return;
  confirmAction("Delete saved entry?", `<p>Remove ${html(entry[field])} from this device’s saved entries?</p>`, "Delete", async () => {
    try {
      await removeDirectoryEntry(collection, key);
      await refresh();
      openScreen("directory", { preserveScroll: true });
    } catch {
      notify("The entry couldn’t be deleted.");
    }
  });
}

function exportEntries() {
  const content = JSON.stringify({ version: 1, people: data.people, products: data.products }, null, 2);
  downloadFile(new File([content], "spray-induction-saved-names.json", { type: "application/json" }));
}

async function importFile(file) {
  try {
    const content = readDirectoryTransfer(JSON.parse(await file.text()));
    await importDirectory(content);
    await refresh();
    openScreen("directory", { preserveScroll: true });
    notify("Saved names and chemicals imported.");
  } catch (error) {
    notify(error instanceof SyntaxError ? "Choose a valid Spray Induction saved names JSON file." : error.message);
  }
}

function updateStructure(action, value) {
  const draft = data.draft;
  if (action === "add-inductee") draft.inductees.push(newParticipant());
  if (action === "remove-inductee" && draft.inductees.length > 1) {
    draft.inductees = draft.inductees.filter((person) => person.id !== value);
  }
  if (action === "add-product") draft.products.push(emptyProduct());
  if (action === "remove-product") draft.products.splice(Number(value), 1);
  openScreen("form", { preserveScroll: true });
  markChanged();
  if (action === "add-inductee") document.getElementById(`inductees.${draft.inductees.length - 1}.name`).focus();
  if (action === "add-product") document.getElementById(`products.${draft.products.length - 1}.product`).focus();
}

function changeTicks(person) {
  for (const { index } of activeItems(data.draft)) {
    person.ticks[index] = true;
    app.querySelector(`[data-tick="${index}"][data-person="${person.id}"]`).checked = true;
  }
  markChanged();
}

const actions = {
  company: editCompany,
  home() {
    if (screen === "form" && saveTimer) saveNow();
    openScreen("home");
  },
  new: () => start(),
  same: () => start(data.history[0]),
  next: () => start(completed),
  resume: () => openScreen("form"),
  discard() {
    confirmAction("Discard unfinished induction?", "<p>This removes the draft and any signatures it contains.</p>", "Discard draft", async () => {
      try {
        await pendingSave;
        await discardDraft(data.draft.id, data.draft.version);
        data.draft = undefined;
        openScreen("home");
      } catch (error) {
        notify(error.name === "DraftConflictError" ? error.message : "The draft couldn’t be discarded.");
      }
    });
  },
  finish,
  "done-pdf": () => shareRecord(completed),
  "history-pdf": (id) => shareRecord(data.history.find((record) => record.id === id)),
  directory: () => openScreen("directory"),
  "edit-person": (key) => editEntry("people", key),
  "edit-product": (key) => editEntry("products", key),
  "delete-person": (key) => deleteEntry("people", key),
  "delete-product": (key) => deleteEntry("products", key),
  export: exportEntries,
  import: () => app.querySelector("#import-file").click(),
  "tick-all": (id) => changeTicks(participants(data.draft).find((person) => person.id === id)),
  "clear-signature"(id) {
    clearSignature(participants(data.draft).find((person) => person.id === id));
    markChanged(true);
  },
};

document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || !data || busy) return;
  const { action, value } = button.dataset;
  if (actions[action]) actions[action](value);
  else updateStructure(action, value);
});

navigator.storage?.persist?.().catch(() => {});
refresh().then(() => openScreen("home")).catch((error) => {
  console.error(error);
  app.innerHTML = `<section class="card error-box" role="alert"><h1>Device records are unavailable</h1>
    <p>Open Spray Induction in Safari or Chrome with browser storage enabled, then reload this page.</p></section>`;
});
