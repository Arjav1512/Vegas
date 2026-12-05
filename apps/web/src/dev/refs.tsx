// Reference images from docs/design-system/reference/, for side-by-side comparison in the gallery (dev only).
import { useEffect, useState } from "react";

const REFS = import.meta.glob("../../../../docs/design-system/reference/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const SPECS = import.meta.glob("../../../../docs/design-system/components/*.md", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;

/** Frame sizes: boards and screens (desktop 1440x900, wide 1920x1080, phone 390x844). */
const BOARD_SIZES: Record<string, [number, number]> = { SystemComponents: [1440, 1874], SystemFoundations: [1440, 3268] };

export function refUrl(name: string): string | undefined {
  return REFS[`../../../../docs/design-system/reference/${name}.png`];
}

function frameSize(name: string): [number, number] {
  if (BOARD_SIZES[name]) return BOARD_SIZES[name]!;
  if (name.endsWith("Phone")) return [390, 844];
  if (name === "P10HandLogOnDesktop" || name === "P11cChatDockedDesktop") return [1920, 1080];
  return [1440, 900];
}

export interface RefSpec {
  /** Reference PNG name without extension, e.g. "SystemComponents" or "P2SettingsGameDesktop". */
  readonly file: string;
  /** Crop rectangle in frame pixels [x, y, w, h]; whole frame when absent. */
  readonly crop?: readonly [number, number, number, number] | undefined;
  readonly caption?: string | undefined;
}

/** A crop of a reference PNG scaled to fit `maxWidth`, linking to the full image. */
export function RefImage({ spec, maxWidth = 560 }: { readonly spec: RefSpec; readonly maxWidth?: number }) {
  const url = refUrl(spec.file);
  if (!url) return <p className="g-missing">Missing reference: {spec.file}.png</p>;
  const [fw, fh] = frameSize(spec.file);
  const [x, y, w, h] = spec.crop ?? [0, 0, fw, fh];
  const scale = Math.min(1, maxWidth / w);
  return (
    <figure className="g-ref">
      <a href={url} target="_blank" rel="noreferrer" title="Open the full reference image">
        <div
          className="g-ref__img"
          style={{
            width: w * scale,
            height: h * scale,
            backgroundImage: `url("${url}")`,
            backgroundSize: `${fw * scale}px ${fh * scale}px`,
            backgroundPosition: `${-x * scale}px ${-y * scale}px`,
          }}
          role="img"
          aria-label={`Reference ${spec.file}${spec.caption ? `: ${spec.caption}` : ""}`}
        />
      </a>
      <figcaption>
        <code>reference/{spec.file}.png</code>
        {spec.crop ? ` · crop ${x},${y} ${w}×${h}` : ""}
        {spec.caption ? ` · ${spec.caption}` : ""}
      </figcaption>
    </figure>
  );
}

/** The component's spec file, collapsible, read straight from docs/design-system/components/. */
export function SpecText({ file }: { readonly file: string }) {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const loader = SPECS[`../../../../docs/design-system/components/${file}`];
  useEffect(() => {
    if (open && text === null && loader) void loader().then(setText);
  }, [open, text, loader]);
  if (!loader) return <span className="g-missing">No spec file {file}</span>;
  return (
    <details className="g-spec" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        Spec: <code>docs/design-system/components/{file}</code>
      </summary>
      <pre>{text ?? "Loading…"}</pre>
    </details>
  );
}
