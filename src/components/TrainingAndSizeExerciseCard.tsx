import React from 'react';
import { Award, CheckCircle2, Dumbbell, ShieldCheck } from 'lucide-react';
import type { ActivityLevel, DogBreed, PetProfile } from '../types';
import { getTrainingAndExercisePlan } from '../utils/trainingRecommendations';

interface TrainingAndSizeExerciseCardProps {
  pet: PetProfile;
  breed?: DogBreed;
  onChangeActivityLevel?: (level: ActivityLevel) => void;
}

const ACTIVITY_OPTIONS: Array<{ value: ActivityLevel; label: string }> = [
  { value: 'sedentario', label: 'Sedentário' },
  { value: 'moderado', label: 'Moderado' },
  { value: 'ativo', label: 'Ativo' },
  { value: 'atleta', label: 'Atleta' },
];

export const TrainingAndSizeExerciseCard: React.FC<TrainingAndSizeExerciseCardProps> = ({
  pet,
  breed,
  onChangeActivityLevel,
}) => {
  const plan = getTrainingAndExercisePlan(pet, breed);

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-[#1F3A5F]">
        <div>
          <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Treinamento &amp; Exercícios por Porte — {pet.name}
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            Nível {plan.activityLabel} · {plan.sizeLabel} · {plan.breedName}
          </p>
        </div>

        {onChangeActivityLevel && (
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0A1830] border border-slate-200 dark:border-[#2A4A75]"
            role="group"
            aria-label="Nível de atividade do cão"
          >
            {ACTIVITY_OPTIONS.map((opt) => {
              const active = pet.activityLevel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeActivityLevel(opt.value)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#D4AF37] text-[#08152A] font-semibold shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Short Training Tips Based on Activity Level */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Award className="w-4 h-4 text-[#9A7409] dark:text-[#FFD966]" />
          <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Dicas Curtas de Treinamento ({plan.activityLabel})
          </h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {plan.trainingTips.map((tip) => (
            <article
              key={tip.id}
              className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="text-[11px] font-medium text-[#9A7409] dark:text-[#FFD966] tabular-nums">
                  {tip.durationLabel}
                </div>
                <h5 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                  {tip.title}
                </h5>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tip.description}
                </p>
              </div>
              <div className="pt-2 border-t border-slate-200/70 dark:border-[#1F3A5F] flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Treino positivo adaptado ao ritmo atual</span>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Size-Specific Exercise Suggestions */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
          <div className="flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-[#9A7409] dark:text-[#FFD966]" />
            <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Exercícios Específicos para {plan.sizeLabel}
            </h4>
          </div>
        </div>

        <p className="mb-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {plan.breedExerciseSummary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {plan.sizeExercises.map((ex) => (
            <article
              key={ex.id}
              className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 space-y-2"
            >
              <h5 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {ex.title}
              </h5>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {ex.description}
              </p>
              <div className="pt-2 border-t border-slate-200/70 dark:border-[#1F3A5F] flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>{ex.precaution}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
