import React, { useEffect, useState } from 'react';
import { Check, Copy, FileDown, Mail, Share2, X } from 'lucide-react';
import type { AppState, DogBreed, PetProfile } from '../types';
import { calculatePetMetrics, generateWeeklyPdfReport } from '../utils/pdfReport';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  pet: PetProfile;
  breed?: DogBreed;
}

export const ShareModal: React.FC<ShareModalProps> = ({ open, onClose, state, pet, breed }) => {
  const [copied, setCopied] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState(state.user.email || '');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const metrics = calculatePetMetrics(pet, breed);
  const pendingVaccines = state.vaccines.filter((v) => v.petId === pet.id && !v.completed).length;
  const completedRoutines = state.routines.filter(
    (r) => r.petId === pet.id && r.completedToday
  ).length;
  const totalRoutines = state.routines.filter((r) => r.petId === pet.id).length;

  const summaryText = [
    `🐾 Amor de Quatro Patas — Resumo de Saúde de ${pet.name}`,
    `Raça: ${breed?.name || pet.breedId}`,
    `Peso: ${pet.weightKg} kg (${metrics.bmiStatus}) · Idade: ${pet.ageYears} anos`,
    `Meta calórica: ${metrics.kcalDay} kcal/dia (${metrics.kibbleGrams}g ração) · Água: ${metrics.waterMl} ml/dia`,
    `Exercício recomendado: ${metrics.exerciseMin} min/dia`,
    `Rotina hoje: ${completedRoutines}/${totalRoutines} concluídas · Vacinas pendentes: ${pendingVaccines}`,
  ].join('\n');

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Saúde de ${pet.name} — Amor de Quatro Patas`,
          text: summaryText,
        });
      } catch {
        // User cancelled share sheet
      }
    } else {
      await handleCopy();
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleEmailShare = () => {
    const subject = encodeURIComponent(
      `Relatório de Saúde Canina — ${pet.name} (${new Date().toLocaleDateString('pt-BR')})`
    );
    const body = encodeURIComponent(
      `${summaryText}\n\nEnviado via Amor de Quatro Patas — Saúde & Cuidados.`
    );
    const to = encodeURIComponent(recipientEmail.trim());
    window.location.href = `mailto:${to}?subject=${subject}&body=${body}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Compartilhar Resultados de ${pet.name}`}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Compartilhar Resultados de {pet.name}
          </h3>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A3354]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#08152A] p-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-sans">
          {summaryText}
        </pre>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            onClick={handleNativeShare}
            className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#08152A] hover:brightness-105 transition"
          >
            <Share2 className="w-4 h-4" />
            <span>Compartilhar Agora</span>
          </button>

          <button
            onClick={handleCopy}
            className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#1A3354] px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#213F66] transition"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copiado!' : 'Copiar Resumo'}</span>
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#1F3A5F] space-y-2.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Enviar projeto / resumo por E-mail (veterinário ou família)
          </label>
          <div className="flex gap-2">
            <input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="email@exemplo.com"
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
            <button
              onClick={handleEmailShare}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2 text-sm font-semibold text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/25 transition whitespace-nowrap shrink-0"
            >
              <Mail className="w-4 h-4" />
              <span>Enviar E-mail</span>
            </button>
          </div>

          <button
            onClick={() => generateWeeklyPdfReport(state, pet, breed)}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#0A1830] px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A3354] transition"
          >
            <FileDown className="w-4 h-4 text-[#B88E14] dark:text-[#FFD966]" />
            <span>Baixar Relatório Semanal em PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
