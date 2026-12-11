import { useEffect, useState, type FormEvent } from "react";
import type { DiaryEntry, DiaryEntryInput } from "@frostbound/contracts";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/index.js";
import type { PlayerSpacesApi } from "./api.js";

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

  if (error && entries === null)
    return <ErrorState message={error} onRetry={() => void load()} />;
  if (entries === null)
    return <LoadingState label="Opening your private diary…" />;

  return (
    <section className="fb-page" aria-labelledby="diary-title">
      <header className="fb-page-header">
        <div>
          <p className="fb-eyebrow">
            Private · off-chain · never auto-published
          </p>
          <h1 id="diary-title" className="fb-page-title">
            Your Diary
          </h1>
          <p className="fb-page-description">
            Only you can read or change these entries. Drafts and saved entries
            stay in your private diary unless you choose to copy something
            elsewhere yourself.
          </p>
        </div>
      </header>

      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      <div className="fb-diary-layout">
        <section
          className="fb-diary-entries"
          aria-labelledby="diary-entries-title"
        >
          <div className="fb-section-heading">
            <h2 id="diary-entries-title" className="fb-section-title">
              Your entries
            </h2>
            <button type="button" className="secondary" onClick={startNewEntry}>
              New entry
            </button>
          </div>
          {entries.length === 0 ? (
            <EmptyState
              title="Your diary is waiting"
              message="Write a private note about your time in the village."
              icon="📖"
            />
          ) : (
            <ul className="fb-diary-list">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <article>
                    <div className="fb-section-heading">
                      <div>
                        <h3>{entry.title}</h3>
                        <span className="fb-badge">
                          {entry.status === "draft"
                            ? "Draft"
                            : "Saved privately"}
                        </span>
                      </div>
                      <time dateTime={entry.updatedAt}>
                        {new Date(entry.updatedAt).toLocaleDateString()}
                      </time>
                    </div>
                    <p className="fb-diary-excerpt">{entry.content}</p>
                    <div className="fb-actions">
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => edit(entry)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => void remove(entry)}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>

        <form className="fb-private-form" onSubmit={save}>
          <p className="fb-eyebrow">{editingId ? "Edit entry" : "New entry"}</p>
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
          <p className="hint">Both drafts and saved entries are private.</p>
          <div className="fb-actions">
            <button type="submit" disabled={busy}>
              {busy ? "Saving…" : editingId ? "Update entry" : "Save privately"}
            </button>
            {editingId && (
              <button
                type="button"
                className="secondary"
                onClick={startNewEntry}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
