import React, { useState } from 'react';
import { Bell, Compass, MapPin, Navigation, Plus, Trash2 } from 'lucide-react';
import type { GeofenceReminder, PetProfile, UserProfile } from '../../types';
import { haversineDistanceMeters } from '../../utils/geolocation';
import { requestPushPermission, sendPushNotification } from '../../utils/notifications';

interface AlertasTabProps {
  pet: PetProfile;
  user: UserProfile;
  locations: GeofenceReminder[];
  currentCoords: { lat: number; lon: number } | null;
  gpsTracking: boolean;
  alertsFeed: Array<{ id: string; title: string; body: string; time: string }>;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onAddLocation: (loc: Omit<GeofenceReminder, 'id' | 'petId'>) => void;
  onToggleLocation: (id: string) => void;
  onDeleteLocation: (id: string) => void;
  onToggleGpsTracking: () => void;
  onSimulateArrival: (loc: GeofenceReminder) => void;
  onPushAlertToFeed: (title: string, body: string) => void;
}

export const AlertasTab: React.FC<AlertasTabProps> = ({
  pet,
  user,
  locations,
  currentCoords,
  gpsTracking,
  alertsFeed,
  onUpdateUser,
  onAddLocation,
  onToggleLocation,
  onDeleteLocation,
  onToggleGpsTracking,
  onSimulateArrival,
  onPushAlertToFeed,
}) => {
  const [placeName, setPlaceName] = useState('');
  const [placeType, setPlaceType] = useState<GeofenceReminder['placeType']>('veterinario');
  const [pendingTask, setPendingTask] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(300);
  const [latInput, setLatInput] = useState('-23.55052');
  const [lonInput, setLonInput] = useState('-46.63331');
  const [permState, setPermState] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState('');
  const [formError, setFormError] = useState('');

  const handleEnablePush = async () => {
    const res = await requestPushPermission();
    setPermState(res);
    if (res === 'granted') {
      onUpdateUser({ notificationsEnabled: true });
      await sendPushNotification(
        `Amor de Quatro Patas — ${pet.name}`,
        'Notificações push ativadas! Você receberá lembretes periódicos de atualização e proximidade.',
        'aqp-welcome'
      );
      onPushAlertToFeed(
        'Notificações Push ativadas',
        'Lembretes periódicos habilitados para manter peso, vacinas e rotina sempre em dia.'
      );
    } else {
      onUpdateUser({ notificationsEnabled: false });
      onPushAlertToFeed(
        'Permissão de Push pendente',
        'Ative notificações nas configurações do navegador para receber alertas mesmo em segundo plano.'
      );
    }
  };

  const handleTestReminder = async () => {
    const title = `Hora de atualizar os dados de ${pet.name}`;
    const body = `Confira peso (${pet.weightKg} kg), hidratação e checklist diário.`;
    await sendPushNotification(title, body, 'aqp-periodic-test');
    onPushAlertToFeed(title, body);
  };

  const handleFillCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsFeedback('Geolocalização não suportada por este navegador.');
      return;
    }
    setGpsLoading(true);
    setGpsFeedback('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatInput(pos.coords.latitude.toFixed(6));
        setLonInput(pos.coords.longitude.toFixed(6));
        setGpsLoading(false);
        setGpsFeedback('Coordenadas atuais capturadas com sucesso.');
      },
      () => {
        setGpsLoading(false);
        setGpsFeedback('Não foi possível obter a localização. Verifique a permissão de GPS no navegador.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAddLocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!placeName.trim()) {
      setFormError('Informe o nome do local (ex: Pet Shop Central).');
      return;
    }
    if (!pendingTask.trim()) {
      setFormError('Informe a pendência para lembrar ao se aproximar do local.');
      return;
    }
    const lat = parseFloat(latInput);
    const lon = parseFloat(lonInput);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      setFormError('Latitude inválida. Use um valor entre -90 e 90.');
      return;
    }
    if (Number.isNaN(lon) || lon < -180 || lon > 180) {
      setFormError('Longitude inválida. Use um valor entre -180 e 180.');
      return;
    }
    setFormError('');

    onAddLocation({
      placeName: placeName.trim(),
      placeType,
      latitude: lat,
      longitude: lon,
      radiusMeters,
      pendingTask: pendingTask.trim(),
      active: true,
    });
    setPlaceName('');
    setPendingTask('');
  };

  return (
    <div className="space-y-5">
      {/* Push Notifications Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#B88E14] dark:text-[#FFD966]" />
              <span>Notificações Push &amp; Lembretes Periódicos</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Receba lembretes automáticos para atualizar peso, vacinas e rotina de {pet.name}. Status do navegador:{' '}
              <strong className="text-slate-900 dark:text-white">{permState}</strong>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleEnablePush}
              className="min-h-[44px] rounded-xl bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap"
            >
              {permState === 'granted' ? 'Push Ativo ✓' : 'Ativar Notificações Push'}
            </button>
            <button
              onClick={handleTestReminder}
              className="min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A3354] transition whitespace-nowrap"
            >
              Testar Lembrete
            </button>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-[#1F3A5F] grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label
              htmlFor="reminder-interval"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Frequência dos lembretes de atualização de dados
            </label>
            <select
              id="reminder-interval"
              value={user.reminderIntervalHours}
              onChange={(e) => onUpdateUser({ reminderIntervalHours: Number(e.target.value) })}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value={6}>A cada 6 horas</option>
              <option value={12}>A cada 12 horas</option>
              <option value={24}>Diariamente (24 horas)</option>
              <option value={72}>A cada 3 dias</option>
              <option value={168}>Semanalmente (7 dias)</option>
            </select>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Última atualização de dados registrada:{' '}
            <span className="font-mono-num text-slate-700 dark:text-slate-200">
              {new Date(user.lastDataUpdateAt).toLocaleString('pt-BR')}
            </span>
          </div>
        </div>
      </section>

      {/* Geolocation Smart Reminders */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#B88E14] dark:text-[#FFD966]" />
              <span>Lembretes Inteligentes por Geolocalização</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Notifica automaticamente pendências quando você se aproxima da clínica veterinária, pet shop ou parque.
            </p>
          </div>
          <button
            onClick={onToggleGpsTracking}
            className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition whitespace-nowrap ${
              gpsTracking
                ? 'bg-emerald-600 text-white'
                : 'border border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#9A7409] dark:text-[#FFD966]'
            }`}
          >
            <Navigation className="w-4 h-4" />
            <span>{gpsTracking ? 'Monitoramento GPS Ativo' : 'Ativar Monitoramento GPS'}</span>
          </button>
        </div>

        {currentCoords && (
          <div className="mb-3 text-xs font-mono-num text-slate-500 dark:text-slate-400">
            Sua posição atual: {currentCoords.lat.toFixed(5)}, {currentCoords.lon.toFixed(5)}
          </div>
        )}
        {gpsFeedback && (
          <p className="mb-4 text-xs font-medium text-[#9A7409] dark:text-[#FFD966]" role="status">
            {gpsFeedback}
          </p>
        )}

        <form onSubmit={handleAddLocation} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-5 border-b border-slate-100 dark:border-[#1F3A5F]">
          <input
            type="text"
            value={placeName}
            onChange={(e) => setPlaceName(e.target.value)}
            placeholder="Nome do local (ex: Pet Shop Central)"
            className="sm:col-span-4 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
          />
          <select
            value={placeType}
            onChange={(e) => setPlaceType(e.target.value as GeofenceReminder['placeType'])}
            className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
          >
            <option value="veterinario">Clínica Veterinária</option>
            <option value="petshop">Pet Shop</option>
            <option value="parque">Parque / Passeio</option>
            <option value="farmacia">Farmácia Vet</option>
            <option value="outro">Outro</option>
          </select>
          <input
            type="text"
            value={pendingTask}
            onChange={(e) => setPendingTask(e.target.value)}
            placeholder="Pendência ao chegar (ex: Comprar antipulgas)"
            className="sm:col-span-5 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            placeholder="Latitude"
            className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            placeholder="Longitude"
            className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-white"
          />
          <select
            value={radiusMeters}
            onChange={(e) => setRadiusMeters(Number(e.target.value))}
            className="sm:col-span-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-2.5 py-2 text-sm text-slate-900 dark:text-white"
          >
            <option value={150}>Raio 150m</option>
            <option value={300}>Raio 300m</option>
            <option value={500}>Raio 500m</option>
            <option value={1000}>Raio 1km</option>
          </select>
          <button
            type="button"
            onClick={handleFillCurrentGps}
            className="sm:col-span-2 min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 dark:border-[#2A4A75] px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A3354]"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{gpsLoading ? 'Lendo...' : 'Usar GPS'}</span>
          </button>
          <button
            type="submit"
            className="sm:col-span-2 min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#D4AF37] px-3 py-2 text-sm font-semibold text-[#08152A]"
          >
            <Plus className="w-4 h-4" />
            <span>Salvar</span>
          </button>
        </form>
        {formError && (
          <p className="mt-2.5 text-xs text-red-500 font-medium" role="alert">
            {formError}
          </p>
        )}

        <div className="mt-4 space-y-3">
          {locations.map((loc) => {
            const dist = currentCoords
              ? haversineDistanceMeters(currentCoords.lat, currentCoords.lon, loc.latitude, loc.longitude)
              : null;
            return (
              <div
                key={loc.id}
                className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {loc.placeType} · Raio {loc.radiusMeters}m · {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                    {dist !== null ? ` · Distância: ${dist}m` : ''}
                  </div>
                  <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-white">
                    {loc.placeName}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    Pendência: {loc.pendingTask}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => onSimulateArrival(loc)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 text-xs font-semibold text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/15"
                  >
                    Simular Aproximação
                  </button>
                  <button
                    onClick={() => onToggleLocation(loc.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      loc.active
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {loc.active ? 'Ativo' : 'Pausado'}
                  </button>
                  <button
                    onClick={() => onDeleteLocation(loc.id)}
                    aria-label="Remover local"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Alerts Feed */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Central de Alertas Recentes
        </h3>
        <div className="mt-3 space-y-2.5">
          {alertsFeed.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhum alerta disparado nesta sessão.
            </p>
          ) : (
            alertsFeed.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] p-3.5"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{a.time}</div>
                <div className="font-medium text-sm text-slate-900 dark:text-white">{a.title}</div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{a.body}</div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
