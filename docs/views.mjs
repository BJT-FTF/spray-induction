import { clean, displayDate, INDUCTION_ITEMS, itemRows, nameKey, participants, personGroups, ROLES } from "./model.mjs";

const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function html(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (character) => escapes[character]);
}

const checked = (value) => value ? " checked" : "";
const disabled = (value) => value ? " disabled" : "";

function button(text, action, { kind = "", value = "", off = false, label = "" } = {}) {
  return `<button type="button" class="button ${kind}" data-action="${action}" data-value="${html(value)}"${disabled(off)}${label ? ` aria-label="${html(label)}"` : ""}>${html(text)}</button>`;
}

function field(label, name, value, { type = "text", multiline = false, id = name, hint = "", maxlength = "" } = {}) {
  const attributes = `name="${name}" id="${id}"${hint ? ` aria-describedby="${id}-hint"` : ""}${maxlength ? ` maxlength="${maxlength}"` : ""}`;
  return `<label class="field" for="${id}"><span>${label}</span>
    ${multiline ? `<textarea ${attributes} rows="2">${html(value)}</textarea>`
      : `<input ${attributes} type="${type}" value="${html(value)}" autocomplete="off">`}
    ${hint ? `<small id="${id}-hint">${html(hint)}</small>` : ""}
  </label>`;
}

function section(number, title, content, id = "") {
  return `<section class="card form-card"${id ? ` id="${id}"` : ""}>
    <h2><span class="section-number">${number}</span>${title}</h2>${content}</section>`;
}

function recordHeading(record) {
  const names = record.inductees.map((person) => clean(person.name)).filter(Boolean);
  return names.join(", ") || "Unnamed inductee";
}

export function homeView({ draft, history }) {
  const recent = history[0];
  const draftPanel = draft ? `<section class="card resume">
    <div><h2>Unfinished induction</h2>
    <p>${html(clean(draft.job.location) || "Location to be entered")} · ${html(displayDate(draft.job.date) || "Date to be entered")}</p></div>
    <div class="actions">${button("Continue", "resume", { kind: "primary" })}${button("Discard draft", "discard", { kind: "quiet danger" })}</div>
  </section>` : "";
  const historyRows = history.map((record) => `<li class="list-row">
    <div><strong>${html(recordHeading(record))}</strong><p>${html([clean(record.job.location), displayDate(record.job.date), clean(record.job.number)].filter(Boolean).join(" · "))}</p></div>
    ${button("PDF", "history-pdf", { value: record.id, label: `PDF for ${recordHeading(record)}` })}</li>`).join("");

  return `<section class="launch">
    <div class="launch-copy"><h1>Site inductions</h1>
    <p>Brief people entering a spray site, capture signatures, and share a signed record.</p>
    <div class="actions">
      ${button("Start new induction", "new", { kind: "accent", off: !!draft })}
      ${button("New, same job as last", "same", { kind: "on-green", off: !recent || !!draft })}
    </div></div>
  </section>
  ${draftPanel}
  <section class="card history">
    <div class="section-heading"><h2>Completed inductions</h2>${button("Saved names", "directory")}</div>
    ${historyRows ? `<ul class="record-list">${historyRows}</ul>` : '<p class="empty">Completed records will appear here on this device.</p>'}
  </section>
  <details class="install-help">
    <summary>Install for offline use</summary>
    <p>Open this page in Safari. Tap Share, choose Add to Home Screen, then open Spray Induction from its icon while still online. Wait for “Offline ready” before heading out.</p>
    <p>Drafts, signatures and completed records are stored on this device. Share the signed PDF to keep a copy elsewhere.</p>
  </details>`;
}

function options(entries) {
  return entries.map((person) => `<option value="${html(person.id)}">${html(person.name)}</option>`).join("");
}

function group(label, entries) {
  return entries.length ? `<optgroup label="${label}">${options(entries)}</optgroup>` : "";
}

function personFields(person, role, path, people, heading, extra = "") {
  const { matching, other } = personGroups(people, role);
  const showPhone = ["client", "pic", "chem"].includes(role);
  const showEmail = ["pic", "chem"].includes(role);
  const optionalContact = !showEmail ? `<details class="optional-contact">
    <summary>Contact details</summary><div class="fields two">
    ${!showPhone ? field("Phone", `${path}.phone`, person.phone, { type: "tel" }) : ""}
    ${field("Email", `${path}.email`, person.email, { type: "email" })}
    </div></details>` : "";
  return `<div class="person">
    ${heading ? `<div class="entry-heading"><h3>${heading}</h3>${extra}</div>` : ""}
    <label class="field"><span>Saved names</span>
    <select data-picker="person" data-path="${path}" aria-label="Saved names for ${heading || ROLES[role]}">
      <option value="">Choose a saved name</option>
      ${group(`${ROLES[role]} names`, matching)}
      ${group("Other saved people", other)}
      <option value="__new">+ Type a new name</option>
    </select></label>
    <div class="fields ${showPhone ? "two" : ""}">
      ${field("Name", `${path}.name`, person.name)}
      ${showPhone ? field("Phone", `${path}.phone`, person.phone, { type: "tel" }) : ""}
      ${showEmail ? field("Email", `${path}.email`, person.email, { type: "email" }) : ""}
    </div>
    ${optionalContact}
  </div>`;
}

