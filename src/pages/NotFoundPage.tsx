import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-lg px-4 py-16 sm:px-6">
        <Card>
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-secondary)] text-[var(--color-primary-strong)]">
              <Compass className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-semibold text-[var(--color-text-primary)]">
              Page not found
            </h1>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              The route you requested does not exist in LifeNest AI.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/">
                <Button variant="primary" size="sm">
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Landing Page</span>
                </Button>
              </Link>
              <Link to="/dashboard">
                <Button variant="outline" size="sm">
                  App Shell
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicLayout>
  );
}
