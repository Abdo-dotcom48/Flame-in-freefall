import { mockProvider } from './mockProvider';
import type { DataProvider } from './types';

// Backend handoff: replace this binding with an implementation of DataProvider.
export const dataProvider: DataProvider = mockProvider;

export {
  API_BASE_URL,
  askLiveRagBackend,
  buildDemoRagResponse,
  isRagBackendConfigured,
} from './ragClient';
