"use client";

import { useRef, useState, type ReactNode } from "react";
import { Autocomplete } from "@/components/Autocomplete";
import { PENDING_LOCKED } from "@/components/ClaimPendingNotice";
import { GapRadar } from "@/components/GapRadar";
import { Letters } from "@/components/Letters";
import { Roadmap } from "@/components/Roadmap";
import { ShareWithProctor } from "@/components/ShareWithProctor";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileLabel } from "@/components/ui/FileLabel";
import {
  errorMessage,
  getMyPath,
  listTargetRoles,
  setTarget,
  type GapRadarResult,
  type ReaderLetters,
  type RoadmapStep,
  type RoleSummary,
  type SearchHit,
  type ShareState,
} from "@/lib/api";

function Block({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-1.5">
        <h3 className="font-display text-2xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">{title}</h3>
        {intro && <p className="max-w-[60ch] text-ink-muted">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

/** Pick a target role from the roles with enough seniors (loaded on first keystroke). */
function TargetPicker({
  pending,
  onPicked,
  onCancel,
}: {
  pending: boolean;
  onPicked: (radar: GapRadarResult) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const roles = useRef<Promise<RoleSummary[]> | null>(null);

  async function source(q: string): Promise<SearchHit[]> {
    roles.current ??= listTargetRoles().catch((e) => {
      roles.current = null;
      throw e;
    });
    const needle = q.toLowerCase();
    return (await roles.current)
      .filter((r) => r.name.toLowerCase().includes(needle))
      .map((r) => ({ kind: "role", key: r.key, name: r.name, people: r.people, href: null }));
  }

  async function pick(hit: SearchHit) {
    setValue(hit.name);
    setBusy(true);
    setError(null);
    try {
      await setTarget(hit.key);
    } catch (e) {
      setError(errorMessage(e, "Couldn't set your target — try again."));
      setBusy(false);
      return;
    }
    try {
      onPicked(await getMyPath());
    } catch {
      setError(`${hit.name} is saved as your target. Refresh the page to see what seniors had.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={pending || busy} className="min-w-0 space-y-3">
      <Autocomplete
        id="target-role"
        label="Your target role"
        listLabel="Roles"
        hint="Type at least 2 letters, e.g. engineer. Only roles that 5 or more seniors reached are listed."
        source={source}
        value={value}
        onValueChange={(v) => {
          setValue(v);
          if (error) setError(null);
        }}
        onSelect={pick}
        error={error}
        className="max-w-md"
      />
      {onCancel && (
        <Button variant="ghost" onClick={onCancel} className="w-full sm:w-auto">
          Keep current target
        </Button>
      )}
    </fieldset>
  );
}

/**
 * "My path" on /me for current students: a target role, the Gap Radar against
 * that role's page, the student's roadmap, and sharing with their proctor.
 * Everything stays readable while a claim is pending; nothing can be changed.
 */
export function MyPath({
  radar: initialRadar,
  steps: initialSteps,
  share,
  letters = null,
  pending = false,
}: {
  radar: GapRadarResult;
  steps: RoadmapStep[];
  share: ShareState;
  /** Letters from seniors for the target role, as the API sent them. */
  letters?: ReaderLetters | null;
  pending?: boolean;
}) {
  const [radar, setRadar] = useState(initialRadar);
  const [steps, setSteps] = useState(initialSteps);
  const [changing, setChanging] = useState(false);
  const hasTarget = radar.target_role_key !== null;
  const role = radar.target_role_name ?? "";

  return (
    <div className="space-y-12">
      {pending && <p className="text-sm text-ink-muted">{PENDING_LOCKED}</p>}

      <Block title="Target role">
        {hasTarget && !changing ? (
          <Card
            label={
              <FileLabel
                parts={["Aiming for", radar.cohort_size === null ? "N<5" : `N=${radar.cohort_size}`]}
              />
            }
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <p className="min-w-0 break-words font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink">
                {role}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button variant="secondary" href={`/roles/${encodeURIComponent(radar.target_role_key!)}`}>
                  See the role page
                </Button>
                <Button variant="ghost" disabled={pending} onClick={() => setChanging(true)}>
                  Change target
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="space-y-4">
            {!hasTarget && (
              <div className="space-y-1">
                <p className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
                  Pick a role to aim for
                </p>
                <p className="max-w-[60ch] text-ink-muted">
                  Choose the job you&apos;d like after JNNCE. You&apos;ll see what seniors who got there had
                  along the way.
                </p>
              </div>
            )}
            <TargetPicker
              pending={pending}
              onPicked={(r) => {
                setRadar(r);
                setChanging(false);
              }}
              onCancel={hasTarget ? () => setChanging(false) : undefined}
            />
          </Card>
        )}
      </Block>

      {hasTarget && (
        <Block
          title="What seniors had"
          intro={
            radar.available
              ? `From the ${role} page: what seniors who reached it did along the way. Add anything you'd like to work on to your roadmap.`
              : undefined
          }
        >
          <GapRadar
            radar={radar}
            pending={pending}
            roadmapIds={steps.map((s) => s.entity_id)}
            onAdded={(step) => setSteps((s) => [...s, step])}
            onRoadmapRefreshed={setSteps}
          />
        </Block>
      )}

      {hasTarget && letters && <Letters data={letters} as="h3" className="min-w-0 space-y-4" />}

      <Block title="Your roadmap" intro="Your own plan, in the order you want to do it.">
        <Roadmap steps={steps} onStepsChange={setSteps} pending={pending} />
      </Block>

      <Block title="Share with your proctor">
        <Card>
          <ShareWithProctor initial={share} pending={pending} />
        </Card>
      </Block>
    </div>
  );
}
