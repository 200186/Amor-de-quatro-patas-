import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { DogBreed, PetProfile } from '../../types';
import { calculatePetMetrics } from '../../utils/pdfReport';
import { loadPetUiPrefs, savePetUiPrefs } from '../../utils/storage';
import { TrainingAndSizeExerciseCard } from '../TrainingAndSizeExerciseCard';

interface CalcProps {
  pet: PetProfile;
  breed?: DogBreed;
  onUpdatePet: (patch: Partial<PetProfile>) => void;
  onLogWeight: (weightKg: number) => void;
}

export const ExercicioTab: React.FC<{
  pet: PetProfile;
  breed?: DogBreed;
  onUpdatePet?: (patch: Partial<PetProfile>) => void;
}> = ({ pet, breed, onUpdatePet }) => {
  const metrics = calculatePetMetrics(pet, breed);
  const [ambientTemp, setAmbientTemp] = useState(26);

  const heatAdvice =
    ambientTemp >= 30
      ? 'Alerta térmico: passeios curtos apenas antes das 7h30 ou após 19h. Teste o asfalto com as costas da mão por 5 segundos.'
      : ambientTemp >= 25
      ? 'Temperatura moderada: leve garrafa de água portátil e faça pausas à sombra a cada 15 minutos.'
      : 'Temperatura agradável: ótima janela para caminhadas estruturadas, farejo e treino leve.';

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Plano de Exercícios — {pet.name}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Meta diária ajustada para {breed?.name || 'o porte atual'}, idade ({pet.ageYears} anos) e energia.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 text-center">
            <div className="font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {metrics.exerciseMin} min
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Meta diária total</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 text-center">
            <div className="font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              2x {Math.round(metrics.exerciseMin / 2)} min
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Divisão manhã/noite</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 text-center">
            <div className="font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              15 min
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Enriquecimento olfativo</div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#1F3A5F]">
          <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            <span>Temperatura ambiente estimada no Brasil</span>
            <span className="font-mono-num font-semibold text-[#9A7409] dark:text-[#FFD966]">
              {ambientTemp} °C
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={40}
            value={ambientTemp}
            onChange={(e) => setAmbientTemp(Number(e.target.value))}
            className="w-full accent-[#D4AF37]"
          />
          <p className="mt-2.5 text-sm text-slate-700 dark:text-slate-200">{heatAdvice}</p>
        </div>
      </section>

      <TrainingAndSizeExerciseCard
        pet={pet}
        breed={breed}
        onChangeActivityLevel={
          onUpdatePet ? (activityLevel) => onUpdatePet({ activityLevel }) : undefined
        }
      />
    </div>
  );
};

export const NutricaoTab: React.FC<CalcProps> = ({ pet, breed, onUpdatePet }) => {
  const [naturalPct, setNaturalPct] = useState(0);
  const metrics = calculatePetMetrics(pet, breed);

  const kibbleKcal = Math.round(metrics.kcalDay * ((100 - naturalPct) / 100));
  const naturalKcal = metrics.kcalDay - kibbleKcal;
  const kibbleGrams = Math.round(kibbleKcal / 3.5);
  const naturalGrams = Math.round(naturalKcal / 1.35);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Calculadora Nutricional Veterinária (RER / MER)
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Fórmula metabólica de referência: 70 × (peso kg)^0,75 ajustada para castração, idade e atividade.
        </p>

        <div className="mt-4 space-y-4">
          <div>
            <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              <span>Peso de cálculo</span>
              <span className="font-mono-num font-semibold text-[#9A7409] dark:text-[#FFD966]">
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
              className="w-full accent-[#D4AF37]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              <span>Proporção de Alimentação Natural (AN) cozida</span>
              <span className="font-mono-num font-semibold text-[#9A7409] dark:text-[#FFD966]">
                {naturalPct}% AN / {100 - naturalPct}% Ração
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={naturalPct}
              onChange={(e) => setNaturalPct(Number(e.target.value))}
              className="w-full accent-[#D4AF37]"
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 text-center">
            <div className="font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {metrics.kcalDay}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">kcal/dia totais</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 text-center">
            <div className="font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {kibbleGrams}g {naturalGrams > 0 ? `+ ${naturalGrams}g AN` : ''}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Porção diária dividida em 2x</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 text-center">
            <div className="font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {metrics.waterMl} ml
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Meta de hidratação diária</div>
          </div>
        </div>
      </section>
    </div>
  );
};

