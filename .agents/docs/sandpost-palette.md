# Sandpost palette (before `@north-foundry/ui`)

Record of the shadcn-vue "neutral" theme the application used before it adopted
`@north-foundry/ui`. **Nothing imports these values.** They are kept so the look can be
ported to the shared library as a theme of its own. Git keeps the original in
`apps/frontend/src/style.css` at commit `d96542d`.

The library's `sandpost` theme does not come from these values: it follows the icon and the landing page.

## Character

- Neutral greys without a hue; the primary action is near-black on light and near-white on dark.
- The only hues are `destructive`, `success`, `warning`, query syntax and the dark `sidebar-primary`.
- Fonts: Geist Variable for the interface, Geist Mono Variable for code; 14px body text.
- Radius: 10px base (`sm` 6px, `md` 8px, `lg` 10px, `xl` 14px). Badges are fully rounded.
- Controls: 32px default, 28px `sm`, 24px `xs`, 36px `lg`.
- Overlays: 10% black with a slight blur; popovers use a 1px ring of 10% foreground.
- Destructive buttons and badges are tinted (10% light, 20% dark), not solid.

## Light

```css
  color-scheme: light;
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.97 0 0);
  --secondary-foreground: oklch(0.205 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.556 0 0);
  --accent: oklch(0.97 0 0);
  --accent-foreground: oklch(0.205 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --success: oklch(0.627 0.17 149.2);
  --warning: oklch(0.769 0.165 70.08);
  --border: oklch(0.922 0 0);
  --input: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --chart-1: oklch(0.87 0 0);
  --chart-2: oklch(0.556 0 0);
  --chart-3: oklch(0.439 0 0);
  --chart-4: oklch(0.371 0 0);
  --chart-5: oklch(0.269 0 0);
  --radius: 0.625rem;
  --sidebar: oklch(0.985 0 0);
  --sidebar-foreground: oklch(0.145 0 0);
  --sidebar-primary: oklch(0.205 0 0);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.935 0 0);
  --sidebar-accent-foreground: oklch(0.205 0 0);
  --sidebar-border: oklch(0.922 0 0);
  --sidebar-ring: oklch(0.708 0 0);
  --syntax-field: oklch(0.5 0.13 250);
  --syntax-operator: oklch(0.52 0.15 25);
  --syntax-keyword: oklch(0.5 0.14 300);
  --syntax-string: oklch(0.5 0.12 150);
  --syntax-number: oklch(0.55 0.13 60);
```

## Dark

```css
  color-scheme: dark;
  --background: oklch(0.145 0 0);
  --foreground: oklch(0.985 0 0);
  --card: oklch(0.205 0 0);
  --card-foreground: oklch(0.985 0 0);
  --popover: oklch(0.205 0 0);
  --popover-foreground: oklch(0.985 0 0);
  --primary: oklch(0.922 0 0);
  --primary-foreground: oklch(0.205 0 0);
  --secondary: oklch(0.269 0 0);
  --secondary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.269 0 0);
  --muted-foreground: oklch(0.708 0 0);
  --accent: oklch(0.269 0 0);
  --accent-foreground: oklch(0.985 0 0);
  --destructive: oklch(0.704 0.191 22.216);
  --success: oklch(0.723 0.192 149.58);
  --warning: oklch(0.828 0.189 84.43);
  --border: oklch(1 0 0 / 10%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.556 0 0);
  --chart-1: oklch(0.87 0 0);
  --chart-2: oklch(0.556 0 0);
  --chart-3: oklch(0.439 0 0);
  --chart-4: oklch(0.371 0 0);
  --chart-5: oklch(0.269 0 0);
  --sidebar: oklch(0.205 0 0);
  --sidebar-foreground: oklch(0.985 0 0);
  --sidebar-primary: oklch(0.488 0.243 264.376);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.269 0 0);
  --sidebar-accent-foreground: oklch(0.985 0 0);
  --sidebar-border: oklch(1 0 0 / 10%);
  --sidebar-ring: oklch(0.556 0 0);
  --syntax-field: oklch(0.75 0.11 250);
  --syntax-operator: oklch(0.74 0.13 25);
  --syntax-keyword: oklch(0.76 0.12 300);
  --syntax-string: oklch(0.77 0.12 150);
  --syntax-number: oklch(0.8 0.12 75);
```

## Porting to `@north-foundry/web-ui`

The library names a theme with `data-theme="<name>"` on `<html>` and its schemes with
`.paper` (light) and `.dark`. In a theme file:

- the light values go under `[data-theme='sandpost'].paper` and `[data-theme='sandpost'] .paper`, the dark
  values under `[data-theme='sandpost']` and its `.dark` descendants;
- each colour becomes a `--nf-*` primitive first, because theme files may only refer to primitives;
- a primitive only this theme reads is declared at the top of its file;
- tokens with the same name map one to one: `background`, `foreground`, `card`, `popover`, `primary`,
  `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring` and their foregrounds;
- the library also needs values this palette never had: `destructive-foreground`, `faint-foreground`,
  `rule`, `rule-strong`, `signal`, `signal-soft`, `link`, `link-decoration`, `selection`,
  `annotation`, `scrim`, `float-shadow`, `code-*` and `tone-*`;
- `success` and `warning` exist in the library, `sidebar-*` and `chart-*` have no counterpart there, and
  `syntax-*` stays in Sandpost's `src/style.css`.
