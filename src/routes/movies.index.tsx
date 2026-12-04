import { createFileRoute, Link } from "@tanstack/react-router";
import { Poster } from "@/components/tv";
import { TITLES } from "@/lib/data";

export const Route = createFileRoute("/movies/")({
  head: () => ({
    meta: [
      { title: "SofaTV — Films & Series" },
      { name: "description", content: "Browse films and series." },
      { property: "og:title", content: "SofaTV — Films & Series" },
      { property: "og:description", content: "Browse films and series." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Movies,
});

function Movies() {
  return (
    <div className="p-16">
      {(["film", "series"] as const).map((kind, ki) => (
        <section key={kind} className="mb-12">
          <h1 className="mb-6 text-4xl font-black">{kind === "film" ? "Films" : "Series"}</h1>
          <div className="grid grid-cols-6 gap-8">
            {TITLES.filter((t) => t.kind === kind).map((t, i) => (
              <Link key={t.id} to="/movies/$id" params={{ id: t.id }} data-nav {...(ki === 0 && i === 0 ? { "data-autofocus": "" } : {})} className="tv-focus rounded-2xl">
                <Poster t={t} />
                <div className="mt-3 text-xl text-muted-foreground">{t.year} · {t.genre}</div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
