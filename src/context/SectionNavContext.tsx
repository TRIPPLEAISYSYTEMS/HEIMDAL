import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { V2ModuleRoute } from '../types/neuralTrack';
import type { HubTabId } from '../views/IntelligenceView';

export type ProductivitySubTab = 'calendar' | 'tasks' | 'google';
export type KnowledgeSubTab = 'inbox' | 'notes' | 'graph';
export type VenturesSubTab = 'portfolio' | 'opportunities';
export type ClientsSubTab = 'crm' | 'projects' | 'copilot';
export type FinanceSubTab = 'overview' | 'ledger' | 'accounts';
export type LearningSubTab = 'courses' | 'flashcards' | 'quizzes';
export type WellnessSubTab = 'habits' | 'workouts' | 'nutrition_sleep';
export type AutomationsSubTab = 'workflows' | 'integrations';
export type AnalyticsSubTab = 'analytics' | 'goals' | 'reviews' | 'vault';
export type SettingsSubTab = 'general' | 'ai' | 'weights' | 'sync' | 'audit' | 'privacy';
export type CommandCenterSectionId = 'focus' | 'briefing' | 'matrix' | 'snapshots';
export type RemoteSubTab = 'connect' | 'share' | 'sessions';

export interface SectionSubTabMap {
  'command-center': CommandCenterSectionId;
  productivity: ProductivitySubTab;
  intelligence: HubTabId;
  knowledge: KnowledgeSubTab;
  ventures: VenturesSubTab;
  clients: ClientsSubTab;
  finance: FinanceSubTab;
  learning: LearningSubTab;
  wellness: WellnessSubTab;
  automations: AutomationsSubTab;
  remote: RemoteSubTab;
  analytics: AnalyticsSubTab;
  settings: SettingsSubTab;
}

const DEFAULT_SUB_TABS: SectionSubTabMap = {
  'command-center': 'focus',
  productivity: 'calendar',
  intelligence: 'chat',
  knowledge: 'inbox',
  ventures: 'portfolio',
  clients: 'crm',
  finance: 'overview',
  learning: 'courses',
  wellness: 'habits',
  automations: 'workflows',
  remote: 'connect',
  analytics: 'analytics',
  settings: 'general',
};

interface SectionNavContextValue {
  subTabs: SectionSubTabMap;
  setSubTab: <K extends keyof SectionSubTabMap>(section: K, tab: SectionSubTabMap[K]) => void;
  briefingPeriod: 'morning' | 'evening';
  setBriefingPeriod: (period: 'morning' | 'evening') => void;
  commandAnchorNonce: number;
  jumpToCommandSection: (section: CommandCenterSectionId) => void;
  getEffectiveSection: (route: V2ModuleRoute) => keyof SectionSubTabMap;
}

const SectionNavContext = createContext<SectionNavContextValue | null>(null);

export const SectionNavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [subTabs, setSubTabs] = useState<SectionSubTabMap>(DEFAULT_SUB_TABS);
  const [briefingPeriod, setBriefingPeriod] = useState<'morning' | 'evening'>(() =>
    new Date().getHours() < 16 ? 'morning' : 'evening'
  );
  const [commandAnchorNonce, setCommandAnchorNonce] = useState(0);

  const setSubTab = useCallback(
    <K extends keyof SectionSubTabMap>(section: K, tab: SectionSubTabMap[K]) => {
      setSubTabs((prev) => (prev[section] === tab ? prev : { ...prev, [section]: tab }));
    },
    []
  );

  const jumpToCommandSection = useCallback((section: CommandCenterSectionId) => {
    setSubTabs((prev) => ({ ...prev, 'command-center': section }));
    setCommandAnchorNonce((n) => n + 1);
  }, []);

  const getEffectiveSection = useCallback(
    (route: V2ModuleRoute): keyof SectionSubTabMap =>
      route === 'pilot' ? 'intelligence' : route,
    []
  );

  const value = useMemo(
    () => ({
      subTabs,
      setSubTab,
      briefingPeriod,
      setBriefingPeriod,
      commandAnchorNonce,
      jumpToCommandSection,
      getEffectiveSection,
    }),
    [
      subTabs,
      setSubTab,
      briefingPeriod,
      commandAnchorNonce,
      jumpToCommandSection,
      getEffectiveSection,
    ]
  );

  return <SectionNavContext.Provider value={value}>{children}</SectionNavContext.Provider>;
};

export function useSectionNav(): SectionNavContextValue {
  const ctx = useContext(SectionNavContext);
  if (!ctx) {
    throw new Error('useSectionNav must be used within a SectionNavProvider');
  }
  return ctx;
}
