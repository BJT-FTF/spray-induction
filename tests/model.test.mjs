import test from "node:test";
import assert from "node:assert/strict";
import {
  activeItems, createDraft, mergePerson, mergeProduct, personGroups, validate,
} from "../docs/model.mjs";

test("reusing a job keeps job and crew details without reusing attendance or signatures", () => {
  const first = createDraft();
  first.job = { number: "M42", date: "2026-12-07", location: "North Orchard", uhf: "18" };
  first.client = { name: "Jo Client", phone: "0400 000 001" };
  first.pic.name = "Jo Pilot";
  first.chem.name = "Jo Chemical";
  first.inductor.name = "Jo Lead";
  first.inductor.signature = { png: "signature" };
  first.inductor.ticks[0] = true;
  first.inductees[0].name = "Jo Visitor";
  first.products[0].product = "Example product";
  first.customItems[0] = "Check gate";
  first.comments = "Visitor arrived at noon";

  const next = createDraft(first);
  assert.deepEqual(next.job, first.job);
  assert.deepEqual(next.client, first.client);
  assert.equal(next.pic.name, "Jo Pilot");
  assert.equal(next.chem.name, "Jo Chemical");
  assert.equal(next.inductor.name, "Jo Lead");
  assert.equal(next.inductor.signature, null);
  assert.deepEqual(next.inductor.ticks, []);
  assert.equal(next.products[0].product, "Example product");
  assert.equal(next.inductees[0].name, "");
  assert.equal(next.comments, "");
  next.products[0].product = "Edited";
  assert.equal(first.products[0].product, "Example product");
});

test("validation warns only for active rows and requires each person's signature", () => {
  const draft = createDraft();
  draft.job.location = "North Orchard";
  draft.pic.name = "Jo Pilot";
  draft.inductor.name = "Jo Lead";
  draft.inductees[0].name = "Jo Visitor";
  let result = validate(draft);
  assert.deepEqual(result.required, ["Signatures"]);

  draft.inductor.signature = { png: "signature" };
  draft.inductees[0].signature = { png: "signature" };
  draft.client.phone = "0400 123 456";
  draft.products[0].product = "Example product";
  const items = activeItems(draft);
  assert.equal(items.length, 11);
  for (const { index } of items) {
    draft.inductor.ticks[index] = true;
    draft.inductees[0].ticks[index] = true;
  }
  result = validate(draft);
  assert.deepEqual(result, { required: [], warnings: [] });
  draft.customItems[1] = "Check gate";
  assert.deepEqual(activeItems(draft).at(-1), { index: 12, text: "Check gate" });
  assert.equal(validate(draft).warnings.length, 1);
});

test("saved names merge case-insensitively, preserve blanks and keep all roles", () => {
  const current = { id: "1", name: "Jo Visitor", phone: "0400 000 002", email: "old@example.com", roles: ["inductee"] };
  const merged = mergePerson(current, { name: " jo visitor ", phone: " ", email: "new@example.com", roles: ["pic"] });
  assert.deepEqual(merged, { ...current, name: "jo visitor", email: "new@example.com", roles: ["inductee", "pic"] });
  const other = { name: "Alex Person", roles: ["chem"] };
  assert.deepEqual(personGroups([other, merged], "pic"), { matching: [merged], other: [other] });
});

test("saved chemicals retain existing briefing fields when incoming fields are blank", () => {
  const original = { product: "Field Product 12", safety: "Existing briefing", exposure: "Old exposure notes" };
  const incoming = { product: " field product 12 ", safety: "", exposure: "Updated exposure notes" };
  assert.deepEqual(mergeProduct(original, incoming), {
    product: "field product 12", safety: "Existing briefing", exposure: "Updated exposure notes",
  });
});
