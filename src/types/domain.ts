export type ModuleImplementationStatus = 'foundation' | 'planned';

export interface FeaturePreviewItem {
  id: string;
  title: string;
  description: string;
  plannedPhase: number;
  status: ModuleImplementationStatus;
  highlights: readonly string[];
}
