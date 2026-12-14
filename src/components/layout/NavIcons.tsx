import {
  BellRing,
  Bot,
  CalendarCheck,
  FileText,
  HeartPulse,
  LayoutDashboard,
  Pill,
  Settings,
  Users,
  Utensils,
} from 'lucide-react';
import type { NavIconKey } from '@/types/navigation';

const NAV_ICON_MAP = {
  dashboard: LayoutDashboard,
  family: Users,
  documents: FileText,
  medicines: Pill,
  reminders: BellRing,
  checkups: CalendarCheck,
  diet: Utensils,
  assistant: Bot,
  settings: Settings,
} as const;

export function NavIcon({
  name,
  className = 'h-4 w-4',
}: {
  name: NavIconKey;
  className?: string;
}) {
  const Icon = NAV_ICON_MAP[name] ?? HeartPulse;
  return <Icon className={className} aria-hidden="true" />;
}
