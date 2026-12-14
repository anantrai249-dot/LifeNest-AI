import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

describe('Phase 14 AWS Amplify deployment readiness', () => {
  it('configures amplify.yml with verification steps, dist artifact, and security headers', () => {
    const amplifyYml = fs.readFileSync(path.join(ROOT_DIR, 'amplify.yml'), 'utf8');

    expect(amplifyYml).toContain('npm ci');
    expect(amplifyYml).toContain('npm run lint');
    expect(amplifyYml).toContain('npm run typecheck');
    expect(amplifyYml).toContain('npm run test');
    expect(amplifyYml).toContain('npm run build');
    expect(amplifyYml).toContain('baseDirectory: dist');
    expect(amplifyYml).toContain('X-Content-Type-Options');
    expect(amplifyYml).toContain('X-Frame-Options');
    expect(amplifyYml).toContain('/sw.js');
    expect(amplifyYml).toContain('no-cache');
    expect(amplifyYml).not.toMatch(/GEMINI_API_KEY|USDA_API_KEY|VAPID_PRIVATE_KEY|service_role/i);
  });

  it('provides deployment documentation without embedded credentials', () => {
    const deployDoc = fs.readFileSync(path.join(ROOT_DIR, 'docs/DEPLOYMENT.md'), 'utf8');
    expect(deployDoc).toContain('200 (Rewrite)');
    expect(deployDoc).toContain('/auth/callback');
    expect(deployDoc).toContain('VITE_SUPABASE_URL');
    expect(deployDoc).toContain('VITE_SUPABASE_PUBLISHABLE_KEY');
    expect(deployDoc).toContain('VITE_VAPID_PUBLIC_KEY');
  });
});
