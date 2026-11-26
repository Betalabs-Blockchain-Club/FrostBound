/// <reference types="node" />
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, IconButton } from "./Button.js";
import { Badge, ResourcePill, TextField } from "./Inputs.js";
import { EmptyState, ErrorState, LoadingState } from "./States.js";
import { Card, Panel } from "./Surfaces.js";

const html = (element: React.ReactElement) => renderToStaticMarkup(element);

describe("Button", () => {
  it("defaults to a non-submitting primary button", () => {
    const markup = html(<Button>Go</Button>);
    expect(markup).toContain('type="button"');
    expect(markup).toContain("fb-button--primary");
  });

  it("supports the disabled state", () => {
    expect(html(<Button disabled>Go</Button>)).toMatch(/disabled=""/);
  });

  it("is busy and disabled while loading", () => {
    const markup = html(<Button loading>Save</Button>);
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toMatch(/disabled=""/);
    expect(markup).toContain("fb-spinner");
  });

  it("gives icon-only buttons an accessible name", () => {
    const markup = html(<IconButton label="Close" icon="×" />);
    expect(markup).toContain('aria-label="Close"');
    expect(markup).toContain('aria-hidden="true"');
  });
});

describe("TextField", () => {
  it("links the label and hint to the input", () => {
    const markup = html(<TextField label="Name" hint="Shown to others" />);
    const id = /<input[^>]*id="([^"]+)"/.exec(markup)?.[1];
    expect(id).toBeTruthy();
    expect(markup).toContain(`for="${id}"`);
    expect(markup).toContain(`aria-describedby="${id}-message"`);
    expect(markup).not.toContain("aria-invalid");
  });

  it("marks errors as invalid and announces them", () => {
    const markup = html(
      <TextField label="Name" hint="hint" error="Too short" />,
    );
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Too short");
    expect(markup).not.toContain(">hint<");
  });

  it("supports the disabled state", () => {
    expect(html(<TextField label="Name" disabled />)).toMatch(/disabled=""/);
  });
});

describe("display components", () => {
  it("renders badge tones", () => {
    expect(html(<Badge tone="danger">Sold out</Badge>)).toContain(
      "fb-badge--danger",
    );
  });

  it("labels resource pills for screen readers", () => {
    const markup = html(
      <ResourcePill icon="❄️" label="Snowflakes" value={1250} />,
    );
    expect(markup).toContain("Snowflakes");
    expect(markup).toContain("1,250");
  });

  it("labels cards and panels by their titles", () => {
    for (const markup of [
      html(<Card title="Lantern">Body</Card>),
      html(<Panel title="Wishing Well">Body</Panel>),
    ]) {
      const labelledBy = /aria-labelledby="([^"]+)"/.exec(markup)?.[1];
      expect(markup).toContain(`id="${labelledBy}"`);
    }
  });

  it("shows a close button only when a panel can close", () => {
    expect(html(<Panel title="A" />)).not.toContain("Close");
    expect(html(<Panel title="A" onClose={() => {}} />)).toContain(
      'aria-label="Close"',
    );
  });
});

describe("states", () => {
  it("announces loading and errors", () => {
    expect(html(<LoadingState />)).toContain('role="status"');
    expect(html(<ErrorState message="Oops" />)).toContain('role="alert"');
  });

  it("offers retry only when a handler is given", () => {
    expect(html(<ErrorState message="Oops" />)).not.toContain("Try again");
    expect(html(<ErrorState message="Oops" onRetry={() => {}} />)).toContain(
      "Try again",
    );
  });

  it("renders an empty state's action", () => {
    expect(
      html(<EmptyState title="Nothing" action={<Button>Add</Button>} />),
    ).toContain("Add");
  });
});

describe("design tokens", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");
  const tokensCss = read("../../styles/tokens.css");
  const uiCss = read("./ui.css");

  it("covers colour, typography, spacing, borders and shadows", () => {
    for (const prefix of [
      "--fb-color-",
      "--fb-font-",
      "--fb-text-",
      "--fb-space-",
      "--fb-border-",
      "--fb-radius-",
      "--fb-shadow-",
    ])
      expect(tokensCss).toContain(prefix);
  });

  it("keeps component styles free of hard-coded colours and pixel sizes", () => {
    const withoutComments = uiCss.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(withoutComments).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(withoutComments).not.toMatch(/\brgba?\(/i);
    expect(withoutComments).not.toMatch(/\b(?!1px\b)\d+px\b/); // 1px allowed for visually-hidden
  });

  it("only references tokens that exist", () => {
    const defined = new Set(
      [...tokensCss.matchAll(/(--fb-[a-z0-9-]+)\s*:/g)].map((m) => m[1]),
    );
    const used = [...uiCss.matchAll(/var\((--fb-[a-z0-9-]+)\)/g)].map(
      (m) => m[1],
    );
    expect(used.filter((token) => !defined.has(token))).toEqual([]);
  });

  describe("contrast (WCAG AA, 4.5:1 for text)", () => {
    const palette = new Map(
      [...tokensCss.matchAll(/(--fb-[a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)].map(
        (m) => [m[1]!, m[2]!],
      ),
    );
    const semantic = new Map(
      [
        ...tokensCss.matchAll(
          /(--fb-[a-z0-9-]+):\s*var\((--fb-[a-z0-9-]+)\);/g,
        ),
      ].map((m) => [m[1]!, m[2]!]),
    );
    const resolve = (token: string): string => {
      const hex = palette.get(token) ?? palette.get(semantic.get(token) ?? "");
      if (!hex) throw new Error(`No hex value for ${token}`);
      return hex;
    };
    const luminance = (hex: string) => {
      const channels = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return (
        0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
      );
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(resolve(a)), luminance(resolve(b))].sort(
        (x, y) => y - x,
      );
      return (hi! + 0.05) / (lo! + 0.05);
    };

    it.each([
      ["--fb-color-text", "--fb-color-bg"],
      ["--fb-color-text", "--fb-color-surface-raised"],
      ["--fb-color-text-muted", "--fb-color-bg"],
      ["--fb-color-text-muted", "--fb-color-surface-raised"],
      ["--fb-color-text-subtle", "--fb-color-surface-sunken"],
      ["--fb-color-on-accent", "--fb-color-accent"],
      ["--fb-color-heading", "--fb-color-bg"],
      ["--fb-color-success", "--fb-color-success-bg"],
      ["--fb-color-danger", "--fb-color-danger-bg"],
      ["--fb-color-danger", "--fb-color-surface-raised"],
    ])("%s on %s", (fg, bg) => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
  });
});
