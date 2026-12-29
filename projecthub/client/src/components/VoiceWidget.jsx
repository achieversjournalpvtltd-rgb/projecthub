import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  VolumeX,
  Send,
  X,
  MessageSquare,
  Loader2,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../services/api';
import {
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
  speakText,
  stopSpeaking,
} from '../voice/voiceEngine';

export default function VoiceWidget() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingConfirmCommand, setPendingConfirmCommand] = useState(null);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('projecthub_voice_history') || '[]');
    } catch {
      return [];
    }
  });

  const recognizerRef = useRef(null);
  const supported = isSpeechRecognitionSupported();

  useEffect(() => {
    localStorage.setItem('projecthub_voice_history', JSON.stringify(history.slice(0, 30)));
    window.dispatchEvent(new Event('projecthub_voice_history_updated'));
  }, [history]);

  useEffect(() => {
    return () => {
      if (recognizerRef.current) {
        try {
          recognizerRef.current.abort();
        } catch {
          // ignore
        }
      }
      stopSpeaking();
    };
  }, []);

  const executeCommand = async (transcript, confirmed = false) => {
    const clean = transcript.trim();
    if (!clean) return;
    setErrorMsg('');
    setProcessing(true);

    try {
      const { data } = await api.post('/assistant/voice', { transcript: clean, confirmed });

      const entry = {
        id: Date.now(),
        command: clean,
        reply: data.replyText,
        timestamp: new Date().toISOString(),
        route: data.action?.route || null,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 30));

      if (data.requiresConfirmation) {
        setPendingConfirmCommand(clean);
      } else {
        setPendingConfirmCommand(null);
      }

      speakText(data.replyText, {
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      });

      if (data.action?.refresh) {
        window.dispatchEvent(new Event('projecthub_data_updated'));
      }
      if (data.action?.route) {
        navigate(data.action.route);
      }
      if (data.action?.externalUrl) {
        window.open(data.action.externalUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Unable to process voice command.');
    } finally {
      setProcessing(false);
    }
  };

  const startListening = () => {
    setErrorMsg('');
    setOpen(true);

    if (!supported) {
      setErrorMsg('Web Speech Recognition is unavailable in this browser. Type your command below.');
      return;
    }

    if (listening && recognizerRef.current) {
      recognizerRef.current.stop();
      setListening(false);
      return;
    }

    const rec = createSpeechRecognizer({
      onResult: (transcript) => {
        setListening(false);
        executeCommand(transcript);
      },
      onError: (msg) => {
        setListening(false);
        setErrorMsg(msg);
      },
      onEnd: () => setListening(false),
    });

    if (rec) {
      recognizerRef.current = rec;
      setListening(true);
      try {
        rec.start();
      } catch {
        setListening(false);
        setErrorMsg('Could not start microphone capture.');
      }
    }
  };

  const handleTextSubmit = (e) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    const cmd = textInput;
    setTextInput('');
    executeCommand(cmd);
  };

  const handleStopSpeaking = () => {
    stopSpeaking();
    setSpeaking(false);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.95 }}
            className="w-[340px] sm:w-[380px] card-surface shadow-2xl overflow-hidden border border-indigo-500/30"
          >
            <div className="px-4 py-3 bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-slate-200" />
                <div>
                  <p className="text-sm font-semibold leading-tight">Voice Assistant</p>
                  <p className="text-[11px] text-slate-300 dark:text-indigo-100">
                    {listening
                      ? 'Listening...'
                      : processing
                      ? 'Processing command...'
                      : speaking
                      ? 'Speaking response...'
                      : 'Click mic or type a command'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {speaking && (
                  <button
                    type="button"
                    onClick={handleStopSpeaking}
                    className="p-1.5 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-white text-xs flex items-center gap-1"
                    title="Stop speaking"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                  aria-label="Close voice panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-3 max-h-80 overflow-y-auto bg-slate-50/60 dark:bg-navy-900/80">
              {listening && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-600 dark:text-indigo-300 text-xs font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                  Listening for your command...
                </div>
              )}

              {processing && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-600 dark:text-cyan-300 text-xs font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Querying live ProjectHub data...
                </div>
              )}

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs">
                  {errorMsg}
                </div>
              )}

              {pendingConfirmCommand && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4" />
                    Sensitive action requires explicit confirmation
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Please use the dedicated project/team controls directly to confirm destructive changes.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPendingConfirmCommand(null)}
                    className="text-xs font-medium text-indigo-500 hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {history.length === 0 ? (
                <div className="text-xs text-slate-600 dark:text-slate-400 space-y-2 py-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-200">
                    Speak details and I&apos;ll execute it directly:
                  </p>
                  <div className="space-y-1.5">
                    {[
                      'Create project Client Portal, priority High, quotation 25000 USD, due in 30 days',
                      'Create task Build Login Page for Client Portal priority High due in 5 days',
                      'Update quotation for Client Portal to 30000 USD approved',
                      'Mark stage Development as completed for Client Portal',
                    ].map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => executeCommand(example)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-indigo-500 text-[11px] transition-colors"
                      >
                        &ldquo;{example}&rdquo;
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {history.slice(0, 6).map((item) => (
                    <div key={item.id} className="space-y-1 text-xs">
                      <div className="bg-indigo-600 text-white px-3 py-1.5 rounded-xl rounded-tr-sm ml-6">
                        {item.command}
                      </div>
                      <div className="bg-white dark:bg-navy-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl rounded-tl-sm mr-4 text-slate-700 dark:text-slate-200">
                        {item.reply}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleTextSubmit}
              className="p-2.5 border-t border-slate-200 dark:border-slate-700 flex items-center gap-2 bg-white dark:bg-navy-800"
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={supported ? 'Type command fallback...' : 'Enter voice command...'}
                className="flex-1 text-xs px-3 py-2 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <button
                type="submit"
                disabled={processing || !textInput.trim()}
                className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
                title="Send command"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={startListening}
                className={`p-2 rounded-xl text-white transition-colors ${
                  listening ? 'bg-rose-600 animate-pulse' : 'bg-cyan-600 hover:bg-cyan-500'
                }`}
                title={listening ? 'Stop listening' : 'Start voice recognition'}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-2">
        {speaking && !open && (
          <button
            type="button"
            onClick={handleStopSpeaking}
            className="px-3 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg flex items-center gap-1.5 text-xs font-medium"
          >
            <VolumeX className="w-4 h-4" />
            Stop Speaking
          </button>
        )}

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="w-11 h-11 rounded-full bg-white dark:bg-navy-800 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-indigo-500 transition-all"
          title="Open Voice Assistant Drawer"
        >
          <MessageSquare className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={startListening}
          className={`w-12 h-12 rounded-full shadow-lg flex items-center justify-center text-white transition-all ${
            listening
              ? 'bg-rose-600 ring-4 ring-rose-500/30 animate-pulse'
              : 'bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500'
          }`}
          title="Activate Voice Assistant"
          aria-label="Voice Assistant Microphone"
        >
          {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}
