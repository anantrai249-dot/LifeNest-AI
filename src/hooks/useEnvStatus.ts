import { getEnvStatus, type EnvStatus } from '@/lib/env';

export function useEnvStatus(): EnvStatus {
  return getEnvStatus();
}
