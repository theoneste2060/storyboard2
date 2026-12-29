import { useState, type FormEvent } from "react";
import { Mail, Phone, Plus, Trash2 } from "lucide-react";

import {
  AppViewHeader,
  actionButtonClass,
  primaryButtonClass,
} from "@/components/dashboard/google-app-views";
import {
  contactGroups,
  contactNotes,
  type BoardNoteLike,
  type ContactInput,
} from "@/lib/dashboard";

/** Contacts page: saved contacts (form-backed stickies) + hashtag topics. */
export function ContactsView({
  notes,
  onBack,
  onTag,
  onAddContact,
  onDeleteContact,
  onOpen,
  busy = false,
}: {
  notes: BoardNoteLike[];
  onBack: () => void;
  onTag: (tag: string) => void;
  onAddContact: (input: ContactInput) => void;
  onDeleteContact: (key: string) => void;
  onOpen: (note: BoardNoteLike) => void;
  busy?: boolean;
}) {
  const saved = contactNotes(notes);
  const groups = contactGroups(notes);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [details, setDetails] = useState("");
  const noteByKey = new Map(notes.map((n) => [n.client_key, n]));

  function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    onAddContact({ name: name.trim(), email, phone, notes: details });
    setName("");
    setEmail("");
    setPhone("");
    setDetails("");
    setFormOpen(false);
  }

  const fieldClass =
    "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500";
  const labelClass = "mb-1 block text-xs font-semibold text-slate-600";

  return (
    <section aria-label="Contacts">
      <AppViewHeader
        title="Contacts"
        subtitle="People you save with the form, plus topics gathered from #hashtags in your stickies."
        onBack={onBack}
        actions={
          <button
            type="button"
            onClick={() => setFormOpen((open) => !open)}
            aria-expanded={formOpen}
            disabled={busy}
            className={primaryButtonClass}
          >
            <Plus className="size-4" aria-hidden="true" /> Add new
          </button>
        }
      />
      {formOpen && (
        <form
          onSubmit={submitContact}
          className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
          aria-label="Add a new contact"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="contactName" className={labelClass}>
                Name *
              </label>
              <input
                id="contactName"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                placeholder="e.g. Ana Kigali"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="contactEmail" className={labelClass}>
                Email
              </label>
              <input
                id="contactEmail"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="ana@example.com"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="contactPhone" className={labelClass}>
                Phone
              </label>
              <input
                id="contactPhone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+250 …"
                className={fieldClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="contactNotes" className={labelClass}>
                Notes
              </label>
              <textarea
                id="contactNotes"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                rows={3}
                placeholder="How you know them, topics… e.g. Met at Bigogwe #family"
                className={fieldClass}
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !name.trim()} className={primaryButtonClass}>
              {busy ? "Saving…" : "Save contact"}
            </button>
            <button type="button" onClick={() => setFormOpen(false)} className={actionButtonClass}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <h2 className="mb-2 text-sm font-semibold text-slate-900">
        Saved contacts{" "}
        <span className="font-normal text-slate-500">
          {saved.length} {saved.length === 1 ? "person" : "people"}
        </span>
      </h2>
      {saved.length === 0 ? (
        <p className="mb-5 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-6 text-center text-sm text-slate-600">
          No saved contacts yet — use “Add new” to save a person with name, email and phone.
        </p>
      ) : (
        <div className="mb-5 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {saved.map((contact) => {
            const note = noteByKey.get(contact.key);
            return (
              <div
                key={contact.key}
                className="flex items-center gap-4 border-b border-slate-100 px-4 py-3.5 last:border-b-0 hover:bg-slate-50"
              >
                <span
                  aria-hidden="true"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#d3e3fd] text-base font-semibold text-blue-900"
                >
                  {(contact.name[0] ?? "?").toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={!note}
                    onClick={() => note && onOpen(note)}
                    className="block max-w-full truncate text-left font-medium text-slate-900 hover:underline disabled:no-underline"
                  >
                    {contact.name}
                  </button>
                  {contact.email && (
                    <a
                      href={`mailto:${contact.email}`}
                      className="mt-0.5 flex items-center gap-1.5 text-sm text-blue-700 hover:underline"
                    >
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" /> {contact.email}
                    </a>
                  )}
                  {contact.phone && (
                    <a
                      href={`tel:${contact.phone.replace(/\s/g, "")}`}
                      className="mt-0.5 flex items-center gap-1.5 text-sm text-blue-700 hover:underline"
                    >
                      <Phone className="size-3.5 shrink-0" aria-hidden="true" /> {contact.phone}
                    </a>
                  )}
                  {contact.notes && <span className="mt-0.5 block truncate text-sm text-slate-500">{contact.notes}</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Delete contact ${contact.name}`}
                  title="Delete contact"
                  onClick={() => {
                    if (window.confirm(`Delete contact ${contact.name}?`)) onDeleteContact(contact.key);
                  }}
                  className="shrink-0 rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {groups.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Topics from your stickies</h2>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {groups.map((group) => (
              <button
                key={group.tag}
                type="button"
                onClick={() => onTag(group.tag)}
                className="flex w-full items-center gap-4 border-b border-slate-100 px-4 py-3.5 text-left last:border-b-0 hover:bg-slate-50"
              >
                <span
                  aria-hidden="true"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#d3e3fd] text-base font-semibold text-blue-900"
                >
                  {(group.tag.replace("#", "")[0] ?? "#").toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-slate-900">{group.tag}</span>
                  <span className="block truncate text-sm text-slate-500">
                    {group.titles.join(" · ") || "No stickies"}
                  </span>
                </span>
                <span className="ml-auto shrink-0 text-xs text-slate-500">
                  {group.count} {group.count === 1 ? "sticky" : "stickies"}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
