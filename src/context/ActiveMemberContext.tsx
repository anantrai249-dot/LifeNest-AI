import { useMemo, useState, type ReactNode } from 'react';
import {
  ActiveMemberContext,
  DEFAULT_MEMBER_OPTIONS,
  type ActiveMemberOption,
} from '@/context/activeMemberContextValue';
import { useAuth } from '@/features/auth/useAuth';
import { useFamilyMembers } from '@/features/family/useFamilyQueries';

function readInitialMemberId(userId: string | undefined): string {
  if (!userId || typeof window === 'undefined') {
    return 'all';
  }
  const stored = window.sessionStorage.getItem(`lifenest:active-member:${userId}`);
  return stored && stored.trim().length > 0 ? stored : 'all';
}

export function ActiveMemberProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const currentUserId = user?.id;
  const { data: members } = useFamilyMembers();

  const memberOptions = useMemo<readonly ActiveMemberOption[]>(() => {
    if (!members || members.length === 0) {
      return DEFAULT_MEMBER_OPTIONS;
    }

    return [
      { id: 'all', label: 'All Family Members' },
      ...members.map((member) => ({
        id: member.id,
        label: `${member.full_name} (${member.relationship})`,
        relationship: member.relationship,
      })),
    ];
  }, [members]);

  const [selection, setSelection] = useState<{ userId: string | undefined; memberId: string }>(
    () => ({
      userId: currentUserId,
      memberId: readInitialMemberId(currentUserId),
    })
  );

  const effectiveMemberId =
    selection.userId === currentUserId ? selection.memberId : readInitialMemberId(currentUserId);

  const setSelectedMemberId = (memberId: string) => {
    setSelection({ userId: currentUserId, memberId });
    if (currentUserId && typeof window !== 'undefined') {
      window.sessionStorage.setItem(`lifenest:active-member:${currentUserId}`, memberId);
    }
  };

  const selectedOption =
    memberOptions.find((opt) => opt.id === effectiveMemberId) ?? memberOptions[0];

  return (
    <ActiveMemberContext.Provider
      value={{
        selectedMemberId: selectedOption.id,
        selectedMemberLabel: selectedOption.label,
        memberOptions,
        setSelectedMemberId,
      }}
    >
      {children}
    </ActiveMemberContext.Provider>
  );
}