function chemicalFields(products, directory) {
  const choices = [...directory].sort((a, b) => a.product.localeCompare(b.product, "en-AU"))
    .map((row) => `<option value="${html(nameKey(row.product))}">${html(row.product)}</option>`).join("");
  return products.map((row, index) => `<div class="chemical">
    <div class="entry-heading"><h3>Product ${index + 1}</h3>${index >= 4
      ? button("Remove", "remove-product", { value: index, kind: "quiet danger", label: `Remove product ${index + 1}` }) : ""}</div>
    <label class="field"><span>Saved chemicals</span><select data-picker="product" data-path="${index}" aria-label="Saved chemicals for product ${index + 1}">
      <option value="">Choose a saved chemical</option>${choices}</select></label>
    ${field("Product name / APVMA approval #", `products.${index}.product`, row.product)}
    <div class="fields two">
      ${field("Safety briefing", `products.${index}.safety`, row.safety, { multiline: true })}
      ${field("Exposure treatment", `products.${index}.exposure`, row.exposure, { multiline: true })}
    </div>
  </div>`).join("");
}

function tickMarkup(hint, participant, index, text) {
  const active = Boolean(text);
  return `<td class="tick-cell"><label class="tick" title="${html(`${hint}: ${text || "Additional item"}`)}">
    <input type="checkbox" data-tick="${index}" data-person="${participant.id}"
      aria-label="${html(`${hint}, item ${index + 1}`)}" ${checked(participant.ticks[index])}${disabled(!active)}>
    <span aria-hidden="true">✓</span></label></td>`;
}

export function tickTable(draft) {
  const people = participants(draft);
  const headings = people.map((person, index) => index === 0 ? "Inductor" : clean(person.name).split(/\s+/)[0] || `Inductee ${index}`);
  const rows = itemRows(draft).map(({ text, index }) => {
    const custom = index - INDUCTION_ITEMS.length;
    const content = custom < 0 ? html(text) : `<input type="text" name="customItems.${custom}" aria-label="Additional item ${custom + 1}" placeholder="Additional item ${custom + 1}" value="${html(draft.customItems[custom])}">`;
    return `<tr><th scope="row"><div class="item-label"><small>${index + 1}.</small>${custom < 0 ? `<span>${content}</span>` : content}</div></th>
      ${people.map((person, i) => tickMarkup(headings[i], person, index, text)).join("")}</tr>`;
  }).join("");
  return `<table class="checklist"><thead><tr><th scope="col">Induction item</th>${headings.map((name, index) => `<th scope="col" data-column="${people[index].id}">${html(name)}</th>`).join("")}</tr></thead>
    <tbody><tr class="tick-all"><th scope="row">Tick all</th>${people.map((person, i) => `<td>${button("Tick all", "tick-all", { value: person.id, kind: "compact", label: `Tick all for ${headings[i]}` })}</td>`).join("")}</tr>${rows}</tbody></table>`;
}

function signatureMarkup(person, label) {
  return `<div class="signature" data-signature="${person.id}">
    <div class="entry-heading"><h3>${label}<span data-signer>${person.name ? ` · ${html(person.name)}` : ""}</span></h3>
      ${button("Clear", "clear-signature", { value: person.id, kind: "quiet", label: `Clear ${label.toLowerCase()} signature` })}</div>
    <canvas aria-label="${label} signature pad"></canvas>
    <p data-signature-date>${person.signature ? `Signed ${displayDate(person.signature.date)}` : "Sign here with a finger or Apple Pencil."}</p>
  </div>`;
}

