import React, { useEffect, useState } from 'react';
import { Bot, Send, Sparkles } from 'lucide-react';
import api from '../services/api';

const QUICK_PROMPTS = [
  'Summarize overall project progress',
  'Identify delayed projects and deadline risks',
  'Suggest task priorities for my team',
  'Generate a weekly executive progress report',
];

export default function AiAssistantPage() {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Hello! I am the ProjectHub AI Assistant. Ask me about project progress, delayed timelines, task priorities, or weekly status reports — all grounded in your authorized MongoDB project records.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(res.data.projects || []));
  }, []);

  const sendMessage = async (text) => {
    const prompt = text.trim();
    if (!prompt || loading) return;

    setMessages((prev) => [...prev, { role: 'user', content: prompt }]);
    setInput('');
    setLoading(true);

    try {
      const { data } = await api.post('/assistant/chat', {
        message: prompt,
        projectId: selectedProjectId,
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: data.reply, source: data.source },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err.response?.data?.message || 'Unable to generate AI insight right now.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Bot className="w-6 h-6 text-indigo-500" />
            AI Project Assistant
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Powered by server-side Gemini API & live MongoDB analytics (API key protected on backend).
          </p>
        </div>

        <select
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="input-field max-w-xs"
        >
          <option value="">All Authorized Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name} ({p.projectId})
            </option>
          ))}
        </select>
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendMessage(q)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-indigo-500/10 hover:bg-indigo-600 text-indigo-600 dark:text-cyan-300 hover:text-white border border-indigo-500/20 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {q}
          </button>
        ))}
      </div>

      {/* Conversation Card */}
      <div className="card-surface flex flex-col h-[520px] overflow-hidden">
        <div className="flex-1 p-5 overflow-y-auto space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-xs text-slate-400 animate-pulse">
              Analyzing MongoDB project telemetry...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about project risks, delayed stages, or weekly summaries..."
            className="input-field flex-1"
          />
          <button type="submit" disabled={loading || !input.trim()} className="btn-primary">
            <Send className="w-4 h-4" />
            Ask AI
          </button>
        </form>
      </div>
    </div>
  );
}
