"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { EventForm } from "@/components/EventForm";
import { EventList } from "@/components/EventList";
import { Card } from "@/components/ui/Card";
import { addEvent, deleteEvent, errorMessage, updateEvent, type EventOut } from "@/lib/api";
import { EMPTY_FORM, fromEvent, toPayload, type FormState } from "@/lib/timeline";

/** Owns the timeline state; EventList shows entries, EventForm adds or edits one. */
export function TimelineEditor({ events }: { events: EventOut[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError(null);
  };

  async function onSubmit() {
    setBusy(true);
    setError(null);
    try {
      const payload = toPayload(form);
      if (editingId == null) await addEvent(payload);
      else await updateEvent(editingId, payload);
      setForm({ ...EMPTY_FORM, kind: editingId == null ? form.kind : "course" });
      setEditingId(null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save this entry — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: number) {
    setBusy(true);
    setError(null);
    try {
      await deleteEvent(id);
      if (editingId === id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete this entry — try again."));
    } finally {
      setBusy(false);
    }
  }

  function onEdit(ev: EventOut) {
    setEditingId(ev.id);
    setForm(fromEvent(ev));
    setError(null);
  }

  return (
    <div className="space-y-8">
      <EventList events={events} busy={busy} onEdit={onEdit} onDelete={onDelete} />
      <Card>
        <EventForm
          value={form}
          editing={editingId != null}
          busy={busy}
          error={error}
          onChange={change}
          onSubmit={onSubmit}
          onCancel={() => {
            setEditingId(null);
            setForm(EMPTY_FORM);
            setError(null);
          }}
        />
      </Card>
    </div>
  );
}
