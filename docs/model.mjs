export const COMPANY = "Future Drone tech";
export const RECORD_TITLE = `${COMPANY} Chemical Operations Induction Record`;

export const ROLES = {
  pic: "PIC",
  chem: "Chemical operator",
  inductor: "Inductor",
  inductee: "Inductee",
  client: "Client contact",
};

export const INDUCTION_ITEMS = [
  "Who is the Mission Commander / Chemical Lead for the operation",
  "Location of First Aid Kit & Spill Kit",
  "JSA Briefing and Operations overview",
  "Exclusion zones from Drone taking off and landing",
  "Hazards to the team (Electrical, Vehicles, other aircraft)",
  "General Hazards – Noise, terrain, Landing Zone",
  "Have chemical details briefing (above) been performed?",
  "Exclusion Zone from chemical store & whilst chemicals being mixed",
  "What happens in the event of a chemical spill",
  "What happens in the event of chemical exposure to human body",
  "Personnel and vehicle movements during critical phases of flight",
];

export function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function nameKey(value) {
  return clean(value).normalize("NFC").toLocaleLowerCase("en-AU");
}

export function today(date = new Date()) {
  const twoDigits = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

export function displayDate(date) {
  return date ? date.split("-").reverse().join("/") : "";
}

export function emptyProduct() {
  return { product: "", safety: "", exposure: "" };
}

export function newParticipant() {
  return { id: crypto.randomUUID(), name: "", phone: "", email: "", ticks: [], signature: null };
}

export function createDraft(previous) {
  const draft = {
    id: crypto.randomUUID(),
    job: { number: "", date: today(), location: "", uhf: "" },
    client: { name: "", phone: "" },
    pic: { name: "", phone: "", email: "" },
    chem: { name: "", phone: "", email: "" },
    inductor: newParticipant(),
    inductees: [newParticipant()],
    products: Array.from({ length: 4 }, emptyProduct),
    customItems: ["", ""],
    comments: "",
  };
  if (previous) {
    for (const key of ["job", "client", "pic", "chem", "products"]) {
      draft[key] = structuredClone(previous[key]);
    }
    for (const key of ["name", "phone", "email"]) {
      draft.inductor[key] = previous.inductor[key] || "";
    }
  }
  return draft;
}

export function itemRows(draft) {
  return [...INDUCTION_ITEMS, ...draft.customItems].map((text, index) => ({ index, text: clean(text) }));
}

export function activeItems(draft) {
  return itemRows(draft).filter(({ text }) => text);
}

export function participants(draft) {
  return [draft.inductor, ...draft.inductees];
}

export function validate(draft) {
  const required = [];
  const warnings = [];
  if (!draft.job.date) required.push("Job date");
  if (!clean(draft.job.location)) required.push("Location");
  if (!clean(draft.pic.name)) required.push("PIC name");
  if (!clean(draft.inductor.name)) required.push("Inductor name");
  if (draft.inductees.some((person) => !clean(person.name))) required.push("Every inductee’s name");
  if (participants(draft).some((person) => !person.signature?.png)) required.push("Signatures");
  const items = activeItems(draft);
  if (participants(draft).some((person) => items.some(({ index }) => !person.ticks[index]))) {
    warnings.push("Some induction items are unticked.");
  }
  if (!clean(draft.client.name) && !clean(draft.client.phone)) warnings.push("No client contact is listed.");
  if (!draft.products.some((row) => clean(row.product))) warnings.push("No chemical is listed.");
  return { required, warnings };
}

export function mergePerson(current, incoming) {
  return {
    id: current?.id || crypto.randomUUID(),
    name: clean(incoming.name) || current?.name || "",
    phone: clean(incoming.phone) || current?.phone || "",
    email: clean(incoming.email) || current?.email || "",
    roles: [...new Set([...(current?.roles || []), ...incoming.roles])],
  };
}

export function mergeProduct(current, incoming) {
  return Object.fromEntries(["product", "safety", "exposure"].map((key) => [
    key, clean(incoming[key]) || current?.[key] || "",
  ]));
}

export function personGroups(people, role) {
  const ordered = [...people].sort((first, second) => first.name.localeCompare(second.name, "en-AU"));
  return {
    matching: ordered.filter((person) => person.roles.includes(role)),
    other: ordered.filter((person) => !person.roles.includes(role)),
  };
}

export function peopleFrom(draft) {
  const crew = ["pic", "chem", "inductor", "client"].map((role) => ({ ...draft[role], roles: [role] }));
  return [...crew, ...draft.inductees.map((person) => ({ ...person, roles: ["inductee"] }))]
    .filter((person) => clean(person.name));
}

export function readDirectoryTransfer(input) {
  if (
    !input || (input.version !== undefined && input.version !== 1) ||
    !Array.isArray(input.people) || !Array.isArray(input.products) ||
    input.people.some((person) => !person || !clean(person.name)) ||
    input.products.some((row) => !row || !clean(row.product))
  ) {
    throw new Error("Choose a valid Spray Induction saved names JSON file.");
  }
  return {
    people: input.people.map((person) => ({
      name: clean(person.name),
      phone: clean(person.phone),
      email: clean(person.email),
      roles: Array.isArray(person.roles) ? person.roles.filter((role) => Object.hasOwn(ROLES, role)) : [],
    })),
    products: input.products.map((row) => mergeProduct(null, row)),
  };
}
