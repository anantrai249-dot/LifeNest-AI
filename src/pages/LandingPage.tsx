import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  FileSearch,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ConfigStatusBanner } from '@/components/common/ConfigStatusBanner';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { APP_CONFIG } from '@/config/appConfig';
import { useAuth } from '@/features/auth/useAuth';
import { PLATFORM_MODULES } from '@/features/registry';

const CORE_PRINCIPLES = [
  {
    icon: Lock,
    title: 'Strict Account Isolation',
    description:
      'Every account maintains its own private family profiles, documents, medicines, and AI history.',
  },
  {
    icon: FileSearch,
    title: 'Human-Verified Extraction',
    description:
      'Browser OCR and PDF parsing assist with data entry, while users always review and confirm records.',
  },
  {
    icon: BellRing,
    title: 'Focused Tablet Reminders',
    description:
      'Automated reminders are dedicated exclusively to prescribed tablets—never noisy marketing or alert spam.',
  },
  {
    icon: Sparkles,
    title: 'On-Demand Hybrid AI',
    description:
      'Routine lookups stay local or in the database; Gemini AI is reserved for complex requests when asked.',
  },
] as const;

export function LandingPage() {
  const { session } = useAuth();

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl space-y-6">
            <Badge variant="mint">AWS Amplify Hackathon Edition · Privacy-First</Badge>

            <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text-primary)] sm:text-5xl sm:leading-tight">
              Your family&apos;s health records and medicine schedules, organized in one calm place.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-[var(--color-text-secondary)] sm:text-lg">
              LifeNest AI helps individuals and families centralize prescriptions, medical documents,
              tablet inventories, scheduled doses, health checkups, and doctor-aligned meal guidance
              without unnecessary complexity.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {session ? (
                <Link to="/dashboard">
                  <Button variant="primary" size="lg">
                    <span>Open Dashboard</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to="/register">
                    <Button variant="primary" size="lg">
                      <span>Create Account</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </Link>
                  <Link to="/login">
                    <Button variant="secondary" size="lg">
                      Sign In
                    </Button>
                  </Link>
                </>
              )}
            </div>

            <ConfigStatusBanner className="mt-4 max-w-2xl" />
          </div>
        </div>
      </section>

      {/* Core Principles */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 max-w-2xl space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Built for practical daily care
          </h2>
          <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
            Designed for accessibility, clarity, and security—prioritizing real family workflows over
            complex medical dashboards.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CORE_PRINCIPLES.map((principle) => {
            const Icon = principle.icon;
            return (
              <Card key={principle.title} className="h-full">
                <CardHeader className="pb-3">
                  <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-secondary)] text-[var(--color-primary-strong)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">{principle.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{principle.description}</CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Planned Modules Overview */}
      <section className="border-t border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
                Platform Modules
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-text-secondary)]">
                Phase 1 establishes the design system, routing, configuration, and verification
                foundations for all upcoming modules.
              </p>
            </div>
            <Link to="/dashboard">
              <Button variant="outline" size="sm">
                View Workspace Navigation
              </Button>
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {PLATFORM_MODULES.map((mod) => (
              <Card key={mod.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{mod.title}</CardTitle>
                    <Badge variant="peach">Phase {mod.plannedPhase}</Badge>
                  </div>
                  <CardDescription>{mod.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5 text-xs text-[var(--color-text-secondary)]">
                    {mod.highlights.map((highlight) => (
                      <li key={highlight} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-primary-strong)]"
                          aria-hidden="true"
                        />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Safety & Privacy Notice */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <Card className="bg-[var(--color-secondary)]/55">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-surface)] text-[var(--color-primary-strong)] border border-[var(--color-border)]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                  Safety, Privacy &amp; Medical Scope Notice
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-text-secondary)]">
                  {APP_CONFIG.disclaimer} {APP_CONFIG.notificationDisclaimer}
                </p>
              </div>
            </div>
            <Link to="/settings" className="shrink-0">
              <Button variant="outline" size="sm">
                System Status
              </Button>
            </Link>
          </CardContent>
        </Card>
      </section>
    </PublicLayout>
  );
}
