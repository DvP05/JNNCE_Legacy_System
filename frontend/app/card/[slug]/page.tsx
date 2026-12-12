import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CardFace } from "@/components/CardFace";
import { Page } from "@/components/ui/Page";
import { ApiError } from "@/lib/api";
import { outcomeLine } from "@/lib/card";
import { getCard } from "@/lib/session";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const card = await getCard(slug);
    const title = `${card.display_name} · JNNCE Legacy`;
    const description = outcomeLine(card);
    return {
      title,
      description,
      openGraph: { title, description, type: "profile" },
      // The link is unlisted; it is shared on purpose, not to be found.
      robots: { index: false, follow: false },
    };
  } catch {
    return { title: "Card not found · JNNCE Legacy", robots: { index: false, follow: false } };
  }
}

export default async function CardPage({ params }: Props) {
  const { slug } = await params;
  let card;
  try {
    card = await getCard(slug);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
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
