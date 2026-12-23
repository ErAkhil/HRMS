"use client";

import { useEffect } from "react";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const ERROR_ATTR = "data-field-error";
const ICON =
  '<svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" width="14" height="14"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-4a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 8a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"/></svg>';

let nextId = 0;

function isField(el: EventTarget | null): el is Field {
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}

const TYPE_NAMES: Record<string, string> = {
  email: "Email",
  password: "Password",
  tel: "Phone number",
  url: "Link",
  date: "Date",
  time: "Time",
  number: "This number",
};

/** A label beside the field that isn't linked to it with htmlFor: the nearest wrapper holding one field and a label. */
function nearbyLabel(field: Field): string | null {
  let box = field.parentElement;
  for (let depth = 0; box && depth < 3; depth++, box = box.parentElement) {
    if (box.querySelectorAll("input:not([type=hidden]),select,textarea").length > 1) return null;
    const label = box.querySelector("label");
    if (label?.textContent) return label.textContent;
  }
  return null;
}

// Placeholders are examples ("you@company.com"), not names, so they're never used.
function labelOf(field: Field): string {
  const raw = field.labels?.[0]?.textContent ?? field.getAttribute("aria-label") ?? nearbyLabel(field) ?? "";
  const clean = raw.replace(/\(optional\)/gi, "").replace(/[*:]/g, "").replace(/\s+/g, " ").trim();
  if (clean && clean.length <= 40) return clean;
  return (field instanceof HTMLInputElement && TYPE_NAMES[field.type]) || "This field";
}

function messageFor(field: Field): string {
  const v = field.validity;
  const label = labelOf(field);
  const type = field instanceof HTMLInputElement ? field.type : "";
  if (v.customError) return field.validationMessage;
  if (v.valueMissing) {
    if (type === "checkbox") return "Please tick this box to continue.";
    if (type === "radio" || field instanceof HTMLSelectElement) return `Please choose ${label === "This field" ? "an option" : `the ${label.toLowerCase()}`}.`;
    if (type === "file") return "Please choose a file.";
    return `${label} is required.`;
  }
  if (v.typeMismatch) {
    if (type === "email") return "Enter a valid email address, like name@company.com.";
    if (type === "url") return "Enter a full link that starts with https://.";
    return `Check the format of ${label.toLowerCase()}.`;
  }
  if (v.badInput) return type === "number" ? "Enter a number." : `Check ${label.toLowerCase()}.`;
  if (v.tooShort) return `Use at least ${field.getAttribute("minlength")} characters (now ${field.value.length}).`;
  if (v.tooLong) return `Use at most ${field.getAttribute("maxlength")} characters.`;
  if (v.rangeUnderflow) return `${label} must be ${field.getAttribute("min")} or more.`;
  if (v.rangeOverflow) return `${label} must be ${field.getAttribute("max")} or less.`;
  if (v.stepMismatch) return `Enter a valid value for ${label.toLowerCase()}.`;
  if (v.patternMismatch) return field.getAttribute("title") || `Check the format of ${label.toLowerCase()}.`;
  return field.validationMessage || "Please check this field.";
}

/** Where the message goes: after the field, or after a wrapper (label, icon box) that holds only this field. */
function anchorOf(field: Field): Element {
  const label = field.closest("label");
  if (label && (field.type === "checkbox" || field.type === "radio")) return field.type === "radio" ? label.parentElement ?? label : label;
  const parent = field.parentElement;
  if (
    parent &&
    parent.tagName === "DIV" &&
    parent.querySelectorAll("input:not([type=hidden]),select,textarea").length === 1 &&
    getComputedStyle(parent).position === "relative"
  ) {
    return parent;
  }
  return field;
}

function errorIdFor(field: Field): string {
  if (!field.dataset.errorId) field.dataset.errorId = `field-error-${++nextId}`;
  return field.dataset.errorId;
}

function show(field: Field) {
  const id = errorIdFor(field);
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("p");
    el.id = id;
    el.setAttribute(ERROR_ATTR, "");
    el.setAttribute("role", "alert");
    anchorOf(field).insertAdjacentElement("afterend", el);
    const described = field.getAttribute("aria-describedby");
    if (!described?.split(" ").includes(id)) field.setAttribute("aria-describedby", described ? `${described} ${id}` : id);
  }
  el.innerHTML = `${ICON}<span></span>`;
  (el.lastElementChild as HTMLElement).textContent = messageFor(field);
  field.setAttribute("aria-invalid", "true");
}

function clear(field: Field) {
  const id = field.dataset.errorId;
  if (id) document.getElementById(id)?.remove();
  if (field.getAttribute("aria-invalid") === "true") field.removeAttribute("aria-invalid");
  const described = field.getAttribute("aria-describedby");
  if (id && described) {
    const rest = described.split(" ").filter((d) => d !== id).join(" ");
    if (rest) field.setAttribute("aria-describedby", rest);
    else field.removeAttribute("aria-describedby");
  }
}

function groupOf(field: Field): Field[] {
  if (!(field instanceof HTMLInputElement) || field.type !== "radio" || !field.name || !field.form) return [field];
  return Array.from(field.form.querySelectorAll<HTMLInputElement>(`input[type=radio][name="${CSS.escape(field.name)}"]`));
}

/**
 * Replaces the browser's own validation bubbles ("Please fill out this field") with messages in the app's style,
 * shown under the field, for every form in the app. Forms with their own validation (noValidate) are unaffected.
 */
export function FormValidation() {
  useEffect(() => {
    let focusedThisRound = false;

    const onInvalid = (e: Event) => {
      if (!isField(e.target)) return;
      e.preventDefault();
      const field = e.target;
      const group = groupOf(field);
      // A radio group gets one message, after its last option.
      show(group[group.length - 1]);
      if (!focusedThisRound) {
        focusedThisRound = true;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: "center", behavior: "smooth" });
        setTimeout(() => {
          focusedThisRound = false;
        }, 0);
      }
    };

    const onEdit = (e: Event) => {
      if (!isField(e.target)) return;
      for (const field of groupOf(e.target)) {
        if (!field.dataset.errorId || !document.getElementById(field.dataset.errorId)) continue;
        if (e.target.validity.valid) clear(field);
        else show(field);
      }
    };

    const onReset = (e: Event) => {
      if (!(e.target instanceof HTMLFormElement)) return;
      e.target.querySelectorAll<Field>("[data-error-id]").forEach(clear);
    };

    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    document.addEventListener("reset", onReset, true);
    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onEdit, true);
      document.removeEventListener("change", onEdit, true);
      document.removeEventListener("reset", onReset, true);
    };
  }, []);

  return null;
}
