import React, { useEffect, useRef, useState } from 'react';
import {
  BarVisualizer,
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  useDataChannel,
  useLocalParticipant,
  useVoiceAssistant,
} from '@livekit/components-react';
import {
  AlertCircle,
  CalendarCheck2,
  Globe,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import type {
  AgentPipelineState,
  BookingDetails,
  TelemetryEvent,
  TelemetrySummary,
  TranscriptEntry,
} from '../types/telemetry';

interface LiveConversationProps {
  agentState: AgentPipelineState;
  setAgentState: (state: AgentPipelineState) => void;
  detectedLanguage: string;
  setDetectedLanguage: (lang: string) => void;
  transcripts: TranscriptEntry[];
  onAddTranscript: (entry: TranscriptEntry) => void;
  booking: BookingDetails | null;
  onBookingConfirmed: (booking: BookingDetails) => void;
  onTelemetryUpdate: (event: TelemetryEvent, summary: TelemetrySummary) => void;
}

interface TokenResponse {
  token: string;
  serverUrl: string;
  roomName: string;
  participantIdentity: string;
  error?: string;
}

const STATE_BADGE: Record<
  AgentPipelineState,
  { label: string; dotClass: string; borderClass: string }
> = {
  disconnected: {
    label: 'Idle / Disconnected',
    dotClass: 'bg-zinc-500',
    borderClass: 'border-zinc-800 text-zinc-400',
  },
  connecting: {
    label: 'Connecting WebRTC',
    dotClass: 'bg-amber-400 animate-pulse',
    borderClass: 'border-amber-500/30 text-amber-300',
  },
  initializing: {
    label: 'Initializing Agent',
    dotClass: 'bg-amber-400 animate-pulse',
    borderClass: 'border-amber-500/30 text-amber-300',
  },
  listening: {
    label: 'Listening',
    dotClass: 'bg-emerald-400 animate-pulse',
    borderClass: 'border-emerald-500/40 text-emerald-300',
  },
  thinking: {
    label: 'Thinking / Tool Call',
    dotClass: 'bg-sky-400 animate-pulse',
    borderClass: 'border-sky-500/40 text-sky-300',
  },
  speaking: {
    label: 'Speaking (Streaming TTS)',
    dotClass: 'bg-emerald-500',
    borderClass: 'border-emerald-500/50 text-emerald-200',
  },
  interrupted: {
    label: 'Interrupted (Barge-In)',
    dotClass: 'bg-rose-400',
    borderClass: 'border-rose-500/40 text-rose-300',
  },
};

export const LiveConversation: React.FC<LiveConversationProps> = ({
  agentState,
  setAgentState,
  detectedLanguage,
  setDetectedLanguage,
  transcripts,
  onAddTranscript,
  booking,
  onBookingConfirmed,
  onTelemetryUpdate,
}) => {
  const [connection, setConnection] = useState<TokenResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micPermission, setMicPermission] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [callerName, setCallerName] = useState('Evaluator');
  const [accessCode, setAccessCode] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  const startSession = async () => {
    setError(null);
    setAgentState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission('granted');
    } catch {
      setMicPermission('denied');
      setAgentState('disconnected');
      setError(
        'Microphone permission was denied or no audio input device was found. Please allow microphone access in your browser site settings and retry.'
      );
      return;
    }

    try {
      const res = await fetch('/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantName: callerName,
          ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {}),
        }),
      });
      const data = (await res.json()) as TokenResponse;
      if (!res.ok || !data.token || !data.serverUrl) {
        setAgentState('disconnected');
        setError(
          data.error ||
            'Token endpoint returned an error. Ensure LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET are configured on the server.'
        );
        return;
      }
      try {
        const parsedUrl = new URL(data.serverUrl);
        if (parsedUrl.protocol !== 'wss:' && parsedUrl.protocol !== 'ws:') {
          throw new Error('Invalid protocol');
        }
      } catch {
        setAgentState('disconnected');
        setError(
          'Token endpoint returned an invalid LiveKit serverUrl. Expected a valid wss:// or ws:// WebSocket URL.'
        );
        return;
      }
      setConnection(data);
    } catch {
      setAgentState('disconnected');
      setError(
        'Could not reach /api/token. Start the local token server (`npm run token-server` inside frontend/) or deploy with Vercel.'
      );
    }
  };

  const endSession = () => {
    setConnection(null);
    setAgentState('disconnected');
  };

  const badge = STATE_BADGE[agentState];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left column: Call Controls, Waveform, Clinic State */}
      <div className="lg:col-span-5 flex flex-col gap-5">
        <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
                WebRTC Voice Session
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Northstar Medical Centre — Bilingual Receptionist
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-medium border bg-[#0d0f11] ${badge.borderClass}`}
            >
              <span className={`w-2 h-2 rounded-full ${badge.dotClass}`} />
              {badge.label}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4 text-xs">
            <div className="rounded-lg border border-zinc-800 bg-[#0d0f11] p-3">
              <div className="text-zinc-500 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                Detected Language
              </div>
              <div className="mt-1 font-mono text-sm font-medium text-zinc-100 uppercase">
                {detectedLanguage}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-[#0d0f11] p-3">
              <div className="text-zinc-500 flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                Microphone
              </div>
              <div className="mt-1 font-mono text-sm font-medium text-zinc-100 capitalize">
                {micPermission}
              </div>
            </div>
          </div>

          {!connection ? (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="caller-name"
                  className="block text-xs font-medium text-zinc-400 mb-1"
                >
                  Demo Caller Label
                </label>
                <input
                  id="caller-name"
                  type="text"
                  value={callerName}
                  onChange={(e) => setCallerName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#0d0f11] px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/60"
                  placeholder="Evaluator"
                />
              </div>
              <div>
                <label
                  htmlFor="demo-access-code"
                  className="block text-xs font-medium text-zinc-400 mb-1"
                >
                  Demo Access Code
                </label>
                <input
                  id="demo-access-code"
                  type="password"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#0d0f11] px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/60"
                  placeholder="Required on hosted deployment"
                />
              </div>
              <button
                type="button"
                onClick={startSession}
                disabled={agentState === 'connecting'}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white transition-colors cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                {agentState === 'connecting' ? 'Connecting...' : 'Start Voice Call'}
              </button>
            </div>
          ) : (
            <LiveKitRoom
              audio={true}
              video={false}
              token={connection.token}
              serverUrl={connection.serverUrl}
              connect={true}
              options={{
                audioCaptureDefaults: {
                  echoCancellation: true,
                  noiseSuppression: true,
                  autoGainControl: true,
                },
              }}
              onDisconnected={endSession}
              onError={(err) => {
                setError(`LiveKit connection error: ${err.message}`);
                endSession();
              }}
              className="space-y-4"
            >
              <ConnectedRoomPanel
                roomName={connection.roomName}
                onEndSession={endSession}
                setAgentState={setAgentState}
                setDetectedLanguage={setDetectedLanguage}
                onAddTranscript={onAddTranscript}
                onBookingConfirmed={onBookingConfirmed}
                onTelemetryUpdate={onTelemetryUpdate}
              />
              <RoomAudioRenderer />
              <StartAudio label="Click to enable agent audio playback" />
            </LiveKitRoom>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{error}</div>
            </div>
          )}
        </div>

        {/* Appointment Confirmation Card */}
        <div className="rounded-xl border border-zinc-800/90 bg-[#14171a] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-emerald-400" />
              Appointment State
            </h3>
            {booking && (
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {booking.reference_id}
              </span>
            )}
          </div>

          {booking ? (
            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
              <div>
                <dt className="text-zinc-500">Patient</dt>
                <dd className="text-zinc-100 font-medium mt-0.5">{booking.patient_name}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Phone (Demo)</dt>
                <dd className="text-zinc-100 font-mono mt-0.5">{booking.phone}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Department</dt>
                <dd className="text-zinc-100 font-medium mt-0.5">{booking.department}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Doctor</dt>
                <dd className="text-zinc-100 font-medium mt-0.5">{booking.doctor}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Date</dt>
                <dd className="text-zinc-100 font-mono mt-0.5">{booking.date}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Slot Time</dt>
                <dd className="text-zinc-100 font-mono mt-0.5">{booking.time}</dd>
              </div>
            </dl>
          ) : (
            <div className="text-xs text-zinc-400 space-y-2">
              <p>No confirmed booking in the current session yet.</p>
              <div className="rounded-lg border border-zinc-800/80 bg-[#0d0f11] p-3 text-zinc-400 space-y-1">
                <div className="text-zinc-300 font-medium">Available Demo Doctors</div>
                <div>• Cardiology — Dr. Sharma</div>
                <div>• General Medicine — Dr. Mehta</div>
                <div>• Dermatology — Dr. Roy</div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-[#14171a] p-4 text-xs text-zinc-400 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Fictional demonstration clinic only. Do not share real medical records or personal
            health data. Try switching between English, Hindi, and Hinglish mid-call, or
            interrupting the receptionist mid-sentence.
          </p>
        </div>
      </div>

      {/* Right column: Live Transcription & Conversation History */}
      <div className="lg:col-span-7 rounded-xl border border-zinc-800/90 bg-[#14171a] flex flex-col min-h-[520px] max-h-[680px]">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-zinc-100 uppercase">
              Live Conversation Transcript
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Real-time STT &amp; receptionist turns streamed over LiveKit
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-500">
            {transcripts.length} {transcripts.length === 1 ? 'message' : 'messages'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {transcripts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 px-6">
              <Volume2 className="w-8 h-8 text-zinc-600 mb-3" />
              <p className="text-sm text-zinc-300 font-medium">Ready for live voice session</p>
              <p className="text-xs text-zinc-500 mt-1 max-w-md">
                Click <span className="text-emerald-400">Start Voice Call</span> to connect via
                WebRTC. Try: &ldquo;Hi, I want to book an appointment with a cardiologist&rdquo;
                or &ldquo;Mujhe kal Dr. Sharma se appointment leni hai.&rdquo;
              </p>
            </div>
          ) : (
            transcripts.map((item) => (
              <div
                key={item.id}
                className={`flex flex-col ${
                  item.speaker === 'patient'
                    ? 'items-end'
                    : item.speaker === 'system'
                    ? 'items-center'
                    : 'items-start'
                }`}
              >
                {item.speaker === 'system' ? (
                  <div className="text-[11px] font-mono text-zinc-500 bg-[#0d0f11] border border-zinc-800 px-3 py-1 rounded-full">
                    {item.text}
                  </div>
                ) : (
                  <div
                    className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed border ${
                      item.speaker === 'patient'
                        ? 'bg-emerald-950/30 border-emerald-500/30 text-zinc-100'
                        : 'bg-[#0d0f11] border-zinc-800 text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1 text-[11px] font-mono text-zinc-400">
                      <span className="uppercase">
                        {item.speaker === 'patient' ? 'Caller' : 'Receptionist'}
                      </span>
                      <span>•</span>
                      <span>{item.timestamp}</span>
                      {item.language && (
                        <>
                          <span>•</span>
                          <span className="text-emerald-400 uppercase">{item.language}</span>
                        </>
                      )}
                    </div>
                    <p>{item.text}</p>
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={transcriptEndRef} />
        </div>
      </div>
    </div>
  );
};

interface ConnectedRoomPanelProps {
  roomName: string;
  onEndSession: () => void;
  setAgentState: (state: AgentPipelineState) => void;
  setDetectedLanguage: (lang: string) => void;
  onAddTranscript: (entry: TranscriptEntry) => void;
  onBookingConfirmed: (booking: BookingDetails) => void;
  onTelemetryUpdate: (event: TelemetryEvent, summary: TelemetrySummary) => void;
}

const ConnectedRoomPanel: React.FC<ConnectedRoomPanelProps> = ({
  roomName,
  onEndSession,
  setAgentState,
  setDetectedLanguage,
  onAddTranscript,
  onBookingConfirmed,
  onTelemetryUpdate,
}) => {
  const { state, audioTrack, agentTranscriptions } = useVoiceAssistant();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (state === 'listening' || state === 'thinking' || state === 'speaking' || state === 'initializing') {
      setAgentState(state);
    }
  }, [state, setAgentState]);

  useEffect(() => {
    for (const t of agentTranscriptions) {
      if (t.final && !seenIdsRef.current.has(t.id)) {
        seenIdsRef.current.add(t.id);
        onAddTranscript({
          id: `agent-${t.id}`,
          speaker: 'receptionist',
          text: t.text,
          timestamp: new Date().toLocaleTimeString(),
          isFinal: true,
        });
      }
    }
  }, [agentTranscriptions, onAddTranscript]);

  useDataChannel('telemetry', (msg) => {
    try {
      const decoded = JSON.parse(new TextDecoder().decode(msg.payload)) as {
        kind?: string;
        event?: TelemetryEvent;
        summary?: TelemetrySummary;
      };
      if (decoded.kind === 'telemetry_snapshot' && decoded.event && decoded.summary) {
        onTelemetryUpdate(decoded.event, decoded.summary);
        if (decoded.event.event_type === 'interruption_detected') {
          setAgentState('interrupted');
        }
        if (decoded.event.event_type === 'final_transcript_received') {
          const text = String(decoded.event.details?.text || '');
          const lang = String(decoded.event.details?.language || 'en');
          setDetectedLanguage(lang);
          if (text) {
            onAddTranscript({
              id: `user-${decoded.event.turn_id}-${decoded.event.timestamp_ms}`,
              speaker: 'patient',
              text,
              timestamp: new Date().toLocaleTimeString(),
              language: lang,
              isFinal: true,
            });
          }
        }
        if (decoded.event.event_type === 'booking_confirmed' && decoded.event.details?.appointment) {
          onBookingConfirmed(decoded.event.details.appointment as BookingDetails);
        }
      }
    } catch {
      // Ignore malformed data messages
    }
  });

  const toggleMic = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-800 bg-[#0d0f11] p-4 flex flex-col items-center justify-center min-h-[104px]">
        <BarVisualizer
          state={state}
          trackRef={audioTrack}
          barCount={9}
          className="h-12 w-full [--lk-fg:#10b981] [--lk-bg:#1f2937]"
        />
        <div className="mt-2 font-mono text-[11px] text-zinc-500">
          Room: <span className="text-zinc-300">{roomName}</span>
        </div>
      </div>

      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={toggleMic}
          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            isMicrophoneEnabled
              ? 'border-zinc-700 bg-[#0d0f11] text-zinc-200 hover:border-zinc-600'
              : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
          }`}
        >
          {isMicrophoneEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          {isMicrophoneEnabled ? 'Mute Mic' : 'Unmute Mic'}
        </button>

        <button
          type="button"
          onClick={onEndSession}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600/90 hover:bg-rose-600 px-3 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" />
          End Call
        </button>
      </div>
    </div>
  );
};
