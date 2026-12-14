import fs from 'node:fs';
import path from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

describe('Phase 11 resilience & error boundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('catches rendering exceptions gracefully in ErrorBoundary', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    function BrokenComponent(): never {
      throw new Error('Synthetic render failure');
    }

    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>
    );

    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload Workspace/i })).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it('tracks browser online and offline transitions cleanly', () => {
    function StatusIndicator() {
      const online = useOnlineStatus();
      return <span data-testid="net-status">{online ? 'online' : 'offline'}</span>;
    }

    const onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    render(<StatusIndicator />);
    expect(screen.getByTestId('net-status')).toHaveTextContent('online');

    onLineSpy.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByTestId('net-status')).toHaveTextContent('offline');

    onLineSpy.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByTestId('net-status')).toHaveTextContent('online');
  });
});

describe('Phase 11 database index & batching checks', () => {
  it('defines Stage 2 composite indexes and batched push subscription lookup', () => {
    const idxSql = fs.readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../supabase/migrations/202612140008_performance_indexes.sql'
      ),
      'utf8'
    );
    expect(idxSql).toContain('documents_user_member_created_idx');
    expect(idxSql).toContain('medicines_user_member_active_idx');
    expect(idxSql).toContain('health_checkups_user_member_appt_idx');
    expect(idxSql).toContain('push_subscriptions_active_user_idx');

    const dispatchFn = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../supabase/functions/dispatch-reminders/index.ts'),
      'utf8'
    );
    expect(dispatchFn).toContain(".in('user_id', uniqueUserIds)");

    const docService = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../src/features/documents/documentService.ts'),
      'utf8'
    );
    expect(docService).toContain(
      ".select('id, title, document_type, document_date, user_id, storage_path')"
    );
  });
});
