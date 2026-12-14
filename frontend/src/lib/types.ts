// TypeScript mirrors of the FastAPI / Pydantic response models in app/schemas/.
// Keep these in sync with the backend; the frontend never changes the API shape.

export interface AudioMetadata {
  file_name: string;
  format: 'wav';
  channels: number;
  sample_rate: number;
  bit_depth: number;
  total_frames: number;
  duration_seconds: number;
  file_size_bytes: number;
}

/** app/schemas/persistence.py · StoredRecording */
export interface StoredRecording {
  recording_id: string;
  original_filename: string;
  /** Name the user gave the meeting; null for older recordings. */
  title?: string | null;
  metadata: AudioMetadata;
  created_at: string;
}

/** app/schemas/transcript.py · TranscriptSegment (end_ms is a computed field) */
export interface TranscriptSegment {
  segment_id: number;
  speaker_id: number | null;
  start_ms: number;
  duration_ms: number;
  end_ms: number;
  text: string;
}

/** app/schemas/transcript.py · Transcript */
export interface Transcript {
  text: string;
  duration_ms: number;
  segments: TranscriptSegment[];
}

/** app/schemas/analysis.py · EvidenceClaim */
export interface EvidenceClaim {
  text: string;
  evidence_segment_ids: number[];
}

/** app/schemas/analysis.py · ActionItem */
export interface ActionItem {
  task: string;
  owner: string | null;
  deadline: string | null;
  evidence_segment_ids: number[];
}

/** app/schemas/analysis.py · MeetingAnalysis */
export interface MeetingAnalysis {
  summary: EvidenceClaim | null;
  decisions: EvidenceClaim[];
  action_items: ActionItem[];
  risks: EvidenceClaim[];
  open_questions: EvidenceClaim[];
}

/** app/schemas/report.py · MeetingMetrics */
export interface MeetingMetrics {
  segments: number;
  known_speakers: number;
  decisions: number;
  action_items: number;
  unassigned_actions: number;
  actions_without_deadline: number;
  risks: number;
  open_questions: number;
}

/** app/schemas/report.py · MeetingReport */
export interface MeetingReport {
  report_id: string;
  created_at: string;
  model: string;
  prompt_version: string;
  transcript_sha256: string;
  metrics: MeetingMetrics;
  analysis: MeetingAnalysis;
}

export type AnswerStatus = 'answered' | 'insufficient_evidence';

/** app/schemas/qa.py · QACitation */
export interface QACitation {
  segment_id: number;
  speaker_id: number | null;
  start_ms: number;
  end_ms: number;
  text: string;
}

/** app/schemas/qa.py · QAResponse */
export interface QAResponse {
  recording_id: string;
  question: string;
  status: AnswerStatus;
  answer: string;
  claims: EvidenceClaim[];
  citations: QACitation[];
}

/** Response of POST /persisted/{id}/index (app/services/rag.py) */
export interface IndexResult {
  recording_id: string;
  chunks_accepted: number;
  source_hash: string;
  status: string;
}

export interface HealthResponse {
  status: string;
  message?: string;
}

/** app/schemas/retrieval.py · RetrievalRequest limits */
export const QUESTION_MAX_LENGTH = 1000;
export const TOP_K_OPTIONS = [1, 3, 5, 10] as const;

/** app/services/audio.py · ALLOWED_EXTENSIONS (the server converts these to 16 kHz mono WAV) */
export const AUDIO_EXTENSIONS = [
  '.wav', '.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus',
  '.flac', '.webm', '.wma', '.amr', '.3gp', '.mp4',
] as const;

/** Value for <input type="file" accept>: the extensions plus any audio MIME type. */
export const AUDIO_ACCEPT = [...AUDIO_EXTENSIONS, 'audio/*'].join(',');

/** The name to show for a recording: its title, or the file name for older recordings. */
export const displayName = (r: StoredRecording) => r.title?.trim() || r.original_filename;
