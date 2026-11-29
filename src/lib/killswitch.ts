import {
  getAutopilotDb,
  getInterDb,
  saveAutopilotDb,
  saveInterDb,
} from "@/lib/store";

const kg = globalThis as typeof globalThis & {
  __synapseKillSwitch?: boolean;
  __synapseAutopilotTimer?: ReturnType<typeof setInterval>;
};

export async function isKillSwitchEngaged(): Promise<boolean> {
  if (kg.__synapseKillSwitch) return true;
  try {
    const db = await getAutopilotDb();
    return Boolean(db.killSwitch);
  } catch {
    return false;
  }
}

export async function engageKillSwitch(
  reason = "Emergency Kill Switch engaged"
): Promise<void> {
  kg.__synapseKillSwitch = true;
  if (kg.__synapseAutopilotTimer) {
    clearInterval(kg.__synapseAutopilotTimer);
    kg.__synapseAutopilotTimer = undefined;
  }

  try {
    const db = await getAutopilotDb();
    const now = new Date().toISOString();
    db.killSwitch = true;
    db.enabled = false;
    db.killSwitchAt = now;
    db.logs = [
      {
        id: `auto-kill-${Date.now()}`,
        triggerSource: "manual" as const,
        eventTitle: "Emergency Kill Switch",
        from: "Synapse Control",
        distilledRooms: [],
        distilledShardsCount: 0,
        calendarActions: [],
        mcpActions: [],
        interActions: [],
        summary: reason,
        status: "skipped" as const,
        createdAt: now,
      },
      ...db.logs,
    ].slice(0, 50);
    await saveAutopilotDb(db);
  } catch {
    // Non-fatal
  }

  // Cancel any queued PC commands so Synapse Inter stops immediately too
  try {
    const interDb = await getInterDb();
    let changed = false;
    interDb.commands = interDb.commands.map((c) => {
      if (c.status === "queued" || c.status === "running") {
        changed = true;
        return {
          ...c,
          status: "rejected",
          error: "Cancelled by Synapse Kill Switch",
          completedAt: new Date().toISOString(),
        };
      }
      return c;
    });
    if (changed) {
      await saveInterDb(interDb);
    }
  } catch {
    // Non-fatal
  }
}

export async function disengageKillSwitch(): Promise<void> {
  kg.__synapseKillSwitch = false;
  try {
    const db = await getAutopilotDb();
    db.killSwitch = false;
    await saveAutopilotDb(db);
  } catch {
    // Non-fatal
  }
}
