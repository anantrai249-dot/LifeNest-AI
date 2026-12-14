import { createContext } from 'react';

export interface ActiveMemberOption {
  id: string;
  label: string;
  relationship?: string;
}

export interface ActiveMemberContextValue {
  selectedMemberId: string;
  selectedMemberLabel: string;
  memberOptions: readonly ActiveMemberOption[];
  setSelectedMemberId: (memberId: string) => void;
}

export const DEFAULT_MEMBER_OPTIONS: readonly ActiveMemberOption[] = [
  { id: 'all', label: 'All Family Members' },
  { id: 'self', label: 'Personal Profile (Self)', relationship: 'self' },
];

export const ActiveMemberContext = createContext<ActiveMemberContextValue | undefined>(undefined);
