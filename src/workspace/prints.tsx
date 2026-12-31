import Image from "next/image";
import { prints, type Print } from "../domain/queue";

const width = 1536;
const height = 1024;

export function Artwork({
  name,
  thumbnail = false,
}: {
  name: Print;
  thumbnail?: boolean;
}) {
  const number = prints.indexOf(name) + 1;
  return (
    <Image
      src={`/samples/cabin-${number}.webp`}
      width={width}
      height={height}
      unoptimized
      loading="eager"
      alt={thumbnail ? "" : `Mountain cabin, print ${number}. ${name}`}
    />
  );
}

export function PrintDetail({ selected }: { selected: Print }) {
  return (
    <figure>
      <figcaption>
        Detail <span>{selected}</span>
      </figcaption>
      <div className="detail">
        <Artwork name={selected} thumbnail />
      </div>
      <p>
        {width} × {height} <span>WebP</span>
      </p>
    </figure>
  );
}

type Selection = { selected: Print; select: (name: Print) => void };

export function PrintList({
  selected,
  select,
  sidebar = false,
}: Selection & { sidebar?: boolean }) {
  return (
    <div className={sidebar ? "library" : "prints"}>
      {prints.map((name, index) => (
        <button
          key={name}
          onClick={() => select(name)}
          aria-label={name}
          aria-pressed={selected === name}
        >
          {!sidebar && <Artwork name={name} />}
          <span className="caption">
            <span className="number">{String(index + 1).padStart(2, "0")}</span>
            {name}
            {selected === name && (
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path
                  d="m2 8 4 4 8-8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

const colors = [
  ["Deep blue", "#28465b"],
  ["Turquoise", "#419898"],
  ["Honey", "#ffcf87"],
  ["Vermilion", "#e25931"],
  ["Olive", "#9ca449"],
] as const;

export function Palette({ add }: { add: (text: string) => void }) {
  return (
    <section className="recipe">
      <h2>Mix a scene</h2>
      <p>Pick a color or detail to add to your message.</p>
      <div className="colors">
        {colors.map(([name, color]) => (
          <button key={name} onClick={() => add(name)}>
            <span style={{ background: color }} />
            {name}
          </button>
        ))}
      </div>
      <div className="details">
        {[
          "Powder snow",
          "Warm windows",
          "Full moon",
          "Wildflowers",
          "Peach sky",
          "Pine trees",
        ].map((text) => (
          <button key={text} onClick={() => add(text)}>
            + {text}
          </button>
        ))}
      </div>
    </section>
  );
}
