import React, { useEffect, useState } from 'react';
import { RotateCcw, Send, Sparkles } from 'lucide-react';
import type { DogBreed, PetProfile } from '../../types';
import { calculatePetMetrics } from '../../utils/pdfReport';

interface IaTabProps {
  pet: PetProfile;
  breed?: DogBreed;
  isOnline: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

export const IaTab: React.FC<IaTabProps> = ({ pet, breed, isOnline }) => {
  const metrics = calculatePetMetrics(pet, breed);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `Olá! Sou a IA Amor de Quatro Patas. Já estou com o perfil de ${pet.name} (${breed?.name || 'SRD'}, ${pet.weightKg} kg, ${pet.ageYears} anos) carregado. Como posso ajudar hoje?`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  useEffect(() => {
    setMessages([
      {
        id: `welcome_${pet.id}`,
        role: 'model',
        text: `Olá! Sou a IA Amor de Quatro Patas. Já estou com o perfil de ${pet.name} (${breed?.name || 'SRD'}, ${pet.weightKg} kg, ${pet.ageYears} anos) carregado. Como posso ajudar hoje?`,
      },
    ]);
    setError(null);
    setLastFailedPrompt(null);
    setInput('');
  }, [pet.id]);

  const suggestions = [
    `Qual a rotina ideal de exercícios para ${pet.name} no calor brasileiro?`,
    `Quais exames preventivos priorizar para ${breed?.name || 'meu cão'} com ${pet.ageYears} anos?`,
    `Como dividir os ${metrics.kibbleGrams}g de ração e estimular a hidratação?`,
  ];

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    if (!isOnline) {
      setError('Você está no modo offline. A consulta à IA requer conexão com a internet.');
      return;
    }

    setError(null);
    setLastFailedPrompt(null);
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          petContext: {
            name: pet.name,
            breed: breed?.name || pet.breedId,
            weightKg: pet.weightKg,
            ageYears: pet.ageYears,
            size: pet.size,
            activityLevel: pet.activityLevel,
            neutered: pet.neutered,
            kcalDay: metrics.kcalDay,
            waterMl: metrics.waterMl,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao consultar assistente.');
      }
      setMessages((prev) => [
        ...prev,
        { id: `m_${Date.now()}`, role: 'model', text: data.reply },
      ]);
    } catch (err: unknown) {
      setLastFailedPrompt(trimmed);
      setError(err instanceof Error ? err.message : 'Falha na comunicação com a IA.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#B88E14] dark:text-[#FFD966]" />
              <span>IA Amor de Quatro Patas</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Orientação preventiva contextualizada para {pet.name} ({breed?.name || 'SRD'}). Não substitui consulta veterinária presencial.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => sendMessage(s)}
              className="text-left text-xs rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] transition"
            >
              {s}
            </button>
          ))}
        </div>

        <div className="space-y-3 max-h-[420px] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#08152A] p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#D4AF37] text-[#08152A] font-medium'
                    : 'bg-white dark:bg-[#122845] border border-slate-200 dark:border-[#1F3A5F] text-slate-800 dark:text-slate-100'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Analisando dados de {pet.name}...
            </div>
          )}
        </div>

        {error && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-300/60 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/20 px-3 py-2">
            <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>
            {lastFailedPrompt && (
              <button
                type="button"
                disabled={loading}
                onClick={() => sendMessage(lastFailedPrompt)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-300 underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Tentar novamente</span>
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="mt-4 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Pergunte algo sobre a saúde de ${pet.name}...`}
            className="flex-1 min-h-[46px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-4 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          />
          <button
            type="submit"
            disabled={loading}
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#08152A] hover:brightness-105 disabled:opacity-50 transition whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>Enviar</span>
          </button>
        </form>
      </section>
    </div>
  );
};
