import { useEffect, useState } from "react";

type Note = { id: string; title: string; body: string };

/** Live announcements from the organisers. Silent when there are none. */
export function Announcements(props: {
  load: (() => Promise<{ items: Note[] }>) | undefined;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  useEffect(() => {
    let alive = true;
    const read = () =>
      props.load?.().then(
        (result) => alive && setNotes(result?.items ?? []),
        () => undefined,
      );
    void read();
    const timer = window.setInterval(() => void read(), 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [props.load]);
  if (!notes.length) return null;
  return (
    <aside className="fb-announcements" aria-label="Announcements">
      {notes.map((note) => (
        <p key={note.id}>
          <strong>{note.title}</strong> {note.body}{" "}
          <button
            type="button"
            aria-label={`Dismiss ${note.title}`}
            onClick={() => setNotes(notes.filter((n) => n.id !== note.id))}
          >
            ×
          </button>
        </p>
      ))}
    </aside>
  );
}
