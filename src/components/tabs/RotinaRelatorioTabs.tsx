import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CalendarPlus,
  Check,
  FileDown,
  FileText,
  Footprints,
  GitCompare,
  Lock,
  Mail,
  Minus,
  Pill,
  Plus,
  Scale,
  Send,
  Share2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BRAZIL_DOG_BREEDS, findBreedById } from '../../data/brazilBreeds';
import type {
  AppState,
  CustomReminderType,
  DiaryEntry,
  DogBreed,
  PetProfile,
  RoutineTask,
} from '../../types';
import { downloadIcsFile } from '../../utils/calendarExport';
import {
  formatReminderNotification,
  getNotificationPermissionState,
  inferReminderType,
  requestPushPermission,
  sendPushNotification,
  type PushPermissionState,
} from '../../utils/notifications';
import {
  calculatePetMetrics,
  generateDiaryPdfReport,
  generateWeeklyPdfReport,
} from '../../utils/pdfReport';
import {
  analyzeWeightTrend,
  buildBreedGrowthComparisonSeries,
  buildWeightHistorySeries,
  evaluateBreedGrowthComparison,
  type BreedGrowthPoint,
  type WeightChartPoint,
} from '../../utils/weightChart';

interface RotinaTabProps {
  pet: PetProfile;
  routines: RoutineTask[];
  onToggleRoutine: (id: string) => void;
  onAddRoutine: (
    title: string,
    time: string,
    category: RoutineTask['category'],
    options?: { reminderEnabled?: boolean; reminderType?: CustomReminderType }
  ) => void;
  onDeleteRoutine: (id: string) => void;
  onToggleRoutineReminder: (id: string) => void;
  onConfigurePresetReminder: (
    type: CustomReminderType,
    title: string,
    time: string,
    enable: boolean
  ) => void;
  onPushAlertToFeed: (title: string, body: string) => void;
  onShowToast: (msg: string) => void;
}

interface PresetReminderDef {
  type: CustomReminderType;
  label: string;
  subtitle: string;
  defaultTitle: string;
  defaultTime: string;
  category: RoutineTask['category'];
  icon: React.ComponentType<{ className?: string }>;
}

const PRESET_REMINDERS: PresetReminderDef[] = [
  {
    type: 'racao',
    label: 'Hora da Ração',
    subtitle: 'Alimentação regular e controle calórico',
    defaultTitle: 'Hora da Ração',
    defaultTime: '08:00',
    category: 'alimentacao',
    icon: Utensils,
  },
  {
    type: 'passeio',
    label: 'Passeio',
    subtitle: 'Exercício físico e gasto energético',
    defaultTitle: 'Passeio Diário',
    defaultTime: '17:30',
    category: 'exercicio',
    icon: Footprints,
  },
  {
    type: 'medicacao',
    label: 'Medicação',
    subtitle: 'Antipulgas, suplementos ou receitas',
    defaultTitle: 'Medicação & Suplemento',
    defaultTime: '20:00',
    category: 'medicacao',
    icon: Pill,
  },
];

