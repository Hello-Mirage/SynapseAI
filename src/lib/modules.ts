import { getModulesDb, saveModulesDb } from "@/lib/store";
import { AutomationModule } from "@/types/synapse";

/** Save a complete start-to-finish automation module with its steps, report, and assets. */
export async function recordAutomationModule(
  mod: Omit<AutomationModule, "id" | "createdAt" | "completedAt"> & {
    createdAt?: string;
    completedAt?: string;
  }
): Promise<AutomationModule> {
  const now = new Date().toISOString();
  const entry: AutomationModule = {
    ...mod,
    id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: mod.createdAt ?? now,
    completedAt: mod.completedAt ?? now,
  };
  const existing = await getModulesDb();
  await saveModulesDb([entry, ...existing]);
  return entry;
}
