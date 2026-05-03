-- PheroPath: pheromone signals table
-- Namespace: plugin_pheropath_c61b8357cb (sha256("paperclip.pheropath")[0:10] = c61b8357cb)

CREATE TABLE IF NOT EXISTS plugin_pheropath_c61b8357cb.pheromones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Reference to the Paperclip issue this signal targets
  issue_id UUID NOT NULL REFERENCES public.issues(id) ON DELETE CASCADE,
  company_id UUID NOT NULL,

  -- Optional file path associated with the signal (filesystem stigmergy)
  file_path TEXT,

  -- The agent that deposited this signal
  agent_name TEXT NOT NULL,

  -- Signal semantics: TODO = work needed, DANGER = risk, SAFE = validated
  signal_type TEXT NOT NULL CHECK (signal_type IN ('TODO', 'DANGER', 'SAFE')),

  -- Arbitrary metadata attached to the signal
  data JSONB NOT NULL DEFAULT '{}',

  -- ACO pheromone decay parameters
  -- intensity(t) = pheromone_base * e^(-ln(2)/half_life_sec * age_seconds)
  pheromone_base FLOAT NOT NULL DEFAULT 1.0,
  half_life_sec INTEGER NOT NULL DEFAULT 14400,

  -- Current computed intensity (updated by the evaporation job)
  influence_score FLOAT NOT NULL DEFAULT 1.0,

  -- Timestamps
  deposited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);
