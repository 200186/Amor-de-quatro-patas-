import React, { useEffect, useState } from 'react';
import { CalendarPlus, Check, Download, Plus, Trash2 } from 'lucide-react';
import type { DogBreed, PetProfile, VaccineRecord } from '../../types';
import { downloadIcsFile, getGoogleCalendarEventUrl } from '../../utils/calendarExport';
import { loadPetUiPrefs, savePetUiPrefs } from '../../utils/storage';

const SPINE_ITEMS = [
  { id: 'c1', text: 'Rampas instaladas em sofás e camas' },
  { id: 'c2', text: 'Pisos antiderrapantes (tapetes ou passadeiras) nas áreas lisas' },
  { id: 'c3', text: 'Uso exclusivo de peitoral ergonômico (sem puxões no pescoço)' },
  { id: 'c4', text: 'Pegar no colo apoiando tórax e quadril simultaneamente' },
];

export const ColunaTab: React.FC<{ pet: PetProfile; breed?: DogBreed }> = ({ pet, breed }) => {
  const highRiskBreeds = new Set([
    'dachshund',
    'dachshund-miniatura',
    'dachshund-pelo-duro',
    'dachshund-pelo-longo',
    'bulldog-frances',
    'bulldog-ingles',
    'welsh-corgi-pembroke',
    'welsh-corgi-cardigan',
    'basset-hound',
    'shih-tzu',
    'pequines',
    'lhasa-apso',
  ]);
  const isHighRisk = breed ? highRiskBreeds.has(breed.id) : false;

  const [checksMap, setChecksMap] = useState<Record<string, boolean>>(
    () => loadPetUiPrefs(pet.id).spineChecks
  );

  useEffect(() => {
    setChecksMap(loadPetUiPrefs(pet.id).spineChecks);
  }, [pet.id]);

  const toggleItem = (id: string) => {
    setChecksMap((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      savePetUiPrefs(pet.id, { spineChecks: next });
      return next;
    });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="text-xs font-medium text-[#9A7409] dark:text-[#FFD966]">
          Prevenção de DDIV (Doença do Disco Intervertebral)
        </div>
        <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
          Saúde da Coluna — {pet.name}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {isHighRisk
            ? `${breed?.name} possui anatomia condrodistrófica ou predisposição elevada à hérnia de disco. Saltos de móveis e excesso de peso devem ser evitados rigorosamente.`
            : `Para ${breed?.name || pet.name}, proteger a coluna envolve manter o peso ideal, fortalecer a musculatura paravertebral e evitar impactos repetitivos em pisos lisos.`}
        </p>

        <div className="mt-5 divide-y divide-slate-100 dark:divide-[#1F3A5F]">
          {SPINE_ITEMS.map((item) => {
            const done = Boolean(checksMap[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleItem(item.id)}
                className="w-full min-h-[48px] py-3 flex items-center justify-between gap-3 text-left"
              >
                <span
                  className={`text-sm ${
                    done
                      ? 'text-slate-900 dark:text-white font-medium'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.text}
                </span>
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 ${
                    done
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#08152A]'
                      : 'border-slate-300 dark:border-[#2A4A75]'
                  }`}
                >
                  {done && <Check className="w-4 h-4" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export const ForcaTab: React.FC<{ pet: PetProfile }> = ({ pet }) => {
  const [completedIds, setCompletedIds] = useState<string[]>(
    () => loadPetUiPrefs(pet.id).strengthDoneIds
  );

  useEffect(() => {
    setCompletedIds(loadPetUiPrefs(pet.id).strengthDoneIds);
  }, [pet.id]);

  const exercises = [
    {
      id: 'f1',
      title: 'Cavaletti Baixo (Passo Controlado)',
      desc: 'Caminhar devagar sobre 4 cabos de vassoura no chão espaçados na largura do corpo. Melhora propriocepção e flexão articular.',
      duration: '3 séries de 4 passagens',
    },
    {
      id: 'f2',
      title: 'Senta-e-Levanta Alinhado (Sit-to-Stand)',
      desc: 'Pedir para sentar mantendo as patas alinhadas e levantar devagar com recompensa. Fortalece quadríceps e glúteos.',
      duration: '2 séries de 6 repetições',
    },
    {
      id: 'f3',
      title: 'Equilíbrio em Almofada Firme',
      desc: 'Patas dianteiras sobre uma almofada antiderrapante por 15 segundos. Ativa core abdominal e estabilizadores da coluna.',
      duration: '3 séries de 15 segundos',
    },
  ];

  const toggle = (id: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      savePetUiPrefs(pet.id, { strengthDoneIds: next });
      return next;
    });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Fortalecimento Muscular &amp; Propriocepção — {pet.name}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Exercícios de baixo impacto para estabilidade articular e proteção lombar. Realize sempre em piso antiderrapante.
        </p>

        <div className="mt-4 space-y-3">
          {exercises.map((ex) => {
            const done = completedIds.includes(ex.id);
            return (
              <div
                key={ex.id}
                className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-medium text-[#9A7409] dark:text-[#FFD966]">
                    {ex.duration}
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {ex.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {ex.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggle(ex.id)}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold shrink-0 transition whitespace-nowrap ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : 'border border-[#D4AF37]/60 text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/15'
                  }`}
                >
                  {done ? '✓ Feito hoje' : 'Marcar concluído'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

interface VacinasTabProps {
  pet: PetProfile;
  vaccines: VaccineRecord[];
  onAddVaccine: (v: Omit<VaccineRecord, 'id' | 'petId'>) => void;
  onToggleVaccine: (id: string) => void;
  onDeleteVaccine: (id: string) => void;
}

export const VacinasTab: React.FC<VacinasTabProps> = ({
  pet,
  vaccines,
  onAddVaccine,
  onToggleVaccine,
  onDeleteVaccine,
}) => {
  const [name, setName] = useState('');
  const [dose, setDose] = useState('Reforço Anual');
  const [nextDueDate, setNextDueDate] = useState(
    new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)
  );
  const [vetName, setVetName] = useState('');
  const [formError, setFormError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Informe o nome da vacina ou antiparasitário.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
      setFormError('Informe uma data válida para a próxima dose.');
      return;
    }
    setFormError('');
    onAddVaccine({
      name: name.trim(),
      dose: dose.trim() || 'Dose única',
      appliedDate: new Date().toISOString().slice(0, 10),
      nextDueDate,
      vetName: vetName.trim() || 'Clínica Veterinária',
      completed: false,
      notes: '',
    });
    setName('');
    setVetName('');
  };

  const handleExportAllCalendar = () => {
    const events = vaccines.map((v) => ({
      id: v.id,
      title: `Vacina/Prevenção ${pet.name}: ${v.name}`,
      description: `Dose: ${v.dose}. Clínica/Vet: ${v.vetName}. ${v.notes}`,
      dateStr: v.nextDueDate,
      timeStr: '10:00',
      durationMinutes: 45,
      location: v.vetName,
    }));
    downloadIcsFile(`Vacinas_${pet.name}.ics`, events);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Carteira de Vacinação &amp; Calendário — {pet.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Exporte qualquer reforço diretamente para Google Calendar, Apple Calendário ou Outlook (.ics).
            </p>
          </div>
          {vaccines.length > 0 && (
            <button
              type="button"
              onClick={handleExportAllCalendar}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2 text-xs font-semibold text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/25 transition whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Exportar Todas (.ICS)</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5 pb-5 border-b border-slate-100 dark:border-[#1F3A5F]">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="Vacina ou antiparasitário (ex: V10, Gripe, Simparic)"
              className="sm:col-span-4 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="text"
              maxLength={60}
              value={dose}
              onChange={(e) => setDose(e.target.value)}
              placeholder="Dose"
              className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="text"
              maxLength={100}
              value={vetName}
              onChange={(e) => setVetName(e.target.value)}
              placeholder="Clínica / Veterinário"
              className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              aria-label="Data da próxima dose"
              className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 py-2 text-sm font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar</span>
            </button>
          </div>
          {formError && <p className="text-xs text-red-500 font-medium">{formError}</p>}
        </form>

        <div className="mt-4 space-y-3">
          {vaccines.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhuma vacina cadastrada para {pet.name}.
            </p>
          ) : (
            vaccines.map((v) => {
              const gcalUrl = getGoogleCalendarEventUrl({
                id: v.id,
                title: `Vacina ${pet.name}: ${v.name}`,
                description: `Dose: ${v.dose} | Clínica: ${v.vetName}`,
                dateStr: v.nextDueDate,
                timeStr: '10:00',
              });
              return (
                <div
                  key={v.id}
                  className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {v.dose} · {v.vetName || 'Clínica Veterinária'} · Próxima:{' '}
                      <span className="tabular-nums font-medium">{v.nextDueDate}</span> ·{' '}
                      <span
                        className={
                          v.completed
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {v.completed ? 'Em dia' : 'Agendada / Pendente'}
                      </span>
                    </div>
                    <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-white">
                      {v.name}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={gcalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2A4A75] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1A3354]"
                    >
                      <CalendarPlus className="w-3.5 h-3.5 text-[#9A7409] dark:text-[#FFD966]" />
                      <span>Google Agenda</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onToggleVaccine(v.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        v.completed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#D4AF37] text-[#08152A]'
                      }`}
                    >
                      {v.completed ? 'Aplicada ✓' : 'Marcar aplicada'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteVaccine(v.id)}
                      aria-label="Remover vacina"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
