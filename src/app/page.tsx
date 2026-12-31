import Image from "next/image";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">Cabin studies</h1>
      <p className="mb-6">Sample prints. Image generation is offline.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[1, 2, 3, 4].map((number) => (
          <Image
            key={number}
            src={`/samples/cabin-${number}.webp`}
            alt={`Mountain cabin, print ${number}`}
            width={1536}
            height={1024}
            unoptimized
            className="rounded-xl"
          />
        ))}
      </div>
    </main>
  );
}
