import { useState } from "react";
import {
  useHostContext,
  usePluginAction,
  usePluginData,
  type PluginDetailTabProps,
  type PluginWidgetProps,
} from "@paperclipai/plugin-sdk/ui";
import { SIGNAL_TYPES, type SignalType } from "../constants.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type PheromoneSignal = {
  id: string;
  signal_type: SignalType;
  file_path: string | null;
  agent_name: string;
  influence_score: number;
  deposited_at: string;
  data: Record<string, unknown>;
};

type BlackboardSignal = PheromoneSignal & {
  issue_id: string;
  issue_title: string;
  issue_status: string;
};

// ---------------------------------------------------------------------------
// Design tokens — minimal palette matching Paperclip's neutral aesthetic
// ---------------------------------------------------------------------------

const SIGNAL_COLORS: Record<SignalType, { bg: string; text: string; border: string; label: string }> = {
  TODO:   { bg: "#FEF9C3", text: "#854D0E", border: "#FDE047", label: "📋 TODO" },
  DANGER: { bg: "#FEE2E2", text: "#991B1B", border: "#FCA5A5", label: "⚠️ DANGER" },
  SAFE:   { bg: "#DCFCE7", text: "#166534", border: "#86EFAC", label: "✓ SAFE" },
};

// ---------------------------------------------------------------------------
// Shared sub-components
// ---------------------------------------------------------------------------

function SignalBadge({ type }: { type: SignalType }) {
  const c = SIGNAL_COLORS[type];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: c.bg,
        color: c.text,
        border: `1px solid ${c.border}`,
        whiteSpace: "nowrap",
      }}
    >
      {c.label}
    </span>
  );
}

function IntensityBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const color = pct > 60 ? "#22C55E" : pct > 30 ? "#F59E0B" : "#EF4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div
        style={{
          flex: 1,
          height: 4,
          borderRadius: 2,
          background: "#E5E7EB",
          overflow: "hidden",
        }}
      >
        <div style={{ width: `${pct}%`, height: "100%", background: color, transition: "width 0.3s" }} />
      </div>
      <span style={{ fontSize: 10, color: "#6B7280", minWidth: 32 }}>{pct.toFixed(0)}%</span>
    </div>
  );
}

function SignalRow({ signal }: { signal: PheromoneSignal }) {
  const ago = Math.round((Date.now() - new Date(signal.deposited_at).getTime()) / 60000);
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "auto 1fr auto",
        gap: 8,
        alignItems: "center",
        padding: "8px 0",
        borderBottom: "1px solid #F3F4F6",
      }}
    >
      <SignalBadge type={signal.signal_type as SignalType} />
      <div>
        <div style={{ fontSize: 12, color: "#374151", marginBottom: 3 }}>
          {signal.agent_name}
          {signal.file_path && (
            <span style={{ color: "#9CA3AF", marginLeft: 6, fontFamily: "monospace", fontSize: 10 }}>
              {signal.file_path}
            </span>
          )}
        </div>
        <IntensityBar value={signal.influence_score} />
      </div>
      <span style={{ fontSize: 10, color: "#9CA3AF", whiteSpace: "nowrap" }}>
        {ago < 60 ? `${ago}m ago` : `${Math.round(ago / 60)}h ago`}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PheroSignalsTab — renders on the issue detail tab
// ---------------------------------------------------------------------------

export function PheroSignalsTab({ context }: PluginDetailTabProps) {
  const { entityId: issueId, companyId } = context;
  const [selectedType, setSelectedType] = useState<SignalType>("TODO");

  const signals = usePluginData<PheromoneSignal[]>("issue-signals", { issueId });
  const depositAction = usePluginAction("deposit-signal");

  async function handleDeposit(e: React.FormEvent) {
    e.preventDefault();
    await depositAction({ issueId, signalType: selectedType, companyId });
    signals.refresh?.();
  }

  return (
    <div style={{ padding: 16, maxWidth: 600 }}>
      <h3 style={{ fontSize: 13, fontWeight: 600, color: "#111827", margin: "0 0 12px" }}>
        PheroPath Signals
      </h3>

      {/* Quick deposit form */}
      <form
        onSubmit={handleDeposit}
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 16,
          padding: 12,
          background: "#F9FAFB",
          borderRadius: 6,
          border: "1px solid #E5E7EB",
        }}
      >
        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value as SignalType)}
          style={{ fontSize: 12, padding: "4px 8px", borderRadius: 4, border: "1px solid #D1D5DB" }}
        >
          {SIGNAL_TYPES.map((t) => (
            <option key={t} value={t}>{SIGNAL_COLORS[t].label}</option>
          ))}
        </select>
        <button
          type="submit"
          style={{
            fontSize: 12,
            padding: "4px 12px",
            borderRadius: 4,
            background: "#3B82F6",
            color: "#fff",
            border: "none",
            cursor: "pointer",
          }}
        >
          Deposit signal
        </button>
      </form>

      {/* Signals list */}
      {signals.loading && (
        <p style={{ fontSize: 12, color: "#9CA3AF" }}>Loading signals…</p>
      )}
      {signals.error && (
        <p style={{ fontSize: 12, color: "#EF4444" }}>Error: {String(signals.error)}</p>
      )}
      {signals.data && signals.data.length === 0 && (
        <p style={{ fontSize: 12, color: "#9CA3AF" }}>No active signals on this issue.</p>
      )}
      {signals.data && signals.data.length > 0 && (
        <div>
          {signals.data.map((s) => (
            <SignalRow key={s.id} signal={s} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PheroBlackboardWidget — renders on the dashboard
// ---------------------------------------------------------------------------

export function PheroBlackboardWidget({ context }: PluginWidgetProps) {
  const { companyId } = context;
  const [filterType, setFilterType] = useState<SignalType | "ALL">("ALL");

  const board = usePluginData<BlackboardSignal[]>("blackboard", {
    companyId,
    signalType: filterType === "ALL" ? undefined : filterType,
    minIntensity: 0.05,
    limit: 10,
  });

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, color: "#111827", margin: 0 }}>
          PheroPath Blackboard
        </h3>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value as SignalType | "ALL")}
          style={{ fontSize: 11, padding: "2px 6px", borderRadius: 4, border: "1px solid #D1D5DB" }}
        >
          <option value="ALL">All signals</option>
          {SIGNAL_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {board.loading && <p style={{ fontSize: 12, color: "#9CA3AF" }}>Loading…</p>}
      {board.error && <p style={{ fontSize: 12, color: "#EF4444" }}>Error: {String(board.error)}</p>}
      {board.data && board.data.length === 0 && (
        <p style={{ fontSize: 12, color: "#9CA3AF" }}>Blackboard is empty — no active signals.</p>
      )}
      {board.data && board.data.length > 0 && (
        <div>
          {board.data.map((s) => (
            <div
              key={s.id}
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr auto",
                gap: 8,
                alignItems: "center",
                padding: "7px 0",
                borderBottom: "1px solid #F3F4F6",
              }}
            >
              <SignalBadge type={s.signal_type as SignalType} />
              <div>
                <div style={{ fontSize: 12, color: "#374151", marginBottom: 3, fontWeight: 500 }}>
                  {s.issue_title}
                </div>
                <IntensityBar value={s.influence_score} />
              </div>
              <span
                style={{
                  fontSize: 10,
                  padding: "1px 5px",
                  borderRadius: 3,
                  background: "#F3F4F6",
                  color: "#6B7280",
                  whiteSpace: "nowrap",
                }}
              >
                {s.issue_status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
