import { definePlugin } from "@paperclipai/plugin-sdk";
import manifest from "./manifest.js";
import {
  JOB_KEYS,
  TOOL_NAMES,
  SIGNAL_TYPES,
  DEFAULT_HALF_LIFE_SEC,
  MIN_INTENSITY_THRESHOLD,
  SUCCESS_REINFORCEMENT_FACTOR,
  DB_NAMESPACE,
} from "./constants.js";
import { currentIntensity } from "./engine.js";

type PheromoneRow = {
  id: string;
  issue_id: string;
  signal_type: string;
  file_path: string | null;
  agent_name: string;
  influence_score: number;
  pheromone_base: number;
  half_life_sec: number;
  deposited_at: string;
  data: Record<string, unknown>;
};

export default definePlugin({
  async setup(ctx) {
    // -----------------------------------------------------------------------
    // Job: evaporate — runs every minute, decays all active pheromones
    // -----------------------------------------------------------------------
    ctx.jobs.register(JOB_KEYS.evaporate, async (job) => {
      ctx.logger.info("PheroPath evaporation tick", { runId: job.runId });

      const nowSec = Date.now() / 1000;

      const rows = await ctx.db.query<PheromoneRow>(
        `SELECT id, pheromone_base, half_life_sec, deposited_at
         FROM ${DB_NAMESPACE}.pheromones
         WHERE expires_at IS NULL OR expires_at > NOW()`,
      );

      let evaporated = 0;
      let pruned = 0;

      for (const row of rows) {
        const ageSeconds = nowSec - new Date(row.deposited_at).getTime() / 1000;
        const intensity = currentIntensity(row.pheromone_base, row.half_life_sec, ageSeconds);

        if (intensity < MIN_INTENSITY_THRESHOLD) {
          await ctx.db.execute(`DELETE FROM ${DB_NAMESPACE}.pheromones WHERE id = $1`, [row.id]);
          pruned++;
        } else {
          await ctx.db.execute(
            `UPDATE ${DB_NAMESPACE}.pheromones SET influence_score = $1 WHERE id = $2`,
            [intensity, row.id],
          );
          evaporated++;
        }
      }

      await ctx.metrics.write("pheropath.evaporation.processed", evaporated);
      await ctx.metrics.write("pheropath.evaporation.pruned", pruned);

      ctx.logger.info("PheroPath evaporation complete", { evaporated, pruned });
    });

    // -----------------------------------------------------------------------
    // Tool: deposit_pheromone — agents deposit signals on issues/files
    // -----------------------------------------------------------------------
    ctx.tools.register(
      TOOL_NAMES.depositPheromone,
      {
        displayName: "Deposit Pheromone Signal",
        description: manifest.tools!.find((t) => t.name === TOOL_NAMES.depositPheromone)!.description,
        parametersSchema: manifest.tools!.find((t) => t.name === TOOL_NAMES.depositPheromone)!.parametersSchema!,
      },
      async (params, runCtx) => {
        const {
          issueId,
          signalType,
          filePath,
          halfLifeSec = DEFAULT_HALF_LIFE_SEC,
          data = {},
        } = params as {
          issueId: string;
          signalType: string;
          filePath?: string;
          halfLifeSec?: number;
          data?: Record<string, unknown>;
        };

        if (!SIGNAL_TYPES.includes(signalType as typeof SIGNAL_TYPES[number])) {
          return { error: `Invalid signal type: ${signalType}. Must be one of: ${SIGNAL_TYPES.join(", ")}` };
        }

        await ctx.db.execute(
          `INSERT INTO ${DB_NAMESPACE}.pheromones
             (issue_id, company_id, file_path, agent_name, signal_type, data,
              pheromone_base, half_life_sec, influence_score)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, 1.0, $7, 1.0)`,
          [issueId, runCtx.companyId, filePath ?? null, runCtx.agentId, signalType, JSON.stringify(data), halfLifeSec],
        );

        await ctx.activity.log({
          companyId: runCtx.companyId,
          message: `PheroPath: ${signalType} signal deposited on issue ${issueId}`,
          entityType: "issue",
          entityId: issueId,
          metadata: { signalType, filePath: filePath ?? null, halfLifeSec, agentId: runCtx.agentId },
        });

        await ctx.metrics.write("pheropath.signals.deposited", 1, { signal_type: signalType });

        return {
          content: `${signalType} pheromone deposited on issue ${issueId}. Half-life: ${halfLifeSec}s.`,
        };
      },
    );

    // -----------------------------------------------------------------------
    // Tool: read_pheromones — read signals for a specific issue
    // -----------------------------------------------------------------------
    ctx.tools.register(
      TOOL_NAMES.readPheromones,
      {
        displayName: "Read Pheromone Signals",
        description: manifest.tools!.find((t) => t.name === TOOL_NAMES.readPheromones)!.description,
        parametersSchema: manifest.tools!.find((t) => t.name === TOOL_NAMES.readPheromones)!.parametersSchema!,
      },
      async (params) => {
        const { issueId } = params as { issueId: string };

        const signals = await ctx.db.query<PheromoneRow>(
          `SELECT id, signal_type, file_path, agent_name, influence_score, deposited_at, data
           FROM ${DB_NAMESPACE}.pheromones
           WHERE issue_id = $1
             AND (expires_at IS NULL OR expires_at > NOW())
             AND influence_score > $2
           ORDER BY influence_score DESC`,
          [issueId, MIN_INTENSITY_THRESHOLD],
        );

        if (signals.length === 0) {
          return { content: "No active pheromone signals on this issue.", data: { signals: [], count: 0 } };
        }

        const summary = signals
          .map((s) => `[${s.signal_type}] intensity=${s.influence_score.toFixed(3)} by ${s.agent_name}${s.file_path ? ` on ${s.file_path}` : ""}`)
          .join("\n");

        return {
          content: `${signals.length} active signal(s):\n${summary}`,
          data: { signals, count: signals.length },
        };
      },
    );

    // -----------------------------------------------------------------------
    // Tool: get_blackboard — full company-level blackboard state
    // -----------------------------------------------------------------------
    ctx.tools.register(
      TOOL_NAMES.getBlackboard,
      {
        displayName: "Get Blackboard State",
        description: manifest.tools!.find((t) => t.name === TOOL_NAMES.getBlackboard)!.description,
        parametersSchema: manifest.tools!.find((t) => t.name === TOOL_NAMES.getBlackboard)!.parametersSchema!,
      },
      async (params, runCtx) => {
        const { signalType, minIntensity = 0.1, limit = 20 } = params as {
          signalType?: string;
          minIntensity?: number;
          limit?: number;
        };

        // JOIN against the core issues table (allowed via coreReadTables in manifest)
        const sqlParams: unknown[] = [runCtx.companyId, minIntensity];
        let signalFilter = "";
        if (signalType) {
          sqlParams.push(signalType);
          signalFilter = `AND p.signal_type = $${sqlParams.length}`;
        }
        sqlParams.push(limit);

        const rows = await ctx.db.query(
          `SELECT p.id, p.issue_id, p.signal_type, p.file_path, p.agent_name,
                  p.influence_score, p.deposited_at, p.data,
                  i.title AS issue_title, i.status AS issue_status
           FROM ${DB_NAMESPACE}.pheromones p
           JOIN public.issues i ON i.id = p.issue_id
           WHERE p.company_id = $1
             AND (p.expires_at IS NULL OR p.expires_at > NOW())
             AND p.influence_score >= $2
             ${signalFilter}
           ORDER BY p.influence_score DESC
           LIMIT $${sqlParams.length}`,
          sqlParams,
        );

        if (rows.length === 0) {
          return { content: "Blackboard is empty — no active signals.", data: { signals: [], count: 0 } };
        }

        const summary = (rows as PheromoneRow[])
          .map((r: any) => `[${r.signal_type}] ${r.issue_title} (${r.issue_status}) — intensity=${r.influence_score.toFixed(3)}`)
          .join("\n");

        return {
          content: `Blackboard: ${rows.length} signal(s):\n${summary}`,
          data: { signals: rows, count: rows.length },
        };
      },
    );

    // -----------------------------------------------------------------------
    // Event: reinforce successful trails when an issue is marked done
    // -----------------------------------------------------------------------
    ctx.events.on("issue.updated", async (event) => {
      const payload = event.payload as { status?: string } | null;
      if (payload?.status !== "done" || !event.entityId) return;

      // Reinforce SAFE signals on completed issues
      await ctx.db.execute(
        `UPDATE ${DB_NAMESPACE}.pheromones
         SET influence_score = LEAST(1.0, influence_score * $1),
             pheromone_base  = LEAST(1.0, pheromone_base  * $1)
         WHERE issue_id = $2 AND signal_type = 'SAFE'`,
        [SUCCESS_REINFORCEMENT_FACTOR, event.entityId],
      );

      ctx.logger.debug("PheroPath: reinforced SAFE trails for completed issue", {
        issueId: event.entityId,
        factor: SUCCESS_REINFORCEMENT_FACTOR,
      });
    });

    // -----------------------------------------------------------------------
    // Data handlers — back the UI components via usePluginData()
    // -----------------------------------------------------------------------

    ctx.data.register("issue-signals", async (params) => {
      const { issueId } = params as { issueId: string };
      return ctx.db.query<PheromoneRow>(
        `SELECT id, signal_type, file_path, agent_name, influence_score, deposited_at, data
         FROM ${DB_NAMESPACE}.pheromones
         WHERE issue_id = $1
           AND (expires_at IS NULL OR expires_at > NOW())
           AND influence_score > $2
         ORDER BY influence_score DESC`,
        [issueId, MIN_INTENSITY_THRESHOLD],
      );
    });

    ctx.data.register("blackboard", async (params) => {
      const { companyId, signalType, minIntensity = 0.05, limit = 10 } = params as {
        companyId: string;
        signalType?: string;
        minIntensity?: number;
        limit?: number;
      };
      const sqlParams: unknown[] = [companyId, minIntensity];
      let filter = "";
      if (signalType) {
        sqlParams.push(signalType);
        filter = `AND p.signal_type = $${sqlParams.length}`;
      }
      sqlParams.push(limit);
      return ctx.db.query(
        `SELECT p.id, p.issue_id, p.signal_type, p.file_path, p.agent_name,
                p.influence_score, p.deposited_at, p.data,
                i.title AS issue_title, i.status AS issue_status
         FROM ${DB_NAMESPACE}.pheromones p
         JOIN public.issues i ON i.id = p.issue_id
         WHERE p.company_id = $1
           AND (p.expires_at IS NULL OR p.expires_at > NOW())
           AND p.influence_score >= $2
           ${filter}
         ORDER BY p.influence_score DESC
         LIMIT $${sqlParams.length}`,
        sqlParams,
      );
    });

    // Action handler — quick deposit from the issue detail tab UI
    ctx.actions.register("deposit-signal", async (params) => {
      const { issueId, signalType, companyId } = params as {
        issueId: string;
        signalType: string;
        companyId: string;
      };
      await ctx.db.execute(
        `INSERT INTO ${DB_NAMESPACE}.pheromones
           (issue_id, company_id, agent_name, signal_type, data, pheromone_base, half_life_sec, influence_score)
         VALUES ($1, $2, 'board-user', $3, '{}'::jsonb, 1.0, $4, 1.0)`,
        [issueId, companyId, signalType, DEFAULT_HALF_LIFE_SEC],
      );
      return { ok: true };
    });

    ctx.logger.info("PheroPath plugin ready", {
      version: manifest.version,
      defaultHalfLifeSec: DEFAULT_HALF_LIFE_SEC,
    });
  },

  async onHealth() {
    return {
      status: "ok",
      message: "PheroPath stigmergic coordination engine active",
    };
  },
});
