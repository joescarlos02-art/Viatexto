import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, PhoneOff, Volume2, Radio, Send } from 'lucide-react';
import { getAuthToken } from '../lib/api';

interface LiveVoiceMentorProps {
  scriptId: string;
  scriptTitle: string;
  sceneHeading: string;
  sceneText: string;
  defaultVoice?: string;
}

interface VoiceTurn {
  id: string;
  speaker: 'user' | 'mentor';
  text: string;
}

const VOICE_OPTIONS = [
  { id: 'Zephyr', label: 'Zephyr (Equilibrada)' },
  { id: 'Kore', label: 'Kore (Firme)' },
  { id: 'Puck', label: 'Puck (Expressiva)' },
  { id: 'Charon', label: 'Charon (Grave)' },
  { id: 'Fenrir', label: 'Fenrir (Direta)' },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function LiveVoiceMentor({
  scriptId,
  scriptTitle,
  sceneHeading,
  sceneText,
  defaultVoice = 'Zephyr',
}: LiveVoiceMentorProps) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [muted, setMuted] = useState(false);
  const [voiceName, setVoiceName] = useState(defaultVoice);
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [quickNote, setQuickNote] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mutedRef = useRef<boolean>(false);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVoiceName(defaultVoice);
  }, [defaultVoice]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  const clearPlaybackQueue = () => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsSpeaking(false);
  };

  const stopSession = () => {
    clearPlaybackQueue();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setStatus('idle');
    setMuted(false);
    setIsSpeaking(false);
  };

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const scheduleAudioChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const float32 = pcm16Base64ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    setIsSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsSpeaking(false);
      }
    };
  };

  const appendTranscript = (speaker: 'user' | 'mentor', delta: string) => {
    const clean = delta.trim();
    if (!clean) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const merged = `${last.text} ${clean}`.replace(/\s+/g, ' ').trim();
        return [...prev.slice(0, -1), { ...last, text: merged }];
      }
      return [...prev, { id: `${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  };

  const startSession = async () => {
    setError(null);
    const token = getAuthToken();
    if (!token) {
      setError('Faça login com sua conta Google para iniciar a conversa por voz.');
      return;
    }

    setStatus('connecting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${wsProto}//${window.location.host}/ws/live-mentor?token=${encodeURIComponent(token)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            scriptId,
            scriptTitle,
            sceneHeading,
            sceneText,
            voiceName,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            audio?: string;
            text?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            setStatus('live');
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (audioEvent) => {
              if (mutedRef.current) return;
              const socket = wsRef.current;
              if (!socket || socket.readyState !== WebSocket.OPEN) return;
              const channelData = audioEvent.inputBuffer.getChannelData(0);
              const base64 = float32ToPcm16Base64(channelData);
              socket.send(JSON.stringify({ type: 'audio', audio: base64 }));
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
            return;
          }

          if (msg.type === 'audio' && msg.audio) {
            scheduleAudioChunk(msg.audio);
            return;
          }

          if (msg.type === 'interrupted') {
            clearPlaybackQueue();
            return;
          }

          if (msg.type === 'inputTranscript' && msg.text) {
            appendTranscript('user', msg.text);
            return;
          }

          if (msg.type === 'outputTranscript' && msg.text) {
            appendTranscript('mentor', msg.text);
            return;
          }

          if (msg.type === 'error') {
            setError(msg.message || 'Erro na conexão de voz.');
            stopSession();
            return;
          }

          if (msg.type === 'closed') {
            stopSession();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setError('Não foi possível conectar à sessão de voz em tempo real.');
        stopSession();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          stopSession();
        }
      };
    } catch (err: any) {
      setError(
        err?.name === 'NotAllowedError'
          ? 'Permissão de microfone negada. Libere o microfone no navegador para conversar por voz.'
          : err?.message || 'Não foi possível iniciar o áudio do microfone.'
      );
      stopSession();
    }
  };

  const handleSendTextNudge = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickNote.trim();
    if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text }));
    appendTranscript('user', text);
    setQuickNote('');
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-3.5 border-b border-[#DFD9CC] dark:border-[#24242B] space-y-2.5 bg-[#FAF8F4] dark:bg-[#111115]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#141413] dark:text-[#F2EFE9] truncate">
              Mentor por Voz ao Vivo
            </p>
            <p className="text-[11px] text-[#78746A] dark:text-[#847F75] truncate">
              Cena ativa: {sceneHeading || 'Roteiro completo'}
            </p>
          </div>
          <select
            value={voiceName}
            disabled={status !== 'idle'}
            onChange={(e) => setVoiceName(e.target.value)}
            className="text-[11px] px-2 py-1 rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-white dark:bg-[#16161B] text-[#141413] dark:text-[#F2EFE9] disabled:opacity-60"
            aria-label="Selecionar voz do mentor"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {status === 'idle' ? (
            <button
              type="button"
              onClick={startSession}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Iniciar conversa por voz</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMuted((prev) => !prev)}
                disabled={status !== 'live'}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  muted
                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    : 'border-[#CDC6B6] dark:border-[#32323C] bg-white dark:bg-[#16161B] text-[#141413] dark:text-[#F2EFE9]'
                }`}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{muted ? 'Microfone mudo' : 'Ouvindo você'}</span>
              </button>
              <button
                type="button"
                onClick={stopSession}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md bg-red-600 hover:bg-red-700 text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Encerrar</span>
              </button>
            </>
          )}
        </div>

        {status !== 'idle' && (
          <div className="flex items-center justify-between text-[11px] text-[#54514A] dark:text-[#B0ABA1] pt-0.5">
            <span className="inline-flex items-center gap-1.5">
              {isSpeaking ? (
                <Volume2 className="w-3.5 h-3.5 text-[#9A6B2F] dark:text-[#D4A862]" />
              ) : (
                <Radio className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {status === 'connecting'
                  ? 'Conectando canal de áudio...'
                  : isSpeaking
                  ? 'Mentor falando (você pode interromper falando)'
                  : muted
                  ? 'Microfone silenciado'
                  : 'Canal aberto — fale naturalmente sobre sua cena'}
              </span>
            </span>
          </div>
        )}

        {error && (
          <p className="text-[11px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-md px-2.5 py-2 leading-relaxed">
            {error}
          </p>
        )}
      </div>

      {/* Live Transcript */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-2.5">
        {turns.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#CDC6B6] dark:border-[#32323C] p-4 text-xs text-[#78746A] dark:text-[#847F75] space-y-2 leading-relaxed">
            <p className="font-medium text-[#141413] dark:text-[#F2EFE9]">
              Debate dramatúrgico em tempo real
            </p>
            <p>
              Inicie a chamada para testar diálogos em voz alta, destravar conflitos da cena ativa e
              receber orientação imediata enquanto escreve.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-md px-3 py-2 text-xs leading-relaxed ${
                turn.speaker === 'user'
                  ? 'bg-[#141413] dark:bg-[#F2EFE9] text-[#F5F2EB] dark:text-[#111110] ml-6'
                  : 'bg-[#FAF8F4] dark:bg-[#19191F] text-[#141413] dark:text-[#EDE9E0] mr-4 border border-[#DFD9CC] dark:border-[#26262D]'
              }`}
            >
              <p className="text-[10px] font-semibold opacity-75 mb-0.5">
                {turn.speaker === 'user' ? 'Você' : 'Mentor'}
              </p>
              <p>{turn.text}</p>
            </div>
          ))
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Optional text cue during active voice session */}
      {status === 'live' && (
        <form
          onSubmit={handleSendTextNudge}
          className="p-2.5 border-t border-[#DFD9CC] dark:border-[#24242B] flex items-center gap-2"
        >
          <input
            type="text"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            placeholder="Ou envie uma nota rápida por texto..."
            className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
          />
          <button
            type="submit"
            disabled={!quickNote.trim()}
            className="p-1.5 rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-40 cursor-pointer"
            aria-label="Enviar nota de texto para a sessão de voz"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </div>
  );
}
