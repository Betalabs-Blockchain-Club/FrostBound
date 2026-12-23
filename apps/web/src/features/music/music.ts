/**
 * The village's background music: one player for the whole app, so that moving
 * between scenes neither restarts it nor starts a second copy.
 */

const BASE = `${import.meta.env.BASE_URL}assets/audio/christmas/`;

export type MusicStage = 1 | 2 | 3 | 4;

/**
 * Every piece, with the village stage it belongs to. Each stage has its own
 * playlist that plays round and round, and the tempo and the weight of the
 * arrangement grow with the village: soft bells, lively strings, sleigh bells
 * and drums, then a full orchestra.
 */
export const TRACKS = [
  // 1 Dormant: gentle and cheerful, light bells and playful tunes.
  { file: "frost-waltz.mp3", title: "Frost Waltz", stage: 1 },
  { file: "oh-christmas-tree.mp3", title: "Oh, Christmas Tree", stage: 1 },
  { file: "winter-chimes.mp3", title: "Winter Chimes", stage: 1 },
  // 2 Awakening: livelier, with an upbeat rhythm.
  { file: "jingle-bells-bright.mp3", title: "Jingle Bells", stage: 2 },
  { file: "nouvelle-noel.mp3", title: "Nouvelle Noel", stage: 2 },
  {
    file: "frost-waltz-alternate.mp3",
    title: "Frost Waltz (Alternate)",
    stage: 2,
  },
  // 3 Festive: sleigh bells, joyful tunes and stronger percussion.
  { file: "deck-the-halls.mp3", title: "Deck the Halls B", stage: 3 },
  { file: "christmas-rap.mp3", title: "Christmas Rap", stage: 3 },
  { file: "jingle-bells.mp3", title: "Jingle Bells", stage: 3 },
  { file: "up-on-a-housetop.mp3", title: "Up on a Housetop", stage: 3 },
  // 4 Grand Celebration: orchestral layers, festive bells, uplifting tunes.
  {
    file: "we-wish-you-a-merry-christmas.mp3",
    title: "We Wish You a Merry Christmas",
    stage: 4,
  },
  {
    file: "dance-of-the-sugar-plum-fairies.mp3",
    title: "Dance of the Sugar Plum Fairies",
    stage: 4,
  },
  { file: "divertimento-k131.mp3", title: "Divertimento K131", stage: 4 },
] as const;

/** Indexes into TRACKS, in playing order, for each stage. */
export const PLAYLISTS: Record<MusicStage, readonly number[]> = {
  1: [0, 1, 2],
  2: [3, 4, 5],
  3: [6, 7, 8, 9],
  4: [10, 11, 12],
};

/**
 * Seconds one piece overlaps the next. Each file fades itself out, so the next
 * one simply starts underneath that and there is never a gap.
 */
export const CROSSFADE = 4;
/** How much quieter it gets inside a focused environment. */
const QUIET = 0.45;
const STORAGE_KEY = "frostbound.music.v1";
const STAGE_KEY = "frostbound.music.stage";
/** Seconds the old stage's music and the new one overlap. */
export const STAGE_FADE = 3;
const GESTURES = ["pointerdown", "keydown", "touchend"] as const;

export interface MusicState {
  on: boolean;
  /** 0..1, as shown on the slider. */
  volume: number;
}

export interface MusicHost {
  createContext: () => AudioContext;
  createElement: () => HTMLAudioElement;
  storage: () => Storage | null;
}

const browser: MusicHost = {
  createContext: () => new AudioContext(),
  createElement: () => new Audio(),
  storage: () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  },
};

interface Deck {
  element: HTMLAudioElement;
  /** Index into TRACKS, or -1. */
  track: number;
  gain: GainNode;
}

