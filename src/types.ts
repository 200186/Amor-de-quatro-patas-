export type DogSize = 'mini' | 'pequeno' | 'medio' | 'grande' | 'gigante';
export type ActivityLevel = 'sedentario' | 'moderado' | 'ativo' | 'atleta';
export type ThemeMode = 'system' | 'dark' | 'light';

export type TabId =
  | 'painel'
  | 'racas'
  | 'exercicio'
  | 'nutricao'
  | 'receitas'
  | 'peso'
  | 'coluna'
  | 'forca'
  | 'vacinas'
  | 'rotina'
  | 'relatorio'
  | 'alertas'
  | 'ia'
  | 'diario'
  | 'literatura'
  | 'configuracoes';

export interface DogBreed {
  id: string;
  name: string;
  origin: string;
  fciGroup: string;
  size: DogSize;
  weightRange: { min: number; max: number };
  heightCm: string;
  lifeExpectancy: string;
  energyLevel: 'baixo' | 'moderado' | 'alto' | 'muito-alto';
  exerciseMinDay: number;
  coatCare: string;
  temperament: string[];
  behavioralTraits: string;
  exerciseNeeds: string;
  healthPredispositions: string[];
  geneticPredispositions: string;
  preventionTips: string;
  brazilClimateTip: string;
  apartmentFriendly: boolean;
}

export interface PetProfile {
  id: string;
  name: string;
  breedId: string;
  weightKg: number;
  ageYears: number;
  size: DogSize;
  activityLevel: ActivityLevel;
  neutered: boolean;
  notes: string;
  updatedAt: string;
}

export interface DiaryEntry {
  id: string;
  petId: string;
  date: string;
  category: 'consulta' | 'peso' | 'sintoma' | 'exame' | 'geral';
  title: string;
  notes: string;
  weightKg?: number;
  encrypted?: boolean;
}

export interface VaccineRecord {
  id: string;
  petId: string;
  name: string;
  dose: string;
  appliedDate: string;
  nextDueDate: string;
  vetName: string;
  completed: boolean;
  notes: string;
}

export type CustomReminderType = 'racao' | 'passeio' | 'medicacao';

export interface RoutineTask {
  id: string;
  petId: string;
  title: string;
  time: string;
  category: 'alimentacao' | 'exercicio' | 'hidratacao' | 'higiene' | 'medicacao';
  completedToday: boolean;
  streakDays: number;
  reminderEnabled?: boolean;
  reminderType?: CustomReminderType;
}

export interface GeofenceReminder {
  id: string;
  petId: string;
  placeName: string;
  placeType: 'veterinario' | 'petshop' | 'parque' | 'farmacia' | 'outro';
  latitude: number;
  longitude: number;
  radiusMeters: number;
  pendingTask: string;
  active: boolean;
  lastTriggeredAt?: string;
}

export interface UserProfile {
  displayName: string;
  email: string;
  phone: string;
  vetContact: string;
  themeMode: ThemeMode;
  notificationsEnabled: boolean;
  reminderIntervalHours: number;
  lastDataUpdateAt: string;
  twoFactorEnabled: boolean;
  totpEnvelope: string;
  totpRecoveryCount: number;
  role?: 'admin' | 'user';
  /** @deprecated Legacy field automatically scrubbed during migration */
  totpSecret?: string;
  e2eeEnabled: boolean;
  e2eeSalt: string;
  e2eeVerifier: string;
}

export interface WeeklyPerformancePoint {
  day: string;
  routinePct: number;
  exerciseMin: number;
  waterPct: number;
}

export interface AppState {
  user: UserProfile;
  pets: PetProfile[];
  activePetId: string;
  diary: DiaryEntry[];
  vaccines: VaccineRecord[];
  routines: RoutineTask[];
  locations: GeofenceReminder[];
  weeklyHistory: WeeklyPerformancePoint[];
}
