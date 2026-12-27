export {
  getActivePluginId,
  getContributionGeneration,
  listEntityTabContributions,
  listFilePreviewContributions,
  listFileTypeContributions,
  listMetricReaderContributions,
  registerEntityTabContribution,
  registerFilePreviewContribution,
  registerFileTypeContribution,
  registerMetricReaderContribution,
  registerRendererContribution,
  resolveMetricReaderForPath,
  resolveMetricReaderForText,
  resolveRendererContribution,
  runWithPluginContext,
  unregisterEntityTabContribution,
  unregisterFilePreviewContribution,
  unregisterFileTypeContribution,
  unregisterMetricReaderContribution,
  unregisterRendererContribution,
  useContributionGeneration,
} from "@/lib/contribution-runtime";

import { resetContributionRuntimeForTests as resetHostContributions } from "@/lib/contribution-runtime";
import { resetWorkbenchContributionsForTests } from "@/plugins/contributions/workbench";

export const resetContributionRuntimeForTests = (): void => {
  resetHostContributions();
  resetWorkbenchContributionsForTests();
};
