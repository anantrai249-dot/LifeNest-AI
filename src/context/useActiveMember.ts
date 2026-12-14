import { useContext } from 'react';
import {
  ActiveMemberContext,
  type ActiveMemberContextValue,
} from '@/context/activeMemberContextValue';

export function useActiveMember(): ActiveMemberContextValue {
  const ctx = useContext(ActiveMemberContext);
  if (!ctx) {
    throw new Error('useActiveMember must be used within an ActiveMemberProvider.');
  }
  return ctx;
}