export const ReceitasTab: React.FC = () => {
  const recipes = [
    {
      title: 'Biscoito Funcional de Aveia & Cenoura',
      kcal: '~18 kcal por biscoito',
      ingredients: '1 xícara de aveia em flocos finos, 1 cenoura média ralada, 1 ovo, 1 col. sopa de água.',
      prep: 'Misture até formar massa firme, molde em formato pequeno e asse a 180°C por 20 min. Sem sal, açúcar ou óleo.',
    },
    {
      title: 'Petisco Refrescante de Melancia & Hortelã (Verão Brasil)',
      kcal: '~8 kcal por cubo',
      ingredients: '2 fatias de melancia SEM sementes e sem casca + 2 folhas de hortelã + água filtrada.',
      prep: 'Bata no liquidificador, despeje em forminha de gelo e congele por 3 horas. Excelente para hidratação.',
    },
    {
      title: 'Pasta Recheio Kong de Abóbora & Frango',
      kcal: '~65 kcal por porção',
      ingredients: '80g de abóbora cabotiá cozida e amassada + 40g de peito de frango desfiado sem tempero.',
      prep: 'Misture formando purê e recheie brinquedos interativos. Pode congelar por 2h para durar mais.',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {recipes.map((r) => (
          <article
            key={r.title}
            className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-5 shadow-sm"
          >
            <div className="text-xs font-medium text-[#9A7409] dark:text-[#FFD966]">{r.kcal}</div>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
              {r.title}
            </h3>
            <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <strong>Ingredientes:</strong> {r.ingredients}
            </p>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <strong>Preparo:</strong> {r.prep}
            </p>
          </article>
        ))}
      </div>

      <section className="rounded-2xl border border-red-300/70 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/20 p-5">
        <h3 className="font-display text-base font-bold text-red-700 dark:text-red-300">
          Alimentos ESTRITAMENTE PROIBIDOS para cães
        </h3>
        <p className="mt-1.5 text-xs sm:text-sm text-red-800 dark:text-red-200 leading-relaxed">
          Uva e uva-passa (falência renal aguda), chocolate e café (teobromina), xilitol em adoçantes (hipoglicemia grave e necrose hepática), cebola, alho em excesso, macadâmia, abacate (persina), massa crua fermentada e ossos cozidos que lascam.
        </p>
      </section>
    </div>
  );
};

export const PesoTab: React.FC<CalcProps> = ({ pet, breed, onUpdatePet, onLogWeight }) => {
  const [ecc, setEcc] = useState(() => loadPetUiPrefs(pet.id).eccScore);
  const metrics = calculatePetMetrics(pet, breed);

  React.useEffect(() => {
    setEcc(loadPetUiPrefs(pet.id).eccScore);
  }, [pet.id]);

  const handleEccChange = (nextEcc: number) => {
    setEcc(nextEcc);
    savePetUiPrefs(pet.id, { eccScore: nextEcc });
  };

  const eccText =
    ecc <= 3
      ? 'Abaixo do peso (costelas muito visíveis sem palpação). Avalie dieta e parasitas.'
      : ecc <= 5
      ? 'Peso ideal (costelas palpáveis com leve camada de gordura e cintura marcada).'
      : ecc <= 7
      ? 'Sobrepeso (cintura pouco visível; reduzir petiscos em 50% e ajustar ração).'
      : 'Obesidade (alto risco para coluna, coração e pâncreas; iniciar plano veterinário).';

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Peso &amp; Escore de Condição Corporal (ECC 1–9)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Faixa de referência para {breed?.name || 'o porte'}: {metrics.idealWeightLabel}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onLogWeight(pet.weightKg)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Salvar {pet.weightKg} kg no Diário</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              <span>Peso atual</span>
              <span className="font-mono-num font-semibold text-[#9A7409] dark:text-[#FFD966]">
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
              className="w-full accent-[#D4AF37]"
            />
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{metrics.bmiStatus}</p>
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              <span>Escore Corporal (ECC WSAVA 1–9)</span>
              <span className="font-mono-num font-semibold text-[#9A7409] dark:text-[#FFD966]">
                {ecc} / 9
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={9}
              step={1}
              value={ecc}
              onChange={(e) => handleEccChange(Number(e.target.value))}
              className="w-full accent-[#D4AF37]"
            />
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{eccText}</p>
          </div>
        </div>
      </section>
    </div>
  );
};
