import {
  Dumbbell,
  Flame,
  GraduationCap,
  LucideIcon,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { AchievementIconKey } from '../../lib/achievements';

export const ACHIEVEMENT_ICON_MAP: Record<AchievementIconKey, LucideIcon> = {
  flame: Flame,
  dumbbell: Dumbbell,
  rocket: Rocket,
  trophy: Trophy,
  shield: ShieldCheck,
  graduation: GraduationCap,
  target: Target,
  sparkles: Sparkles,
};