export function formView(draft, people, products) {
  return `<div class="page-heading">${button("‹ Home", "home", { kind: "quiet" })}<h1>Induction record</h1></div>
    <div id="errors" class="card error-box" role="alert" tabindex="-1" hidden></div>
    <form id="induction" novalidate>
      ${section(1, "Job", `<div class="fields two">
        ${field("Job number", "job.number", draft.job.number)}
        ${field("Date", "job.date", draft.job.date, { type: "date", hint: displayDate(draft.job.date) || "DD/MM/YYYY" })}
        ${field("Location", "job.location", draft.job.location)}
        ${field("UHF channel", "job.uhf", draft.job.uhf)}
      </div>`)}
      ${section(2, "Primary client contact for emergency situation", personFields(draft.client, "client", "client", people))}
      ${section(3, "Flight crew",
        personFields(draft.pic, "pic", "pic", people, "PIC") +
        personFields(draft.chem, "chem", "chem", people, "Chemical operator") +
        personFields(draft.inductor, "inductor", "inductor", people, "Inductor"))}
      ${section(4, "Personnel being inducted", draft.inductees.map((person, index) => personFields(person, "inductee", `inductees.${index}`, people,
        `Inductee ${index + 1}`, button("Remove", "remove-inductee", { value: person.id, kind: "quiet danger", off: draft.inductees.length === 1, label: `Remove inductee ${index + 1}` }))).join("")
        + button("+ Add another inductee", "add-inductee"))}
      ${section(5, "Chemical details briefing", chemicalFields(draft.products, products) + button("+ Add product", "add-product"))}
      ${section(6, "Induction items", `<div class="checklist-scroll" id="checklist" tabindex="0" role="region" aria-label="Scrollable induction checklist">${tickTable(draft)}</div>`)}
      ${section(7, "Comments", field("Comments", "comments", draft.comments, { multiline: true }))}
      ${section(8, "Signatures", signatureMarkup(draft.inductor, "Inductor") +
        draft.inductees.map((person, index) => signatureMarkup(person, `Inductee ${index + 1}`)).join(""))}
    </form>
    <div class="finish-bar"><div class="finish-inner">
      <p id="save-status" aria-live="polite"></p>
      ${button("Finish & share PDF", "finish", { kind: "accent" })}
    </div></div>`;
}

export function doneView(record) {
  return `<section class="card done">
    <h1>Induction complete</h1>
    <p class="done-location">${html(record.job.location)}</p>
    <p>${html(recordHeading(record))} · ${html(displayDate(record.job.date))}</p>
    <p class="muted">Record ${html(record.id)}</p>
    <div class="actions">${button("Share PDF", "done-pdf", { kind: "primary" })}
      ${button("Next induction, same job", "next")}${button("Home", "home", { kind: "quiet" })}</div>
  </section>`;
}

export function directoryView(people, products) {
  const personRows = [...people].sort((a, b) => a.name.localeCompare(b.name, "en-AU")).map((person) => {
    const key = nameKey(person.name);
    const roles = person.roles.map((role) => ROLES[role]).filter(Boolean);
    return `<li class="list-row"><div><strong>${html(person.name)}</strong><p>${html([...roles, person.phone, person.email].filter(Boolean).join(" · "))}</p></div>
      <div class="actions">${button("Edit", "edit-person", { value: key, label: `Edit ${person.name}` })}
      ${button("Delete", "delete-person", { value: key, kind: "quiet danger", label: `Delete ${person.name}` })}</div></li>`;
  }).join("");
  const productRows = [...products].sort((a, b) => a.product.localeCompare(b.product, "en-AU")).map((product) => {
    const key = nameKey(product.product);
    return `<li class="list-row"><div><strong>${html(product.product)}</strong></div>
      <div class="actions">${button("Edit", "edit-product", { value: key, label: `Edit ${product.product}` })}
      ${button("Delete", "delete-product", { value: key, kind: "quiet danger", label: `Delete ${product.product}` })}</div></li>`;
  }).join("");

  return `<div class="page-heading">${button("‹ Home", "home", { kind: "quiet" })}<h1>Saved names</h1></div>
    <section class="card"><div class="section-heading"><h2>People</h2>${button("+ Add person", "edit-person")}</div>
    ${personRows ? `<ul class="record-list">${personRows}</ul>` : '<p class="empty">People are added when you finish an induction.</p>'}</section>
    <section class="card"><div class="section-heading"><h2>Chemicals</h2>${button("+ Add chemical", "edit-product")}</div>
    ${productRows ? `<ul class="record-list">${productRows}</ul>` : '<p class="empty">Chemicals are added when you finish an induction.</p>'}</section>
    <section class="card"><h2>Move saved entries between devices</h2><p>Export or import people and chemicals as a JSON file.</p>
    <div class="actions">${button("Export", "export")}${button("Import", "import")}<input id="import-file" type="file" accept=".json,application/json" hidden></div></section>`;
}

export function directoryFields(collection, entry) {
  if (collection === "products") {
    return field("Product name / APVMA approval #", "product", entry.product)
      + field("Safety briefing", "safety", entry.safety, { multiline: true })
      + field("Exposure treatment", "exposure", entry.exposure, { multiline: true });
  }
  const roleControls = Object.entries(ROLES).map(([role, name]) => `<label class="role"><input type="checkbox" name="roles" value="${role}"${checked(entry.roles?.includes(role))}>${name}</label>`).join("");
  return field("Name", "name", entry.name) + field("Phone", "phone", entry.phone, { type: "tel" })
    + field("Email", "email", entry.email, { type: "email" })
    + `<fieldset class="roles"><legend>Roles</legend>${roleControls}</fieldset>`;
}
