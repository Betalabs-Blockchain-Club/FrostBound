import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CROSSFADE,
  PLAYLISTS,
  STAGE_FADE,
  TRACKS,
  createMusic,
  type MusicHost,
  type MusicStage,
} from "./music.js";

function harness(saved?: string) {
  const store = new Map<string, string>(
    saved ? [["frostbound.music.v1", saved]] : [],
  );
  const elements: ReturnType<typeof element>[] = [];
  const gains: { value: number; target: number }[] = [];

  function element() {
    const handlers = new Map<string, () => void>();
    const audio = {
      src: "",
      preload: "",
      currentTime: 0,
      duration: 100,
      paused: true,
      plays: 0,
      play: vi.fn(async () => {
        audio.paused = false;
        audio.plays += 1;
      }),
      pause: vi.fn(() => {
        audio.paused = true;
      }),
      addEventListener: (type: string, run: () => void) =>
        handlers.set(type, run),
      emit: (type: string) => handlers.get(type)?.(),
    };
    return audio;
  }
  const gain = () => {
    const state = { value: 1, target: 0 };
    gains.push(state);
    const param = {
      get value() {
        return state.value;
      },
      set value(next: number) {
        state.value = next;
      },
      cancelScheduledValues: () => {},
      setValueAtTime: () => {},
      linearRampToValueAtTime: (v: number) => (state.value = v),
      setTargetAtTime: (v: number) => (state.target = v),
    };
    return { gain: param, connect: () => {} };
  };
  const context = {
    currentTime: 0,
    destination: {},
    createGain: gain,
    createMediaElementSource: () => ({ connect: () => {} }),
    resume: vi.fn(async () => {}),
    suspend: vi.fn(async () => {}),
  };
  const createContext = vi.fn(() => context as unknown as AudioContext);
  const host: MusicHost = {
    createContext,
    createElement: () => {
      const audio = element();
      elements.push(audio);
      return audio as unknown as HTMLAudioElement;
    },
    storage: () =>
      ({
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      }) as unknown as Storage,
  };
  return {
    music: createMusic(host),
    elements,
    createContext,
    store,
    /** The master volume being faded to. */
    loudness: () => gains[0]!.target,
  };
}

/** The file of the nth piece in a stage's list. */
const fileOf = (stage: MusicStage, n: number) =>
  TRACKS[PLAYLISTS[stage][n]!]!.file;
const interact = () => window.dispatchEvent(new Event("pointerdown"));
const playing = (h: ReturnType<typeof harness>) =>
  h.elements.filter((e) => !e.paused);