export const RotinaTab: React.FC<RotinaTabProps> = ({
  pet,
  routines,
  onToggleRoutine,
  onAddRoutine,
  onDeleteRoutine,
  onToggleRoutineReminder,
  onConfigurePresetReminder,
  onPushAlertToFeed,
  onShowToast,
}) => {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('08:00');
  const [category, setCategory] = useState<RoutineTask['category']>('alimentacao');
  const [notifyOnNew, setNotifyOnNew] = useState(true);
  const [formError, setFormError] = useState('');
  const [permissionState, setPermissionState] = useState<PushPermissionState>(() =>
    getNotificationPermissionState()
  );

  // Local editable drafts for the 3 core presets ('Hora da Ração', 'Passeio', 'Medicação')
  const [presetDrafts, setPresetDrafts] = useState<
    Record<CustomReminderType, { title: string; time: string }>
  >({
    racao: { title: 'Hora da Ração', time: '08:00' },
    passeio: { title: 'Passeio Diário', time: '17:30' },
    medicacao: { title: 'Medicação & Suplemento', time: '20:00' },
  });

  // Sync preset card drafts when switching pet or routines update
  useEffect(() => {
    const nextDrafts: Record<CustomReminderType, { title: string; time: string }> = {
      racao: { title: 'Hora da Ração', time: '08:00' },
      passeio: { title: 'Passeio Diário', time: '17:30' },
      medicacao: { title: 'Medicação & Suplemento', time: '20:00' },
    };

    for (const def of PRESET_REMINDERS) {
      const existing = routines.find(
        (r) => r.reminderType === def.type || (!r.reminderType && r.category === def.category)
      );
      if (existing) {
        nextDrafts[def.type] = { title: existing.title, time: existing.time };
      }
    }
    setPresetDrafts(nextDrafts);
  }, [pet.id, routines]);

  const ensureBrowserPermission = async (): Promise<boolean> => {
    const perm = await requestPushPermission();
    setPermissionState(getNotificationPermissionState());
    if (perm === 'granted') {
      return true;
    }
    if (perm === 'denied') {
      onShowToast(
        'Notificações bloqueadas no navegador. Libere o acesso nas configurações do site.'
      );
    } else {
      onShowToast('Autorize as notificações do navegador para receber os alertas no horário.');
    }
    return false;
  };

  const handleRequestPermissionClick = async () => {
    const granted = await ensureBrowserPermission();
    if (granted) {
      onShowToast('Notification API ativada! Seus lembretes serão disparados no horário.');
    }
  };

  const handleSavePreset = async (def: PresetReminderDef, enable: boolean) => {
    const draft = presetDrafts[def.type];
    const cleanTitle = draft.title.trim() || def.defaultTitle;
    const cleanTime = /^\d{2}:\d{2}$/.test(draft.time) ? draft.time : def.defaultTime;

    if (enable && permissionState !== 'granted') {
      await ensureBrowserPermission();
    }

    onConfigurePresetReminder(def.type, cleanTitle, cleanTime, enable);
    onShowToast(
      enable
        ? `Lembrete "${def.label}" agendado para ${cleanTime} (${pet.name}).`
        : `Lembrete "${def.label}" pausado.`
    );
  };

  const handleTogglePresetOneClick = async (def: PresetReminderDef, currentlyActive: boolean) => {
    const nextEnable = !currentlyActive;
    await handleSavePreset(def, nextEnable);
  };

  const handlePresetTimeChange = (def: PresetReminderDef, nextTime: string, isActive: boolean) => {
    setPresetDrafts((prev) => ({
      ...prev,
      [def.type]: { ...prev[def.type], time: nextTime },
    }));
    if (isActive && /^\d{2}:\d{2}$/.test(nextTime)) {
      const cleanTitle = presetDrafts[def.type].title.trim() || def.defaultTitle;
      onConfigurePresetReminder(def.type, cleanTitle, nextTime, true);
      onShowToast(`Horário de "${def.label}" atualizado para ${nextTime}.`);
    }
  };

  const handleTestPresetNotification = async (def: PresetReminderDef) => {
    const granted = permissionState === 'granted' ? true : await ensureBrowserPermission();
    const draft = presetDrafts[def.type];
    const mockTask: RoutineTask = {
      id: `preview_${def.type}`,
      petId: pet.id,
      title: draft.title.trim() || def.defaultTitle,
      time: draft.time || def.defaultTime,
      category: def.category,
      completedToday: false,
      streakDays: 0,
      reminderEnabled: true,
      reminderType: def.type,
    };
    const formatted = formatReminderNotification(mockTask, pet.name);
    onPushAlertToFeed(formatted.title, formatted.body);

    if (granted) {
      const sent = await sendPushNotification(formatted.title, formatted.body, `test_${def.type}`);
      if (sent) {
        onShowToast(`Notificação de teste "${def.label}" enviada!`);
        return;
      }
    }
    onShowToast(`${formatted.title}: ${formatted.body}`);
  };

  const doneCount = routines.filter((r) => r.completedToday).length;
  const pct = routines.length > 0 ? Math.round((doneCount / routines.length) * 100) : 0;
  const activeRemindersCount = routines.filter((r) => r.reminderEnabled).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Informe o nome da tarefa antes de incluir.');
      return;
    }
    setFormError('');
    if (notifyOnNew && permissionState !== 'granted') {
      await ensureBrowserPermission();
    }
    const inferredType =
      category === 'alimentacao'
        ? 'racao'
        : category === 'exercicio'
        ? 'passeio'
        : category === 'medicacao'
        ? 'medicacao'
        : undefined;

    onAddRoutine(title.trim(), time, category, {
      reminderEnabled: notifyOnNew,
      reminderType: inferredType,
    });
    setTitle('');
    onShowToast(
      notifyOnNew
        ? `Tarefa adicionada com lembrete às ${time}!`
        : 'Tarefa adicionada à rotina!'
    );
  };

  const handleToggleTaskReminder = async (task: RoutineTask) => {
    if (!task.reminderEnabled && permissionState !== 'granted') {
      await ensureBrowserPermission();
    }
    onToggleRoutineReminder(task.id);
    onShowToast(
      !task.reminderEnabled
        ? `Notificação ativada para "${task.title}" (${task.time}).`
        : `Notificação desativada para "${task.title}".`
    );
  };

  const handleExportRoutines = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadIcsFile(
      `Rotina_${pet.name}.ics`,
      routines.map((r) => ({
        id: r.id,
        title: `${pet.name}: ${r.title}`,
        description: `Categoria: ${r.category}`,
        dateStr: today,
        timeStr: r.time,
        durationMinutes: 30,
      }))
    );
  };

  return (
    <div className="space-y-5">
      {/* Quick Reminder Configuration Section (Configuração Rápida) */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1F3A5F]">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Configuração Rápida de Lembretes — {pet.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Escolha o horário diário de Ração, Passeio e Medicação e habilite ou desabilite cada lembrete local com um único clique.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Notificações locais:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {permissionState === 'granted'
                  ? 'Autorizadas no navegador'
                  : permissionState === 'denied'
                  ? 'Bloqueadas nas permissões do navegador'
                  : permissionState === 'unsupported'
                  ? 'Notification API indisponível neste navegador'
                  : 'Aguardando autorização'}
              </strong>{' '}
              · {activeRemindersCount} lembrete(s) habilitado(s)
            </p>
          </div>
          {permissionState !== 'granted' && permissionState !== 'unsupported' && (
            <button
              type="button"
              onClick={handleRequestPermissionClick}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap shrink-0"
            >
              <BellRing className="w-4 h-4" />
              <span>Autorizar Notificações</span>
            </button>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {PRESET_REMINDERS.map((def) => {
            const Icon = def.icon;
            const linkedTask = routines.find((r) => inferReminderType(r) === def.type);
            const isReminderActive = Boolean(linkedTask?.reminderEnabled);
            const draft = presetDrafts[def.type];

            return (
              <article
                key={def.type}
                className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#9A7409] dark:text-[#FFD966] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white leading-tight">
                          {def.label}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {def.subtitle}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block">
                      <span className="sr-only">Descrição do lembrete {def.label}</span>
                      <input
                        type="text"
                        value={draft.title}
                        maxLength={120}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setPresetDrafts((prev) => ({
                            ...prev,
                            [def.type]: { ...prev[def.type], title: nextVal },
                          }));
                        }}
                        onBlur={() => {
                          if (isReminderActive) {
                            const cleanTitle = draft.title.trim() || def.defaultTitle;
                            onConfigurePresetReminder(def.type, cleanTitle, draft.time, true);
                          }
                        }}
                        placeholder={def.defaultTitle}
                        className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#122845] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Horário diário
                      </span>
                      <input
                        type="time"
                        value={draft.time}
                        onChange={(e) => handlePresetTimeChange(def, e.target.value, isReminderActive)}
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#122845] px-3 py-1.5 text-sm font-medium tabular-nums text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isReminderActive}
                    onClick={() => handleTogglePresetOneClick(def, isReminderActive)}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap ${
                      isReminderActive
                        ? 'bg-[#D4AF37] text-[#08152A] hover:brightness-105'
                        : 'border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#122845] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A3354]'
                    }`}
                  >
                    {isReminderActive ? (
                      <Bell className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <BellOff className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {isReminderActive
                        ? `Habilitado (${linkedTask?.time || draft.time})`
                        : 'Habilitar Lembrete'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTestPresetNotification(def)}
                    title={`Disparar notificação de teste para ${def.label}`}
                    aria-label={`Testar notificação ${def.label}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-[#2A4A75] text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1A3354] transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Daily Routine Checklist */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Rotina Diária — {pet.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              Progresso hoje: {doneCount}/{routines.length} tarefas ({pct}%)
            </p>
          </div>
          <button
            onClick={handleExportRoutines}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-3.5 py-2 text-xs font-semibold text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/25 transition whitespace-nowrap"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Sincronizar Calendário (.ICS)</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-2.5 pb-5 border-b border-slate-100 dark:border-[#1F3A5F]">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="Nova tarefa (ex: Passeio da tarde, Medicação...)"
              className="sm:col-span-6 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as RoutineTask['category'])}
              className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-2.5 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="alimentacao">Alimentação (Ração)</option>
              <option value="exercicio">Exercício (Passeio)</option>
              <option value="medicacao">Medicação</option>
              <option value="hidratacao">Hidratação</option>
              <option value="higiene">Higiene</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#D4AF37] px-3 py-2 text-sm font-semibold text-[#08152A] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Incluir</span>
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={notifyOnNew}
              onChange={(e) => setNotifyOnNew(e.target.checked)}
              className="w-4 h-4 rounded accent-[#D4AF37]"
            />
            <span>Disparar notificação no horário definido via Notification API</span>
          </label>
        </form>
        {formError && (
          <p className="mt-2 text-xs text-red-500 font-medium" role="alert">
            {formError}
          </p>
        )}

        <div className="mt-4 divide-y divide-slate-100 dark:divide-[#1F3A5F]">
          {routines.map((r) => (
            <div key={r.id} className="py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onToggleRoutine(r.id)}
                className="flex-1 flex items-center gap-3 text-left min-h-[44px]"
              >
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 transition ${
                    r.completedToday
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#08152A]'
                      : 'border-slate-300 dark:border-[#2A4A75]'
                  }`}
                >
                  {r.completedToday && <Check className="w-4 h-4" />}
                </span>
                <div>
                  <div
                    className={`text-sm font-medium ${
                      r.completedToday
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {r.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {r.time} · {r.category} · Sequência: {r.streakDays} dias
                    {r.reminderEnabled ? ' · Lembrete ativo' : ''}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleToggleTaskReminder(r)}
                aria-label={
                  r.reminderEnabled
                    ? `Desativar notificação de ${r.title}`
                    : `Ativar notificação de ${r.title}`
                }
                title={
                  r.reminderEnabled
                    ? 'Notificação ativa — clique para desativar'
                    : 'Ativar notificação no horário'
                }
                className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition ${
                  r.reminderEnabled
                    ? 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#9A7409] dark:text-[#FFD966]'
                    : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {r.reminderEnabled ? (
                  <Bell className="w-4 h-4" />
                ) : (
                  <BellOff className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onDeleteRoutine(r.id)}
                aria-label="Excluir tarefa"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

interface WeightTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: WeightChartPoint }>;
  showBreedAverage?: boolean;
  breedName?: string;
}

const WeightChartTooltip: React.FC<WeightTooltipProps> = ({
  active,
  payload,
  showBreedAverage,
  breedName,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  const diff =
    typeof pt.breedAvgKg === 'number'
      ? Number((pt.weightKg - pt.breedAvgKg).toFixed(1))
      : null;

  return (
    <div className="rounded-xl border border-[#D4AF37]/50 bg-[#0A1830] px-3.5 py-2.5 text-xs text-white shadow-xl">
      <div className="font-semibold text-[#FFD966] tabular-nums">{pt.weightKg.toFixed(1)} kg</div>
      <div className="mt-0.5 text-slate-200 tabular-nums">{pt.dateLabel}</div>
      <div className="mt-0.5 text-[11px] text-slate-300 max-w-[210px] truncate">
        {pt.sourceLabel}
      </div>
      {showBreedAverage && typeof pt.breedAvgKg === 'number' && (
        <div className="mt-1 pt-1 border-t border-[#1F3A5F] text-[11px] text-blue-300 tabular-nums">
          Média {breedName || 'da raça'}: {pt.breedAvgKg.toFixed(1)} kg ({diff !== null && diff >= 0 ? `+${diff}` : diff} kg)
        </div>
      )}
      {typeof pt.idealMin === 'number' && typeof pt.idealMax === 'number' && (
        <div className="mt-0.5 text-[11px] text-emerald-300 tabular-nums">
          Faixa da raça: {pt.idealMin}–{pt.idealMax} kg
        </div>
      )}
    </div>
  );
};

interface BreedGrowthTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: BreedGrowthPoint }>;
  petName: string;
  breedName: string;
}

const BreedGrowthTooltip: React.FC<BreedGrowthTooltipProps> = ({
  active,
  payload,
  petName,
  breedName,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-xl border border-[#D4AF37]/50 bg-[#0A1830] px-3.5 py-2.5 text-xs text-white shadow-xl">
      <div className="font-semibold text-slate-100">{pt.ageLabel}</div>
      <div className="mt-1 text-blue-300 tabular-nums">
        Média {breedName}: <strong>{pt.breedAvgKg.toFixed(1)} kg</strong>
      </div>
      <div className="text-[11px] text-emerald-300 tabular-nums">
        Esperado: {pt.breedMinKg.toFixed(1)}–{pt.breedMaxKg.toFixed(1)} kg
      </div>
      {typeof pt.petWeightKg === 'number' && (
        <div className="mt-1 pt-1 border-t border-[#1F3A5F] font-semibold text-[#FFD966] tabular-nums">
          {petName} hoje: {pt.petWeightKg.toFixed(1)} kg
        </div>
      )}
    </div>
  );
};

interface RelatorioTabProps {
  state: AppState;
  pet: PetProfile;
  breed?: DogBreed;
  onOpenShare: () => void;
  onRecordWeightPoint: (weightKg: number, note?: string) => void;
}

export const RelatorioTab: React.FC<RelatorioTabProps> = ({
  state,
  pet,
  breed,
  onOpenShare,
  onRecordWeightPoint,
}) => {
  const [quickWeight, setQuickWeight] = useState(String(pet.weightKg));
  const [quickWeightNote, setQuickWeightNote] = useState('');
  const [weightFormError, setWeightFormError] = useState('');
  const [compareWithBreed, setCompareWithBreed] = useState(false);
  const [chartViewMode, setChartViewMode] = useState<'history' | 'growth'>('history');
  const [compareBreedId, setCompareBreedId] = useState<string>(
    breed?.id || pet.breedId || 'srd-caramelo'
  );

  useEffect(() => {
    setQuickWeight(String(pet.weightKg));
  }, [pet.id, pet.weightKg]);

  useEffect(() => {
    setCompareBreedId(breed?.id || pet.breedId || 'srd-caramelo');
  }, [pet.id, breed?.id, pet.breedId]);

  const referenceBreed = useMemo(
    () => findBreedById(compareBreedId) || breed,
    [compareBreedId, breed]
  );

  const metrics = calculatePetMetrics(pet, breed);
  const activePetRoutines = state.routines.filter((r) => r.petId === pet.id);
  const todayRoutinePct =
    activePetRoutines.length > 0
      ? Math.round(
          (activePetRoutines.filter((r) => r.completedToday).length / activePetRoutines.length) *
            100
        )
      : 0;
  const liveHistory = state.weeklyHistory.map((pt, idx) =>
    idx === state.weeklyHistory.length - 1 && activePetRoutines.length > 0
      ? { ...pt, routinePct: todayRoutinePct }
      : pt
  );

  const avgRoutine =
    liveHistory.length > 0
      ? Math.round(liveHistory.reduce((acc, p) => acc + p.routinePct, 0) / liveHistory.length)
      : 0;
  const totalExercise = liveHistory.reduce((acc, p) => acc + p.exerciseMin, 0);
  const avgWater =
    liveHistory.length > 0
      ? Math.round(liveHistory.reduce((acc, p) => acc + p.waterPct, 0) / liveHistory.length)
      : 0;
  const maxExercise = Math.max(60, ...liveHistory.map((p) => p.exerciseMin));

  const petDiary = state.diary.filter((d) => d.petId === pet.id);

  const weightPoints = useMemo(
    () => buildWeightHistorySeries(pet, petDiary, referenceBreed),
    [pet, petDiary, referenceBreed]
  );
  const breedGrowthPoints = useMemo(
    () => buildBreedGrowthComparisonSeries(pet, referenceBreed),
    [pet, referenceBreed]
  );
  const weightTrend = useMemo(
    () => analyzeWeightTrend(weightPoints, referenceBreed),
    [weightPoints, referenceBreed]
  );
  const breedComparison = useMemo(
    () => evaluateBreedGrowthComparison(pet, referenceBreed),
    [pet, referenceBreed]
  );

  const yDomain = useMemo<[number, number]>(() => {
    const values =
      compareWithBreed && chartViewMode === 'growth'
        ? breedGrowthPoints.flatMap((p) =>
            typeof p.petWeightKg === 'number'
              ? [p.breedMinKg, p.breedMaxKg, p.breedAvgKg, p.petWeightKg]
              : [p.breedMinKg, p.breedMaxKg, p.breedAvgKg]
          )
        : [
            ...weightPoints.flatMap((p) =>
              compareWithBreed && typeof p.breedAvgKg === 'number'
                ? [p.weightKg, p.breedAvgKg]
                : [p.weightKg]
            ),
            ...(referenceBreed
              ? [referenceBreed.weightRange.min, referenceBreed.weightRange.max]
              : []),
          ];

    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const pad = Math.max(1.5, (maxVal - minVal) * 0.25);
    return [
      Math.max(0, Number((minVal - pad).toFixed(1))),
      Number((maxVal + pad).toFixed(1)),
    ];
  }, [weightPoints, breedGrowthPoints, referenceBreed, compareWithBreed, chartViewMode]);

  const handleQuickWeighInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(quickWeight.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed < 0.3 || parsed > 130) {
      setWeightFormError('Informe um peso válido entre 0,3 kg e 130 kg.');
      return;
    }
    setWeightFormError('');
    onRecordWeightPoint(Number(parsed.toFixed(2)), quickWeightNote.trim() || undefined);
    setQuickWeightNote('');
  };

  const sendDirectEmail = () => {
    const subject = encodeURIComponent(
      `Desempenho Semanal de ${pet.name} — Amor de Quatro Patas`
    );
    const body = encodeURIComponent(
      `Resumo Semanal de ${pet.name} (${breed?.name || 'SRD'}):\n` +
        `• Adesão média à rotina: ${avgRoutine}%\n` +
        `• Total de exercícios na semana: ${totalExercise} min\n` +
        `• Hidratação média: ${avgWater}%\n` +
        `• Peso atual: ${pet.weightKg} kg (${metrics.bmiStatus})\n` +
        `• Tendência de peso: ${weightTrend.headline}\n` +
        `• Meta calórica: ${metrics.kcalDay} kcal/dia\n` +
        `• Registros no diário clínico: ${petDiary.length}`
    );
    window.location.href = `mailto:${encodeURIComponent(state.user.email || '')}?subject=${subject}&body=${body}`;
  };

  const TrendIcon =
    weightTrend.direction === 'up'
      ? TrendingUp
      : weightTrend.direction === 'down'
      ? TrendingDown
      : Minus;

  const activeStatusTone = compareWithBreed
    ? breedComparison.statusTone
    : weightTrend.statusTone;

  const trendToneClasses =
    activeStatusTone === 'alert'
      ? 'border-red-300/70 dark:border-red-500/40 bg-red-50/70 dark:bg-red-950/20 text-red-800 dark:text-red-200'
      : activeStatusTone === 'warning'
      ? 'border-amber-300/70 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
      : 'border-emerald-300/70 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200';

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Relatório &amp; Análise Semanal — {pet.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Acompanhamento consolidado de saúde, metas diárias, vacinas e todos os {petDiary.length} registros do diário em PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => generateWeeklyPdfReport(state, pet, breed)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>Baixar Relatório</span>
            </button>
            <button
              type="button"
              onClick={() => generateDiaryPdfReport(state, pet, petDiary, breed)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-sm font-medium text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/20 transition whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              <span>Baixar Diário (PDF)</span>
            </button>
            <button
              type="button"
              onClick={sendDirectEmail}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A3354] transition whitespace-nowrap"
            >
              <Mail className="w-4 h-4" />
              <span>Enviar por E-mail</span>
            </button>
            <button
              type="button"
              onClick={onOpenShare}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A3354] transition whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Compartilhar</span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Adesão Média à Rotina</div>
            <div className="mt-1 font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {avgRoutine}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Exercícios Acumulados</div>
            <div className="mt-1 font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {totalExercise} min
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Hidratação Semanal</div>
            <div className="mt-1 font-display text-2xl font-bold text-[#9A7409] dark:text-[#FFD966] tabular-nums">
              {avgWater}%
            </div>
          </div>
        </div>

        {/* Clean visual bar chart for weekly performance */}
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Desempenho Diário (Rotina % vs Exercício min)
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#FFD966] inline-block" /> Rotina (%)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Exercício (min)
              </span>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-44 rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4">
            {liveHistory.map((pt) => {
              const exPct = Math.round((pt.exerciseMin / maxExercise) * 100);
              return (
                <div key={pt.day} className="flex flex-col items-center justify-end h-full gap-1">
                  <div className="text-[10px] font-mono-num text-slate-600 dark:text-slate-300 text-center leading-tight">
                    <div>{pt.routinePct}%</div>
                    <div className="text-emerald-600 dark:text-emerald-400">{pt.exerciseMin}m</div>
                  </div>
                  <div className="w-full max-w-[34px] h-20 flex items-end justify-center gap-1">
                    <div className="w-3 bg-slate-200 dark:bg-[#1A3354] rounded-t-sm h-full flex items-end overflow-hidden">
                      <div
                        className="w-full bg-gradient-to-t from-[#B88E14] to-[#FFD966] rounded-t-sm transition-all"
                        style={{ height: `${Math.max(8, pt.routinePct)}%` }}
                      />
                    </div>
                    <div className="w-3 bg-slate-200 dark:bg-[#1A3354] rounded-t-sm h-full flex items-end overflow-hidden">
                      <div
                        className="w-full bg-emerald-500 rounded-t-sm transition-all"
                        style={{ height: `${Math.max(8, exPct)}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {pt.day}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Weight History Recharts Line Chart Section */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Histórico de Peso &amp; Curva de Crescimento — {pet.name}
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Visualize a evolução das pesagens ao longo do tempo e compare com a média de crescimento de {referenceBreed?.name || 'referência'} ({referenceBreed ? `${referenceBreed.weightRange.min}–${referenceBreed.weightRange.max} kg` : metrics.idealWeightLabel}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={compareWithBreed}
              onClick={() => setCompareWithBreed((prev) => !prev)}
              className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
                compareWithBreed
                  ? 'bg-[#D4AF37] text-[#08152A] hover:brightness-105'
                  : 'border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A3354]'
              }`}
            >
              <GitCompare className="w-4 h-4 shrink-0" />
              <span>
                {compareWithBreed ? 'Comparando com Média da Raça' : 'Comparar com Média da Raça'}
              </span>
            </button>
          </div>
        </div>

        {/* Comparison Controls when Breed Comparison is Enabled */}
        {compareWithBreed && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1F3A5F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0A1830] border border-slate-200 dark:border-[#2A4A75] self-start">
              <button
                type="button"
                onClick={() => setChartViewMode('history')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                  chartViewMode === 'history'
                    ? 'bg-white dark:bg-[#122845] text-slate-900 dark:text-[#FFD966] shadow-sm font-semibold'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Histórico por Data
              </button>
              <button
                type="button"
                onClick={() => setChartViewMode('growth')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                  chartViewMode === 'growth'
                    ? 'bg-white dark:bg-[#122845] text-slate-900 dark:text-[#FFD966] shadow-sm font-semibold'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Curva de Crescimento (Idade)
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="whitespace-nowrap">Raça de comparação:</span>
              <select
                value={compareBreedId}
                onChange={(e) => setCompareBreedId(e.target.value)}
                className="min-h-[38px] max-w-[230px] rounded-lg border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                {BRAZIL_DOG_BREEDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.weightRange.min}–{b.weightRange.max} kg)
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {/* Trend or Breed Growth Evaluation Card */}
        <div className={`mt-4 rounded-xl border p-3.5 flex items-start gap-3 ${trendToneClasses}`}>
          <TrendIcon className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm">
            <div className="font-semibold">
              {compareWithBreed ? breedComparison.statusLabel : weightTrend.headline}
            </div>
            <p className="mt-0.5 opacity-90">
              {compareWithBreed ? breedComparison.detail : weightTrend.detail}
            </p>
          </div>
        </div>

        {/* Recharts Line Chart */}
        <div className="mt-5 rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 min-w-0">
          <div className="h-[270px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {compareWithBreed && chartViewMode === 'growth' ? (
                <LineChart
                  data={breedGrowthPoints}
                  margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" />
                  <XAxis
                    dataKey="ageLabel"
                    stroke="#8BA0BF"
                    tick={{ fontSize: 12 }}
                    tickMargin={8}
                  />
                  <YAxis
                    stroke="#8BA0BF"
                    tick={{ fontSize: 12 }}
                    unit=" kg"
                    width={56}
                    domain={yDomain}
                  />
                  <Tooltip
                    content={
                      <BreedGrowthTooltip
                        petName={pet.name}
                        breedName={referenceBreed?.name || 'Raça'}
                      />
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="breedMaxKg"
                    name="Limite superior da raça"
                    stroke="#F59E0B"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="breedAvgKg"
                    name={`Média ${referenceBreed?.name || 'da raça'} (kg)`}
                    stroke="#60A5FA"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#60A5FA' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="breedMinKg"
                    name="Limite inferior da raça"
                    stroke="#22C55E"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="petWeightKg"
                    name={`${pet.name} (${pet.ageYears}a)`}
                    stroke="#D4AF37"
                    strokeWidth={0}
                    dot={{ r: 7, fill: '#FFD966', stroke: '#08152A', strokeWidth: 2.5 }}
                    activeDot={{ r: 9, fill: '#D4AF37', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </LineChart>
              ) : (
                <LineChart
                  data={weightPoints}
                  margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" />
                  <XAxis
                    dataKey="dateLabel"
                    stroke="#8BA0BF"
                    tick={{ fontSize: 12 }}
                    tickMargin={8}
                  />
                  <YAxis
                    stroke="#8BA0BF"
                    tick={{ fontSize: 12 }}
                    unit=" kg"
                    width={56}
                    domain={yDomain}
                  />
                  <Tooltip
                    content={
                      <WeightChartTooltip
                        showBreedAverage={compareWithBreed}
                        breedName={referenceBreed?.name}
                      />
                    }
                  />
                  {referenceBreed && (
                    <>
                      <ReferenceArea
                        y1={referenceBreed.weightRange.min}
                        y2={referenceBreed.weightRange.max}
                        fill="#22C55E"
                        fillOpacity={0.12}
                      />
                      <ReferenceLine
                        y={referenceBreed.weightRange.max}
                        stroke="#F59E0B"
                        strokeDasharray="4 4"
                        label={{
                          value: `Máx. ${referenceBreed.weightRange.max} kg`,
                          position: 'insideTopRight',
                          fill: '#F59E0B',
                          fontSize: 11,
                        }}
                      />
                      <ReferenceLine
                        y={referenceBreed.weightRange.min}
                        stroke="#60A5FA"
                        strokeDasharray="4 4"
                        label={{
                          value: `Mín. ${referenceBreed.weightRange.min} kg`,
                          position: 'insideBottomRight',
                          fill: '#60A5FA',
                          fontSize: 11,
                        }}
                      />
                    </>
                  )}
                  {compareWithBreed && (
                    <Line
                      type="monotone"
                      dataKey="breedAvgKg"
                      name={`Média esperada (${referenceBreed?.name || 'Raça'})`}
                      stroke="#60A5FA"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      dot={{ r: 3, fill: '#60A5FA' }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="weightKg"
                    name={`Peso de ${pet.name} (kg)`}
                    stroke="#D4AF37"
                    strokeWidth={3}
                    dot={{ r: 5, fill: '#FFD966', stroke: '#08152A', strokeWidth: 2 }}
                    activeDot={{ r: 7, fill: '#D4AF37', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#D4AF37] inline-block" /> Peso de {pet.name} (kg)
            </span>
            {compareWithBreed && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#60A5FA] inline-block" /> Média de crescimento ({referenceBreed?.name || 'Raça'})
              </span>
            )}
            {referenceBreed && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-emerald-500/25 border border-emerald-500/50 inline-block" /> Faixa saudável ({referenceBreed.weightRange.min}–{referenceBreed.weightRange.max} kg)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-amber-500 inline-block" /> Limite superior (risco de sobrepeso)
                </span>
              </>
            )}
          </div>
        </div>

        {/* Inline Weigh-In Entry Form */}
        <form
          onSubmit={handleQuickWeighInSubmit}
          className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1F3A5F] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
        >
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Nova pesagem (kg)
            </label>
            <input
              type="number"
              step="0.1"
              min="0.3"
              max="130"
              value={quickWeight}
              onChange={(e) => {
                setQuickWeight(e.target.value);
                if (weightFormError) setWeightFormError('');
              }}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Observação (opcional)
            </label>
            <input
              type="text"
              value={quickWeightNote}
              maxLength={120}
              onChange={(e) => setQuickWeightNote(e.target.value)}
              placeholder="Ex: Pesagem mensal na clínica ou após ajuste da ração"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-3 sm:self-end">
            <button
              type="submit"
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
            >
              <Scale className="w-4 h-4" />
              <span>Registrar no Gráfico</span>
            </button>
          </div>
          {weightFormError && (
            <p className="sm:col-span-12 text-xs text-red-500 font-medium" role="alert">
              {weightFormError}
            </p>
          )}
        </form>
      </section>
    </div>
  );
};

interface DiarioTabProps {
  state: AppState;
  pet: PetProfile;
  breed?: DogBreed;
  entries: DiaryEntry[];
  e2eeEnabled: boolean;
  onAddEntry: (entry: Omit<DiaryEntry, 'id' | 'petId'>) => void;
  onDeleteEntry: (id: string) => void;
}

export const DiarioTab: React.FC<DiarioTabProps> = ({
  state,
  pet,
  breed,
  entries,
  e2eeEnabled,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<DiaryEntry['category']>('consulta');
  const [weightInput, setWeightInput] = useState<string>('');
  const [formError, setFormError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'todos' | DiaryEntry['category']>('todos');

  const filteredEntries = entries.filter((entry) => {
    const matchesCat = filterCategory === 'todos' || entry.category === filterCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      entry.title.toLowerCase().includes(q) ||
      entry.notes.toLowerCase().includes(q) ||
      entry.date.includes(q);
    return matchesCat && matchesSearch;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Informe o título do registro clínico.');
      return;
    }
    let parsedWeight: number | undefined;
    if (weightInput.trim()) {
      const w = parseFloat(weightInput);
      if (Number.isNaN(w) || w < 0.3 || w > 130) {
        setFormError('Peso inválido. Informe um valor entre 0,3 kg e 130 kg.');
        return;
      }
      parsedWeight = w;
    }
    setFormError('');
    onAddEntry({
      date: new Date().toISOString().slice(0, 10),
      category,
      title: title.trim(),
      notes: notes.trim() || 'Registro salvo sem observações adicionais.',
      weightKg: parsedWeight,
      encrypted: e2eeEnabled,
    });
    setTitle('');
    setNotes('');
    setWeightInput('');
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Diário Clínico de {pet.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Registre consultas, exames, pesagens e observações com persistência local e nuvem.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Lock className="w-3.5 h-3.5" />
              <span>{e2eeEnabled ? 'Protegido com E2EE AES-GCM' : 'Criptografia disponível em Configurações'}</span>
            </div>
            <button
              type="button"
              onClick={() => generateDiaryPdfReport(state, pet, entries, breed)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>Exportar Diário (PDF)</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 pb-5 border-b border-slate-100 dark:border-[#1F3A5F]">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título do registro (ex: Hemograma, Peso mensal, Tosse leve)"
              className="sm:col-span-6 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DiaryEntry['category'])}
              className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="consulta">Consulta</option>
              <option value="peso">Peso</option>
              <option value="exame">Exame</option>
              <option value="sintoma">Sintoma</option>
              <option value="geral">Geral</option>
            </select>
            <input
              type="number"
              step="0.1"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="Peso (kg)"
              className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Detalhes clínicos, medicamentos prescritos ou comportamento..."
            className="w-full rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#08152A] hover:brightness-105 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Salvar Registro no Diário</span>
          </button>
          {formError && (
            <p className="text-xs text-red-500 font-medium" role="alert">
              {formError}
            </p>
          )}
        </form>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar no diário por título, observação ou data..."
            className="sm:col-span-8 min-h-[40px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-xs text-slate-900 dark:text-white"
          />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value as 'todos' | DiaryEntry['category'])}
            className="sm:col-span-4 min-h-[40px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="todos">Todas as categorias</option>
            <option value="consulta">Consulta</option>
            <option value="peso">Peso</option>
            <option value="exame">Exame</option>
            <option value="sintoma">Sintoma</option>
            <option value="geral">Geral</option>
          </select>
        </div>

        <div className="mt-4 space-y-3">
          {filteredEntries.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {entries.length === 0
                ? `Nenhum registro salvo ainda para ${pet.name}.`
                : 'Nenhum registro corresponde ao filtro atual.'}
            </p>
          ) : (
            filteredEntries.map((entry) => (
              <article
                key={entry.id}
                className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 flex items-start justify-between gap-3"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {entry.date} · {entry.category}
                    {entry.weightKg ? ` · ${entry.weightKg} kg` : ''}
                  </div>
                  <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-white">
                    {entry.title}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {entry.notes}
                  </p>
                </div>
                <button
                  onClick={() => onDeleteEntry(entry.id)}
                  aria-label="Remover registro"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
