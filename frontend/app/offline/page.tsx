import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Page } from "@/components/ui/Page";

export default function OfflinePage() {
  return (
    <Page>
      <div className="max-w-[68ch] space-y-4">
        <Eyebrow>No connection</Eyebrow>
        <h1 className="font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-6xl">
          You&apos;re offline
        </h1>
        <p className="text-ink-muted">
          JNNCE Legacy needs a connection to show seniors&apos; paths. Nothing
          personal is stored on this device for offline use. Reconnect and try
          again.
        </p>
        <Button href="/">Try the home page</Button>
      </div>
    </Page>
  );
}
