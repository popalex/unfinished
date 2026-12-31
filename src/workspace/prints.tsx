import Image from "next/image";
import { prints, type Print } from "../domain/queue";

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
      width={1536}
      height={1024}
      unoptimized
      loading="eager"
      alt={thumbnail ? "" : `Mountain cabin, print ${number}. ${name}`}
    />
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
          <Artwork name={name} thumbnail={sidebar} />
          <span>{sidebar ? name : index + 1}</span>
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
      <p>Pick a color or detail to add to your prompt.</p>
      <div className="colors">
        {colors.map(([name, color]) => (
          <button
            key={name}
            title={name}
            aria-label={name}
            style={{ background: color }}
            onClick={() => add(name)}
          />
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
