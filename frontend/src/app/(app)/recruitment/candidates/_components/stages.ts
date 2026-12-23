import type { CandidateStage } from "@/lib/actions/recruitment";

export const CANDIDATE_STAGES: CandidateStage[] = ["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED"];

export const NO_CANDIDATES: Record<CandidateStage, number> = {
  APPLIED: 0, SCREENING: 0, INTERVIEW: 0, OFFER: 0, HIRED: 0, REJECTED: 0,
};

export const stageLabel = (stage: CandidateStage) => stage.charAt(0) + stage.slice(1).toLowerCase();