export function createMusic(host: MusicHost = browser) {
  const read = (): MusicState => {
    try {
      const saved = JSON.parse(
        host.storage()?.getItem(STORAGE_KEY) ?? "null",
      ) as Partial<MusicState> | null;
      return {
        on: saved?.on !== false,
        volume:
          typeof saved?.volume === "number"
            ? Math.min(1, Math.max(0, saved.volume))
            : 0.6,
      };
    } catch {
      return { on: true, volume: 0.6 };
    }
  };

  let state = read();
  const listeners = new Set<() => void>();
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let decks: [Deck, Deck] | null = null;
  let current = 0;
  let present = false;
  let quiet = false;
  const savedStage = Number(host.storage()?.getItem(STAGE_KEY));
  let stage: MusicStage = [1, 2, 3, 4].includes(savedStage)
    ? (savedStage as MusicStage)
    : 1;
  /** Position, in the playlist, of the piece on the current deck. */
  let position = 0;
  let changing: ReturnType<typeof setTimeout> | undefined;
  let queued: MusicStage | null = null;
  let pausing: ReturnType<typeof setTimeout> | undefined;

  /** Loudness follows the ear: the square of the slider. */
  const level = () =>
    present && state.on ? state.volume ** 2 * (quiet ? QUIET : 1) : 0;

  const fade = (seconds: number) => {
    if (!context || !master) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(level(), context.currentTime, seconds / 3);
  };

  const load = (deck: Deck, track: number) => {
    if (deck.track === track) return;
    deck.track = track;
    deck.element.src = BASE + TRACKS[track]!.file;
  };

  const build = () => {
    context = host.createContext();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    decks = [0, 1].map(() => {
      const element = host.createElement();
      element.preload = "auto";
      const gain = context!.createGain();
      gain.gain.value = 1;
      gain.connect(master!);
      context!.createMediaElementSource(element).connect(gain);
      const deck: Deck = { element, track: -1, gain };
      element.addEventListener("timeupdate", () => progress(deck));
      element.addEventListener("ended", () => advance(deck));
      return deck;
    }) as [Deck, Deck];
  };

  const list = () => PLAYLISTS[stage];
  const trackAt = (at: number) => list()[at % list().length]!;

  /** Both decks back to full: only a stage change ever fades one down. */
  const levelDecks = () => {
    if (!context || !decks) return;
    for (const deck of decks) {
      deck.gain.gain.cancelScheduledValues(context.currentTime);
      deck.gain.gain.value = 1;
    }
  };

  /** Brings in the next piece over the end of this one. */
  const advance = (from: Deck) => {
    if (!decks || decks[current] !== from) return;
    current = 1 - current;
    position += 1;
    const next = decks[current]!;
    load(next, trackAt(position));
    next.element.currentTime = 0;
    void next.element.play().catch(() => {});
  };

  const progress = (deck: Deck) => {
    if (!decks || decks[current] !== deck) return;
    const left = deck.element.duration - deck.element.currentTime;
    // Fetch the next piece shortly before it is needed, not at the start.
    if (left < 25) load(decks[1 - current]!, trackAt(position + 1));
    if (left <= CROSSFADE) advance(deck);
  };

  /**
   * Moves to another stage's playlist: the new music comes in under the old,
   * which fades away over the same few seconds, so there is never a gap, a
   * jump in loudness or a second piece left playing.
   */
  const changeStage = (to: MusicStage) => {
    stage = to;
    queued = null;
    try {
      host.storage()?.setItem(STAGE_KEY, String(to));
    } catch {
      /* Only the starting playlist for next time is lost. */
    }
    if (!context || !decks || !present || !state.on) {
      // Nothing is playing: the playlist simply starts from its first piece.
      position = 0;
      if (decks) levelDecks();
      return;
    }
    const out = decks[current]!;
    current = 1 - current;
    position = 0;
    const next = decks[current]!;
    load(next, trackAt(0));
    next.element.currentTime = 0;
    const now = context.currentTime;
    next.gain.gain.cancelScheduledValues(now);
    next.gain.gain.value = 0;
    next.gain.gain.linearRampToValueAtTime(1, now + STAGE_FADE);
    out.gain.gain.cancelScheduledValues(now);
    out.gain.gain.setValueAtTime(1, now);
    out.gain.gain.linearRampToValueAtTime(0, now + STAGE_FADE);
    void next.element.play().catch(() => {});
    clearTimeout(changing);
    changing = setTimeout(
      () => {
        changing = undefined;
        out.element.pause();
        levelDecks();
        // A change that came in mid-fade waits its turn.
        if (queued && queued !== stage) changeStage(queued);
      },
      STAGE_FADE * 1000 + 100,
    );
  };

  const unlisten = () => {
    if (typeof window === "undefined") return;
    for (const type of GESTURES) window.removeEventListener(type, start, true);
  };

  /**
   * Begins, or carries on from where it paused. Browsers only allow this once
   * the player has interacted with the page, so it is also called from there.
   */
  const start = () => {
    if (!present || !state.on) return;
    clearTimeout(pausing);
    if (!context) {
      build();
      const [first, second] = decks!;
      load(first, trackAt(position));
      // Touch the second player too: some phones unlock each one separately.
      load(second, trackAt(position + 1));
      void second.element
        .play()
        .then(() => {
          if (decks![current] !== second) second.element.pause();
        })
        .catch(() => {});
    }
    void context!.resume();
    void decks!
      [current]!.element.play()
      .then(unlisten)
      .catch(() => {});
    fade(2.5);
  };

  const stop = () => {
    fade(0.8);
    clearTimeout(pausing);
    pausing = setTimeout(() => {
      decks?.forEach((deck) => deck.element.pause());
    }, 900);
  };

  const visibility = () => {
    if (!context) return;
    if (document.hidden) {
      decks?.forEach((deck) => deck.element.pause());
      void context.suspend();
    } else start();
  };

  const set = (next: MusicState) => {
    state = next;
    try {
      host.storage()?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* A full or blocked store only loses the preference. */
    }
    listeners.forEach((listener) => listener());
  };

  return {
    /** The village is on screen: play, or wait for the first interaction. */
    enter() {
      if (present) return;
      present = true;
      for (const type of GESTURES) window.addEventListener(type, start, true);
      document.addEventListener("visibilitychange", visibility);
      // Signing in was already an interaction, where the browser remembers it.
      if (navigator.userActivation?.hasBeenActive) start();
    },
    /** Signed out, or otherwise gone: fade away but keep the place. */
    leave() {
      present = false;
      unlisten();
      document.removeEventListener("visibilitychange", visibility);
      stop();
    },
    setOn(on: boolean) {
      set({ ...state, on });
      if (on) start();
      else stop();
    },
    setVolume(volume: number) {
      set({ ...state, volume: Math.min(1, Math.max(0, volume)) });
      fade(0.2);
    },
    /** The village's stage: each has its own music, and a change crossfades. */
    setStage(next: MusicStage) {
      if (changing) {
        queued = next === stage ? null : next;
        return;
      }
      if (next !== stage) changeStage(next);
    },
    setQuiet(next: boolean) {
      quiet = next;
      fade(1.8);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => state,
  };
}

export const music = createMusic();
