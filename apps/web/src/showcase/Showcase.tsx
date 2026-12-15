import { useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Panel,
  ResourcePill,
  TextField,
} from "../components/ui/index.js";
import "./showcase.css";

const COLOR_TOKENS = [
  ["--fb-color-bg", "Background"],
  ["--fb-color-surface-raised", "Surface raised"],
  ["--fb-color-surface-sunken", "Surface sunken"],
  ["--fb-color-text", "Text"],
  ["--fb-color-text-muted", "Text muted"],
  ["--fb-color-accent", "Accent (amber)"],
  ["--fb-color-success", "Success (pine)"],
  ["--fb-color-danger", "Danger (brick)"],
  ["--fb-color-warning", "Warning"],
  ["--fb-color-border", "Border"],
] as const;

const TYPE_TOKENS = [
  "--fb-text-3xl",
  "--fb-text-2xl",
  "--fb-text-xl",
  "--fb-text-lg",
  "--fb-text-md",
  "--fb-text-sm",
  "--fb-text-xs",
] as const;

const SPACE_TOKENS = [1, 2, 3, 4, 6, 8, 12] as const;

const SHADOW_TOKENS = [
  "--fb-shadow-sm",
  "--fb-shadow-md",
  "--fb-shadow-lg",
  "--fb-glow-accent",
] as const;

function Section(props: { title: string; children: ReactNode }) {
  return (
    <section className="showcase-section">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="showcase-row">{children}</div>;
}

/**
 * Component showcase for the design system (FB-04). Available at /showcase
 * in development, or in a build with VITE_ENABLE_SHOWCASE=true.
 */
export function Showcase() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("ab");

  return (
    <div className="showcase">
      <header>
        <p className="showcase-eyebrow">FROSTBOUND design system</p>
        <h1>Component showcase</h1>
        <p>
          Tokens live in <code>src/styles/tokens.css</code>; components in{" "}
          <code>src/components/ui</code>. Press <kbd>Tab</kbd> to see focus
          states.
        </p>
      </header>

      <Section title="Colour">
        <div className="showcase-swatches">
          {COLOR_TOKENS.map(([token, label]) => (
            <figure key={token} className="showcase-swatch">
              <span style={{ background: `var(${token})` }} />
              <figcaption>
                {label}
                <code>{token}</code>
              </figcaption>
            </figure>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        {TYPE_TOKENS.map((token) => (
          <p key={token} style={{ fontSize: `var(${token})`, margin: 0 }}>
            Snow falls on the village <code>{token}</code>
          </p>
        ))}
      </Section>

      <Section title="Spacing, radii and shadows">
        <div className="showcase-spacing">
          {SPACE_TOKENS.map((step) => (
            <div key={step}>
              <span style={{ width: `var(--fb-space-${step})` }} />
              <code>--fb-space-{step}</code>
            </div>
          ))}
        </div>
        <Row>
          {SHADOW_TOKENS.map((token) => (
            <div
              key={token}
              className="showcase-shadow"
              style={{ boxShadow: `var(${token})` }}
            >
              <code>{token}</code>
            </div>
          ))}
        </Row>
      </Section>

      <Section title="Buttons">
        <Row>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button size="sm">Small</Button>
          <Button icon="🎁">With icon</Button>
        </Row>
        <Row>
          <Button disabled>Disabled</Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
          <Button
            loading={loading}
            onClick={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1500);
            }}
          >
            {loading ? "Saving…" : "Click to load"}
          </Button>
          <IconButton label="Settings" icon="⚙️" />
          <IconButton label="Disabled settings" icon="⚙️" disabled />
        </Row>
      </Section>

      <Section title="Inputs">
        <div className="showcase-grid">
          <TextField
            label="Display name"
            hint="3–20 letters, numbers or spaces."
            placeholder="Snowfall"
          />
          <TextField
            label="Display name (invalid)"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={
              name.trim().length < 3 ? "Use at least 3 characters" : undefined
            }
          />
          <TextField label="Disabled" value="Locked" disabled readOnly />
        </div>
      </Section>

      <Section title="Badges and resources">
        <Row>
          <Badge>Neutral</Badge>
          <Badge tone="accent">New</Badge>
          <Badge tone="success">Completed</Badge>
          <Badge tone="warning">Ends soon</Badge>
          <Badge tone="danger">Sold out</Badge>
        </Row>
        <Row>
          <ResourcePill icon="❄️" label="Snowflakes" value={12} />
          <ResourcePill icon="❄️" label="Snowflakes" value={3} />
          <ResourcePill icon="❄️" label="Snowflakes" value={1250} />
        </Row>
      </Section>

      <Section title="Cards">
        <div className="showcase-grid">
          <Card
            title="Golden lantern"
            footer={
              <>
                <Badge tone="accent">Market</Badge>
                <Button size="sm">View</Button>
              </>
            }
          >
            Lights up your cottage window on long winter nights.
          </Card>
          <Card title="Selected wreath" selected>
            A card in its selected state.
          </Card>
        </div>
      </Section>

      <Section title="Panels and dialogs">
        <div className="showcase-grid">
          <Panel
            title="Wishing Well"
            subtitle="Village square"
            onClose={() => undefined}
          >
            <p>Leave a private or public wish for the season.</p>
            <Row>
              <Button>Make a wish</Button>
              <Button variant="secondary">Read wishes</Button>
            </Row>
          </Panel>
          <div>
            <Button onClick={() => setDialogOpen(true)}>Open dialog</Button>
            <Dialog
              open={dialogOpen}
              onClose={() => setDialogOpen(false)}
              title="Leave the village?"
              actions={
                <>
                  <Button
                    variant="secondary"
                    onClick={() => setDialogOpen(false)}
                  >
                    Stay
                  </Button>
                  <Button onClick={() => setDialogOpen(false)}>Sign out</Button>
                </>
              }
            >
              <p>Your progress is saved. You can come back any time.</p>
            </Dialog>
          </div>
        </div>
      </Section>

      <Section title="Loading, empty and error states">
        <div className="showcase-grid">
          <Card>
            <LoadingState label="Gathering snowflakes…" />
          </Card>
          <Card>
            <EmptyState
              icon="📭"
              title="No wishes yet"
              message="Wishes you make at the Wishing Well appear here."
              action={<Button size="sm">Make a wish</Button>}
            />
          </Card>
          <Card>
            <ErrorState
              message="We couldn't reach the village. Check your connection."
              onRetry={() => undefined}
            />
          </Card>
        </div>
      </Section>
    </div>
  );
}
