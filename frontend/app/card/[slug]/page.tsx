import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { CardFace } from "@/components/CardFace";
import { Page } from "@/components/ui/Page";
import { ApiError } from "@/lib/api";
import { outcomeLine } from "@/lib/card";
import { getCard } from "@/lib/session";

type Props = { params: Promise<{ slug: string }> };

// generateMetadata and the page share one request per render.
const loadCard = cache(getCard);
const BUSY = "This card is busy right now. Try again in a minute.";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const card = await loadCard(slug);
    const title = `${card.display_name} · JNNCE Legacy`;
    const description = outcomeLine(card);
    return {
      title,
      description,
      openGraph: { title, description, type: "profile" },
      // The link is unlisted; it is shared on purpose, not to be found.
      robots: { index: false, follow: false },
    };
  } catch (e) {
    // Unknown, busy or failing: a generic title that says nothing about the card.
    const title =
      e instanceof ApiError && e.status === 404 ? "Card not found · JNNCE Legacy" : "JNNCE Legacy card";
    return { title, robots: { index: false, follow: false } };
  }
}

export default async function CardPage({ params }: Props) {
  const { slug } = await params;
  let card;
  try {
    card = await loadCard(slug);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    if (e instanceof ApiError && e.status === 429) {
      return (
        <Page>
          <p className="mx-auto max-w-2xl text-ink-muted">{BUSY}</p>
        </Page>
      );
    }
    throw e;
  }
  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <CardFace card={card} as="h1" />
      </div>
    </Page>
  );
}
