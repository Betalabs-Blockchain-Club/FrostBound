import { useEffect, useState, type FormEvent } from "react";
import type { DiaryEntry, DiaryEntryInput } from "@frostbound/contracts";
import { ErrorState, LoadingState } from "../../components/ui/index.js";
import type { PlayerSpacesApi } from "./api.js";
import vine from "../keepsakes/art/vine.webp";
import "../keepsakes/keepsakes.css";
import flourish from "../keepsakes/art/ink-flourish.svg";

const EMPTY_ENTRY: DiaryEntryInput = {
  title: "",
  content: "",
  status: "draft",
};

export function DiaryScreen({ api }: { api: PlayerSpacesApi }) {
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<DiaryEntryInput>(EMPTY_ENTRY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Counts blank pages opened, so that each one turns into view.
  const [blank, setBlank] = useState(0);
  const [turn, setTurn] = useState<"back" | "forward">("forward");

  async function load() {
    setError(null);
    try {
      setEntries(await api.getDiaryEntries());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your private diary could not be opened.",
      );
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  function edit(entry: DiaryEntry) {
    setEditingId(entry.id);
    setForm({
      title: entry.title,
      content: entry.content,
      status: entry.status,
    });
  }

  function startNewEntry() {
    setBlank((count) => count + 1);
    setTurn("forward");
    setEditingId(null);
    setForm(EMPTY_ENTRY);
    setError(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (editingId) await api.updateDiaryEntry(editingId, form);
      else await api.createDiaryEntry(form);
      setEditingId(null);
      setForm(EMPTY_ENTRY);
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your entry could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: DiaryEntry) {
    setBusy(true);
    setError(null);
    try {
      await api.deleteDiaryEntry(entry.id);
      if (editingId === entry.id) startNewEntry();
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your entry could not be deleted.",
      );
    } finally {
      setBusy(false);
    }
  }

  const at = entries?.findIndex((entry) => entry.id === editingId) ?? -1;
  const leaf = (to: number) => {
    setTurn(to < at ? "back" : "forward");
    const entry = entries?.[to];
    if (entry) edit(entry);
  };

  if (error && entries === null)
    return <ErrorState message={error} onRetry={() => void load()} />;
  if (entries === null)
    return <LoadingState label="Opening your private diary…" />;

  return (
    <section className="fb-keep fb-diary" aria-labelledby="diary-title">
      <h1 id="diary-title" className="fb-diary__title">
        Winter Memories
      </h1>
      <p className="fb-page-description">
        Private · off-chain · never auto-published. Only you can read or change
        these entries.
      </p>
      <img className="fb-keep__vine" src={vine} alt="" />

      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      <div className="fb-book">
        <section
          className="fb-book__page"
          aria-labelledby="diary-entries-title"
        >
          <div className="fb-book__row">
            <h2 id="diary-entries-title">Your entries</h2>
            <button type="button" onClick={startNewEntry}>
              New entry
            </button>
          </div>
          {entries.length === 0 ? (
            <>
              <h3>Your diary is waiting</h3>
              <p>Write a private note about your time in the village.</p>
            </>
          ) : (
            <ul>
              {entries.map((entry, index) => (
                <li key={entry.id} aria-current={entry.id === editingId}>
                  <article>
                    <h3>{entry.title}</h3>
                    <div className="fb-book__meta">
                      <time dateTime={entry.updatedAt}>
                        {new Date(entry.updatedAt).toLocaleDateString()}
                      </time>
                      <span>
                        {entry.status === "draft" ? "Draft" : "Saved privately"}
                      </span>
                    </div>
                    <img className="fb-book__ink" src={flourish} alt="" />
                    <p>{entry.content}</p>
                    <div className="fb-book__meta">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setTurn("forward");
                          edit(entry);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void remove(entry)}
                      >
                        Delete
                      </button>
                    </div>
                    <span className="fb-book__folio">— {index + 1} —</span>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="fb-book__spine" aria-hidden="true" />

        <form
          data-turn={turn}
          key={editingId ?? `blank-${blank}`}
          className="fb-book__page fb-book__page--right"
          onSubmit={save}
        >
          <h2>{editingId ? "Continue writing" : "A moment to remember"}</h2>
          <label>
            Title
            <input
              required
              maxLength={80}
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
            />
          </label>
          <label>
            Entry
            <textarea
              required
              maxLength={5000}
              rows={8}
              value={form.content}
              onChange={(event) =>
                setForm({ ...form, content: event.target.value })
              }
            />
          </label>
          <label>
            Save state
            <select
              value={form.status}
              onChange={(event) =>
                setForm({
                  ...form,
                  status: event.target.value as DiaryEntryInput["status"],
                })
              }
            >
              <option value="draft">Draft</option>
              <option value="saved">Saved privately</option>
            </select>
          </label>
          <p>Both drafts and saved entries are private.</p>
          <div className="fb-book__meta">
            <button type="submit" disabled={busy}>
              {busy ? "Saving…" : editingId ? "Update entry" : "Save privately"}
            </button>
            {editingId && (
              <button type="button" onClick={startNewEntry}>
                Cancel edit
              </button>
            )}
          </div>
          {entries.length > 0 && (
            <div className="fb-book__row">
              <button
                type="button"
                className="fb-book__turn fb-book__turn--back"
                aria-label="Previous entry"
                disabled={busy || at <= 0}
                onClick={() => leaf(at - 1)}
              />
              <span>
                {at < 0 ? "New page" : `Page ${at + 1} of ${entries.length}`}
              </span>
              <button
                type="button"
                className="fb-book__turn"
                aria-label="Next entry"
                disabled={busy || at >= entries.length - 1}
                onClick={() => leaf(at + 1)}
              />
            </div>
          )}
        </form>
      </div>
      <p className="fb-keep__credit">
        Book art (recoloured):{" "}
        <a
          href="https://crusenho.itch.io/complete-ui-book-styles-pack"
          target="_blank"
          rel="noreferrer"
        >
          Travel Book Lite by Crusenho
        </a>
      </p>
    </section>
  );
}
