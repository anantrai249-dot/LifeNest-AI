import { Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface PlaceholderNoticeProps {
  moduleName: string;
  plannedPhase: string;
  summary: string;
  plannedCapabilities: readonly string[];
}

export function PlaceholderNotice({
  moduleName,
  plannedPhase,
  summary,
  plannedCapabilities,
}: PlaceholderNoticeProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
            <span>{moduleName} — Phase 1 Placeholder</span>
          </CardTitle>
          <Badge variant="peach">Scheduled: {plannedPhase}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">{summary}</p>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
            Planned Module Scope
          </h3>
          <ul className="grid gap-2 text-sm text-[var(--color-text-primary)] sm:grid-cols-2">
            {plannedCapabilities.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2"
              >
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-primary)]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
