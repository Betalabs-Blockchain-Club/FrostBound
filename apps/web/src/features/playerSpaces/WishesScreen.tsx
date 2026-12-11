import { useEffect, useState, type FormEvent } from "react";
import type { PublicWish, Wish, WishVisibility } from "@frostbound/contracts";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/index.js";
import type { PlayerSpacesApi } from "./api.js";

const VISIBILITY_DETAILS: Record<WishVisibility, string> = {
  private: "Only you can see this wish.",
  public: "Other village residents can see this wish with your player ID.",
  anonymous_public: "Everyone can see the wish, but your identity is omitted.",
};

export function WishesScreen({ api }: { api: PlayerSpacesApi }) {
  const [publicWishes, setPublicWishes] = useState<PublicWish[] | null>(null);
  const [myWishes, setMyWishes] = useState<Wish[] | null>(null);
  const [content, setContent] = useState("");
  const [visibility, setVisibility] = useState<WishVisibility>("private");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const [publicItems, mine] = await Promise.all([
        api.getPublicWishes(),
        api.getMyWishes(),
      ]);
      setPublicWishes(publicItems);
      setMyWishes(mine);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The Wishing Well is unavailable right now.",
      );
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.submitWish(content, visibility);
      setContent("");
      setNotice("Your wish was saved with the visibility shown above.");
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your wish could not be submitted.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (error && publicWishes === null)
    return <ErrorState message={error} onRetry={() => void load()} />;
  if (publicWishes === null || myWishes === null)
    return <LoadingState label="Approaching the Wishing Well…" />;

  return (
    <section className="fb-page" aria-labelledby="wishes-title">
      <header className="fb-page-header">
        <div>
          <p className="fb-eyebrow">Share only what you choose</p>
          <h1 id="wishes-title" className="fb-page-title">
            Wishing Well
          </h1>
          <p className="fb-page-description">
            Private wishes are visible only to you. Public wishes show your
            player ID; anonymous public wishes never include your identity.
          </p>
        </div>
      </header>

      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="fb-notice">
          {notice}
        </p>
      )}

      <form className="fb-wish-form" onSubmit={submit}>
        <label>
          Your wish
          <textarea
            required
            minLength={3}
            maxLength={280}
            rows={4}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Write a kind wish for this winter…"
          />
        </label>
        <fieldset>
          <legend>Who can see it?</legend>
          {(["private", "public", "anonymous_public"] as const).map(
            (option) => (
              <label key={option} className="fb-visibility-option">
                <input
                  type="radio"
                  name="wish-visibility"
                  value={option}
                  checked={visibility === option}
                  onChange={() => setVisibility(option)}
                />
                <span>
                  <strong>
                    {option === "anonymous_public"
                      ? "Public, anonymous"
                      : option === "public"
                        ? "Public, with my identity"
                        : "Private"}
                  </strong>
                  <small>{VISIBILITY_DETAILS[option]}</small>
                </span>
              </label>
            ),
          )}
        </fieldset>
        <p className="fb-selected-visibility" aria-live="polite">
          Selected: {VISIBILITY_DETAILS[visibility]}
        </p>
        <button type="submit" disabled={busy || content.trim().length < 3}>
          {busy ? "Sending…" : "Leave this wish"}
        </button>
      </form>

      <div className="fb-wishes-grid">
        <section aria-labelledby="public-wishes-title">
          <h2 id="public-wishes-title" className="fb-section-title">
            Public wishes
          </h2>
          {publicWishes.length === 0 ? (
            <EmptyState
              title="The well is quiet"
              message="Public wishes will appear here."
              icon="✨"
            />
          ) : (
            <ul className="fb-wish-list">
              {publicWishes.map((wish) => (
                <li key={wish.id}>
                  <article>
                    <p>{wish.content}</p>
                    <small>
                      {wish.visibility === "anonymous_public"
                        ? "Anonymous"
                        : `From ${wish.author}`}
                    </small>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="my-wishes-title">
          <h2 id="my-wishes-title" className="fb-section-title">
            Your wishes
          </h2>
          {myWishes.length === 0 ? (
            <EmptyState
              title="You haven't wished yet"
              message="Your private and public wishes will be listed here."
            />
          ) : (
            <ul className="fb-wish-list">
              {myWishes.map((wish) => (
                <li key={wish.id}>
                  <article>
                    <p>{wish.content}</p>
                    <span className="fb-badge">
                      {wish.visibility === "anonymous_public"
                        ? "Public · anonymous"
                        : wish.visibility === "public"
                          ? "Public · identified"
                          : "Private"}
                    </span>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
