import React from 'react';
import { motion } from 'motion/react';
import { FileDown, Share2, Sparkles, ShieldCheck, Cloud } from 'lucide-react';
import type { ActivityLevel, AppState, DogBreed, DogSize, PetProfile, TabId } from '../../types';
import { BRAZIL_DOG_BREEDS } from '../../data/brazilBreeds';
import { calculatePetMetrics, generateWeeklyPdfReport } from '../../utils/pdfReport';

interface PainelTabProps {
  state: AppState;
  pet: PetProfile;
  breed?: DogBreed;
  recordsCount: number;
  cloudSynced: boolean;
  isOnline: boolean;
  onUpdatePet: (patch: Partial<PetProfile>) => void;
  onNavigate: (tab: TabId) => void;
  onOpenShare: () => void;
}

const SIZE_LABELS: Record<DogSize, string> = {
  mini: 'Mini — até 5 kg',
  pequeno: 'Pequeno — 5 a 10 kg',
  medio: 'Médio — 10 a 25 kg',
  grande: 'Grande — 25 a 45 kg',
  gigante: 'Gigante — 45 kg +',
};

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentario: 'Sedentário (passeios curtos)',
  moderado: 'Moderado (passeios diários)',
  ativo: 'Ativo (corridas / brincadeiras intensas)',
  atleta: 'Atleta / Trabalho (alta demanda)',
};

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const PainelTab: React.FC<PainelTabProps> = ({
  state,
  pet,
  breed,
  recordsCount,
  cloudSynced,
  isOnline,
  onUpdatePet,
  onNavigate,
  onOpenShare,
}) => {
  const metrics = calculatePetMetrics(pet, breed);

  const lifeStage =
    pet.ageYears < 1
      ? 'Filhote — fase de crescimento acelerado e imunização'
      : pet.ageYears < 2
      ? 'Jovem — alta energia e consolidação muscular'
      : pet.ageYears < 7
      ? 'Adulto — manutenção metabólica e prevenção anual'
      : 'Sênior — foco em articulações, função renal e check-up semestral';

  return (
    <div className="space-y-6">
      {/* Segunda imagem: nome do aplicativo no início da primeira aba */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT }}
        className="flex flex-col items-center justify-center pt-1 pb-2"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#08152A] px-6 py-4 border border-[#D4AF37]/30 shadow-md flex items-center justify-center">
          <img
            src="/assets/aistudio/file_000000003570820e9732a3d341c3767a_ee7e491b.png"
            alt="Amor de Quatro Patas"
            referrerPolicy="no-referrer"
            className="w-full max-w-[340px] h-auto object-contain"
          />
        </div>
      </motion.div>

      {/* Hero Card */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, delay: 0.04, ease: EASE_OUT }}
        className="relative overflow-hidden rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-br from-[#122845] via-[#173255] to-[#1F3F68] p-6 text-white shadow-lg"
      >
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-[#FFD966] to-transparent" />

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>{breed?.name || 'Raça não selecionada'}</span>
              <span aria-hidden="true">·</span>
              <span>{lifeStage.split(' — ')[0]}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#FFD966]">
                <Cloud className="w-3.5 h-3.5" />
                {cloudSynced ? 'Nuvem sincronizada' : isOnline ? 'Salvo localmente' : 'Modo offline ativo'}
              </span>
              {state.user.e2eeEnabled && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Criptografia E2EE
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              Olá, {state.user.displayName}! Cuidando de {pet.name || 'seu cão'}
            </h1>
            <p className="mt-1 text-sm text-slate-200 max-w-2xl">
              {lifeStage}. {metrics.bmiStatus}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={onOpenShare}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Compartilhar Resultados</span>
            </button>
            <button
              onClick={() => generateWeeklyPdfReport(state, pet, breed)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#08152A]/50 px-4 py-2.5 text-sm font-medium text-[#FFD966] hover:bg-[#08152A]/80 transition whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>Baixar Relatório</span>
            </button>
          </div>
        </div>

        {/* 4-column KPI strip */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { value: String(metrics.kcalDay), label: `kcal/dia (${metrics.kibbleGrams}g)` },
            { value: `${metrics.exerciseMin} min`, label: 'exercício/dia' },
            { value: `${metrics.waterMl} ml`, label: 'água/dia' },
            { value: String(recordsCount), label: 'registros salvos' },
          ].map((kpi, idx) => (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.08 + idx * 0.04, ease: EASE_OUT }}
              className="rounded-xl border border-[#D4AF37]/25 bg-[#08152A]/45 p-3.5 text-center"
            >
              <div className="font-display text-2xl font-bold text-[#FFD966] tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-0.5 text-xs text-slate-300">{kpi.label}</div>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* Main 2-column grid on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Pet Profile Configurator */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: 0.14, ease: EASE_OUT }}
          className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm"
        >
          <div className="flex items-center justify-between gap-4 mb-5">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Perfil de {pet.name || 'seu cão'}
            </h2>
            <button
              onClick={() => onNavigate('racas')}
              className="text-xs font-medium text-[#9A7409] dark:text-[#FFD966] hover:underline whitespace-nowrap"
            >
              Ver enciclopédia de raças →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="pet-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Nome do cão
              </label>
              <input
                id="pet-name"
                type="text"
                value={pet.name}
                onChange={(e) => onUpdatePet({ name: e.target.value })}
                placeholder="Ex: Thor, Luna, Caramelo..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>

            <div>
              <label
                htmlFor="pet-breed"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Raça (CBKC/FCI &amp; SRD)
              </label>
              <select
                id="pet-breed"
                value={pet.breedId}
                onChange={(e) => {
                  const chosen = BRAZIL_DOG_BREEDS.find((b) => b.id === e.target.value);
                  onUpdatePet({
                    breedId: e.target.value,
                    size: chosen ? chosen.size : pet.size,
                  });
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              >
                {BRAZIL_DOG_BREEDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                <span>Peso atual</span>
                <span className="font-mono-num text-sm font-semibold text-[#9A7409] dark:text-[#FFD966]">
                  {pet.weightKg} kg
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={90}
                step={0.5}
                value={pet.weightKg}
                onChange={(e) => onUpdatePet({ weightKg: parseFloat(e.target.value) })}
                className="w-full accent-[#D4AF37] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                <span>Idade</span>
                <span className="font-mono-num text-sm font-semibold text-[#9A7409] dark:text-[#FFD966]">
                  {pet.ageYears} {pet.ageYears === 1 ? 'ano' : 'anos'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={pet.ageYears}
                onChange={(e) => onUpdatePet({ ageYears: parseFloat(e.target.value) })}
                className="w-full accent-[#D4AF37] cursor-pointer"
              />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="pet-size"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Porte
              </label>
              <select
                id="pet-size"
                value={pet.size}
                onChange={(e) => onUpdatePet({ size: e.target.value as DogSize })}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              >
                {(Object.keys(SIZE_LABELS) as DogSize[]).map((sz) => (
                  <option key={sz} value={sz}>
                    {SIZE_LABELS[sz]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="pet-activity"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Nível de atividade
              </label>
              <select
                id="pet-activity"
                value={pet.activityLevel}
                onChange={(e) => onUpdatePet({ activityLevel: e.target.value as ActivityLevel })}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              >
                {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((act) => (
                  <option key={act} value={act}>
                    {ACTIVITY_LABELS[act]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between pt-4 border-t border-slate-100 dark:border-[#1F3A5F]">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Cão castrado
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Ajusta o cálculo metabólico diário (MER) em -10%
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={pet.neutered}
              onClick={() => onUpdatePet({ neutered: !pet.neutered })}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                pet.neutered ? 'bg-[#D4AF37]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  pet.neutered ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </motion.section>

        {/* Right: Contextual Breed Insight & Quick Actions */}
        <aside className="lg:col-span-5 space-y-4">
          {breed && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: 0.18, ease: EASE_OUT }}
              className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm"
            >
              <div className="text-xs font-medium text-[#9A7409] dark:text-[#FFD966]">
                {breed.fciGroup} · {breed.origin}
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-white">
                Cuidados para {breed.name}
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {breed.behavioralTraits}
              </p>
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1F3A5F] text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                <div>
                  <strong className="text-slate-700 dark:text-slate-200">Exercício ideal:</strong>{' '}
                  {breed.exerciseNeeds}
                </div>
                <div>
                  <strong className="text-slate-700 dark:text-slate-200">Genética e prevenção:</strong>{' '}
                  {breed.geneticPredispositions}
                </div>
                <div>
                  <strong className="text-slate-700 dark:text-slate-200">Clima no Brasil:</strong>{' '}
                  {breed.brazilClimateTip}
                </div>
                <div>
                  <strong className="text-slate-700 dark:text-slate-200">Peso ideal:</strong>{' '}
                  <span className="tabular-nums">
                    {breed.weightRange.min}–{breed.weightRange.max} kg
                  </span>{' '}
                  · Expectativa: {breed.lifeExpectancy}
                </div>
              </div>
            </motion.div>
          )}

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, delay: 0.22, ease: EASE_OUT }}
            className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Acesso Rápido
            </h3>
            <div className="mt-3 space-y-2.5">
              <button
                onClick={() => onNavigate('ia')}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#08152A] hover:brightness-105 transition"
              >
                <Sparkles className="w-4 h-4" />
                <span>Falar com a IA Veterinária</span>
              </button>
              <button
                onClick={() => onNavigate('alertas')}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A3354] transition"
              >
                <span>Configurar Lembretes Push e por Localização</span>
              </button>
            </div>
          </motion.div>
        </aside>
      </div>
    </div>
  );
};