describe("background music", () => {
  const entered: ReturnType<typeof harness>["music"][] = [];
  const open = (saved?: string) => {
    const h = harness(saved);
    entered.push(h.music);
    return h;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), { hidden: false }),
    );
  });
  afterEach(() => {
    entered.splice(0).forEach((m) => m.leave());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for the first interaction, then plays one piece", async () => {
    const h = open();
    h.music.enter();
    expect(h.createContext).not.toHaveBeenCalled();
    interact();
    await vi.runAllTimersAsync();
    expect(playing(h)).toHaveLength(1);
    expect(playing(h)[0]!.src).toContain(fileOf(1, 0));
    expect(h.loudness()).toBeCloseTo(0.36);
  });

  it("never starts a second copy or restarts on coming back", async () => {
    const h = open();
    h.music.enter();
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    const [first] = h.elements;
    first!.currentTime = 40;
    h.music.leave();
    h.music.enter();
    interact();
    interact();
    await vi.runAllTimersAsync();
    expect(h.createContext).toHaveBeenCalledTimes(1);
    expect(h.elements).toHaveLength(2);
    expect(playing(h)).toEqual([first]);
    expect(first!.currentTime).toBe(40);
  });

  it("overlaps each piece with the next, round and round", async () => {
    const h = open();
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    const list = PLAYLISTS[1];
    let deck = 0;
    for (let at = 1; at <= list.length; at++) {
      const from = h.elements[deck]!;
      from.currentTime = from.duration - CROSSFADE;
      from.emit("timeupdate");
      deck = 1 - deck;
      expect(h.elements[deck]!.src).toContain(
        TRACKS[list[at % list.length]!]!.file,
      );
      expect(h.elements[deck]!.paused).toBe(false);
    }
  });

  it("gives every stage its own pieces, each belonging to that stage", () => {
    const seen = new Set<number>();
    for (const stage of [1, 2, 3, 4] as MusicStage[]) {
      expect(PLAYLISTS[stage].length).toBeGreaterThanOrEqual(3);
      for (const index of PLAYLISTS[stage]) {
        expect(TRACKS[index]!.stage).toBe(stage);
        expect(seen.has(index)).toBe(false);
        seen.add(index);
      }
    }
    expect(seen.size).toBe(TRACKS.length);
  });

  it("starts on the stage the village is in, and remembers it", async () => {
    const h = open();
    h.music.setStage(3);
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    expect(playing(h)).toHaveLength(1);
    expect(playing(h)[0]!.src).toContain(fileOf(3, 0));
    expect(h.store.get("frostbound.music.stage")).toBe("3");
  });

  it("crossfades into a new stage, with one piece left afterwards", async () => {
    const h = open();
    h.music.setStage(1);
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    const before = playing(h)[0]!;
    h.music.setStage(2);
    // Both are playing while the old one fades away.
    expect(playing(h)).toHaveLength(2);
    const [old, fresh] = [before, playing(h).find((e) => e !== before)!];
    expect(fresh.src).toContain(fileOf(2, 0));
    expect(old.paused).toBe(false);
    await vi.advanceTimersByTimeAsync(STAGE_FADE * 1000 + 500);
    expect(playing(h)).toEqual([fresh]);
    // The new stage then carries on through its own list.
    fresh.currentTime = fresh.duration - CROSSFADE;
    fresh.emit("timeupdate");
    const next = playing(h).find((e) => e !== fresh)!;
    expect(next.src).toContain(fileOf(2, 1));
  });

  it("lets a quick second change wait for the fade, then follow it", async () => {
    const h = open();
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    h.music.setStage(2);
    h.music.setStage(3);
    expect(playing(h)).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(STAGE_FADE * 1000 + 200);
    // The second change starts now, under the first piece of stage 2.
    expect(playing(h).some((e) => e.src.includes(fileOf(3, 0)))).toBe(true);
    await vi.advanceTimersByTimeAsync(STAGE_FADE * 1000 + 500);
    expect(playing(h)).toHaveLength(1);
    expect(playing(h)[0]!.src).toContain(fileOf(3, 0));
  });

  it("changes stage silently while off, and stays off", async () => {
    const h = open('{"on":false,"volume":0.8}');
    h.music.enter();
    interact();
    h.music.setStage(4);
    await vi.runAllTimersAsync();
    expect(h.createContext).not.toHaveBeenCalled();
    h.music.setOn(true);
    await vi.runAllTimersAsync();
    expect(playing(h)[0]!.src).toContain(fileOf(4, 0));
  });

  it("is softer in a focused place and remembers the player's choice", async () => {
    const h = open();
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    h.music.setQuiet(true);
    expect(h.loudness()).toBeCloseTo(0.36 * 0.45);
    h.music.setQuiet(false);
    h.music.setVolume(0.5);
    expect(h.loudness()).toBeCloseTo(0.25);
    h.music.setOn(false);
    await vi.runAllTimersAsync();
    expect(playing(h)).toHaveLength(0);
    expect(JSON.parse(h.store.get("frostbound.music.v1")!)).toEqual({
      on: false,
      volume: 0.5,
    });
  });

  it("stays silent for a player who switched it off", async () => {
    const h = open('{"on":false,"volume":0.8}');
    h.music.enter();
    interact();
    await vi.runAllTimersAsync();
    expect(h.createContext).not.toHaveBeenCalled();
  });
});
