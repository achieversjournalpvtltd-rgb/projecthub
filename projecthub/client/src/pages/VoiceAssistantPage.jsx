import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, MicOff, VolumeX, Send, Trash2, Terminal } from 'lucide-react';
import api from '../services/api';
import {
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
  speakText,
  stopSpeaking,
} from '../voice/voiceEngine';
import { formatDateTime } from '../utils/formatters';

const COMMAND_GROUPS = [
  {
    title: 'Project Commands',
    items: [
      'Create a new project',
      'Show all my projects',
      'Show active projects',
      'Show completed projects',
      'Show delayed projects',
      'How many active projects do I have?',
      'Which project is delayed?',
      'What is my project progress?',
      'Show project details',
    ],
  },
  {
    title: 'Task & Repository Commands',
    items: [
      'Create a new task',
      'Show my pending tasks',
      'Show completed tasks',
      'What tasks are due today?',
      'Mark my current task as completed',
      'Open code repository',
      'Open GitHub repository',
    ],
  },
  {
    title: 'Reports & Navigation',
    items: [
      'Generate project report',
      'How many projects are completed?',
      'Which project has the nearest deadline?',
      'Show team performance',
      'Go to dashboard',
      'Open task management',
      'Open reports',
    ],
  },
];

export default function VoiceAssistantPage() {
  const navigate = useNavigate();
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('projecthub_voice_history') || '[]');
    } catch {
      return [];
    }
  });
  const recRef = useRef(null);
  const supported = isSpeechRecognitionSupported();

  useEffect(() => {
    const sync = () => {
      try {
        setHistory(JSON.parse(localStorage.getItem('projecthub_voice_history') || '[]'));
      } catch {
        setHistory([]);
      }
    };
    window.addEventListener('projecthub_voice_history_updated', sync);
    return () => window.removeEventListener('projecthub_voice_history_updated', sync);
  }, []);

  const runCommand = async (cmd) => {
    const clean = cmd.trim();
    if (!clean) return;
    setProcessing(true);
    setErrorMsg('');
    try {
      const { data } = await api.post('/assistant/voice', { transcript: clean });
      const entry = {
        id: Date.now(),
        command: clean,
        reply: data.replyText,
        timestamp: new Date().toISOString(),
        route: data.action?.route || null,
      };
      const updated = [entry, ...history].slice(0, 30);
      setHistory(updated);
      localStorage.setItem('projecthub_voice_history', JSON.stringify(updated));

      speakText(data.replyText, {
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      });

      if (data.action?.route) navigate(data.action.route);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Command failed.');
    } finally {
      setProcessing(false);
    }
  };

  const toggleMic = () => {
    if (!supported) {
      setErrorMsg('Web Speech API is not supported in this browser. Use the command input or quick buttons.');
      return;
    }
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const rec = createSpeechRecognizer({
      onResult: (t) => {
        setListening(false);
        runCommand(t);
      },
      onError: (msg) => {
        setListening(false);
        setErrorMsg(msg);
      },
      onEnd: () => setListening(false),
    });
    if (rec) {
      recRef.current = rec;
      setListening(true);
      rec.start();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Voice Assistant Console</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Control ProjectHub hands-free with Web Speech Recognition & Speech Synthesis backed by live MongoDB data.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {speaking && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setSpeaking(false);
              }}
              className="btn-secondary text-rose-500"
            >
              <VolumeX className="w-4 h-4" />
              Stop Speaking
            </button>
          )}
          <button
            type="button"
            onClick={toggleMic}
            className={`btn-primary ${listening ? 'from-rose-600 to-pink-600 animate-pulse' : ''}`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {listening ? 'Listening...' : 'Start Voice Command'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">
          {errorMsg}
        </div>
      )}

      {/* Text Command Fallback */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const c = commandInput;
          setCommandInput('');
          runCommand(c);
        }}
        className="card-surface p-4 flex gap-3"
      >
        <input
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder="Type or click any voice command below to execute..."
          className="input-field flex-1"
        />
        <button type="submit" disabled={processing || !commandInput.trim()} className="btn-primary">
          <Send className="w-4 h-4" />
          Execute
        </button>
      </form>

      {/* Supported Commands */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {COMMAND_GROUPS.map((g) => (
          <div key={g.title} className="card-surface p-5 space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-500" />
              {g.title}
            </h3>
            <div className="flex flex-wrap gap-2">
              {g.items.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => runCommand(cmd)}
                  className="text-left text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-600 hover:text-white dark:bg-navy-900 dark:hover:bg-indigo-600 border border-slate-200 dark:border-slate-800 transition-colors"
                >
                  &ldquo;{cmd}&rdquo;
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Interaction History */}
      <div className="card-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Voice Interaction History</h3>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                localStorage.removeItem('projecthub_voice_history');
              }}
              className="text-xs text-rose-500 hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No voice commands recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {history.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
              >
                <div className="flex justify-between">
                  <span className="font-semibold text-indigo-500">&ldquo;{item.command}&rdquo;</span>
                  <span className="text-[11px] text-slate-400">{formatDateTime(item.timestamp)}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-200">{item.reply}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
