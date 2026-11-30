import type { DiaryEntry, DogBreed, DogSize, PetProfile } from '../types';

export interface WeightChartPoint {
  id: string;
  date: string;
  dateLabel: string;
  weightKg: number;
  sourceLabel: string;
  idealMin?: number;
  idealMax?: number;
  breedAvgKg?: number;
}

export interface BreedGrowthPoint {
  ageLabel: string;
  ageMonths: number;
  breedAvgKg: number;
  breedMinKg: number;
  breedMaxKg: number;
  petWeightKg?: number;
}

export interface WeightTrendAnalysis {
  direction: 'up' | 'down' | 'stable';
  deltaKg: number;
  minWeight: number;
  maxWeight: number;
  currentWeight: number;
  headline: string;
  detail: string;
  statusTone: 'healthy' | 'warning' | 'alert';
}

export interface BreedGrowthComparisonSummary {
  breedName: string;
  expectedNowKg: number;
  adultAvgKg: number;
  diffKg: number;
  diffPct: number;
  statusLabel: string;
  detail: string;
  statusTone: 'healthy' | 'warning' | 'alert';
}

const MATURITY_MONTHS_BY_SIZE: Record<DogSize, number> = {
  mini: 9,
  pequeno: 10,
  medio: 12,
  grande: 16,
  gigante: 22,
};

function formatShortBrDate(isoDate: string): string {
  const clean = (isoDate || '').slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean || 'Hoje';
  return `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`;
}

export function getBreedAdultAverageWeight(breed?: DogBreed, fallbackSize?: DogSize): number {
  if (breed) {
    return Number(((breed.weightRange.min + breed.weightRange.max) / 2).toFixed(1));
  }
  const fallbackBySize: Record<DogSize, number> = {
    mini: 3.5,
    pequeno: 8,
    medio: 17,
    grande: 32,
    gigante: 55,
  };
  return fallbackBySize[fallbackSize || 'medio'];
}

/**
 * Computes expected average breed weight (kg) for a given age in months,
 * modeling canine growth curves by breed size from brazilBreeds.
 */
export function getBreedExpectedWeightForAge(
  targetAdultKg: number,
  size: DogSize,
  ageMonths: number
): number {
  const maturity = MATURITY_MONTHS_BY_SIZE[size] || 12;
  const clampedAge = Math.max(1, ageMonths);
  if (clampedAge >= maturity) {
    return Number(targetAdultKg.toFixed(1));
  }
  // Smooth canine growth trajectory (~15% adult weight at 2m, rising smoothly to 100% at maturity)
  const progress = clampedAge / maturity;
  const growthFraction = 0.12 + 0.88 * Math.pow(progress, 0.82);
  return Number(Math.max(0.3, targetAdultKg * growthFraction).toFixed(1));
}

/**
 * Builds a chronological weight series from diary weight entries and the pet's current weight,
 * enriched with the expected breed average weight at the time of each measurement.
 */
export function buildWeightHistorySeries(
  pet: PetProfile,
  diaryEntries: DiaryEntry[],
  breed?: DogBreed
): WeightChartPoint[] {
  const idealMin = breed?.weightRange.min;
  const idealMax = breed?.weightRange.max;
  const effectiveSize = breed?.size || pet.size;
  const adultAvg = getBreedAdultAverageWeight(breed, effectiveSize);
  const currentAgeMonths = Math.max(1, Math.round((pet.ageYears || 0) * 12));

  const diaryWeights = diaryEntries
    .filter(
      (entry) =>
        entry.petId === pet.id &&
        typeof entry.weightKg === 'number' &&
        Number.isFinite(entry.weightKg) &&
        entry.weightKg > 0
    )
    .map((entry, idx) => ({
      id: entry.id || `w_${idx}`,
      date: (entry.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
      weightKg: Number(entry.weightKg!.toFixed(2)),
      sourceLabel: entry.title || 'Registro no diário',
    }));

  // Sort chronologically (oldest -> newest), preserving insertion sequence on same-day entries
  diaryWeights.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const today = new Date().toISOString().slice(0, 10);
  const todayMs = Date.parse(today) || Date.now();
  const currentRounded = Number(pet.weightKg.toFixed(2));

  const expectedAtDate = (isoDate: string): number => {
    const entryMs = Date.parse(isoDate);
    const monthsAgo =
      Number.isFinite(entryMs) && entryMs <= todayMs
        ? (todayMs - entryMs) / (30.44 * 86400_000)
        : 0;
    const ageAtEntryMonths = Math.max(1.5, currentAgeMonths - monthsAgo);
    return getBreedExpectedWeightForAge(adultAvg, effectiveSize, ageAtEntryMonths);
  };

  if (diaryWeights.length === 0) {
    return [
      {
        id: `current_${pet.id}`,
        date: today,
        dateLabel: formatShortBrDate(today),
        weightKg: currentRounded,
        sourceLabel: 'Peso atual do perfil',
        idealMin,
        idealMax,
        breedAvgKg: expectedAtDate(today),
      },
    ];
  }

  const lastEntry = diaryWeights[diaryWeights.length - 1];
  const dateCounts = new Map<string, number>();
  const points: WeightChartPoint[] = diaryWeights.map((pt) => {
    const baseLabel = formatShortBrDate(pt.date);
    const seenCount = (dateCounts.get(baseLabel) || 0) + 1;
    dateCounts.set(baseLabel, seenCount);
    return {
      ...pt,
      dateLabel: seenCount > 1 ? `${baseLabel} (#${seenCount})` : baseLabel,
      idealMin,
      idealMax,
      breedAvgKg: expectedAtDate(pt.date),
    };
  });

  // If the tutor updated pet.weightKg without logging a new diary entry yet, reflect it as the latest live point
  if (Math.abs(lastEntry.weightKg - currentRounded) >= 0.05) {
    points.push({
      id: `live_${pet.id}`,
      date: today,
      dateLabel: `${formatShortBrDate(today)} (Atual)`,
      weightKg: currentRounded,
      sourceLabel: 'Peso atualizado no perfil',
      idealMin,
      idealMax,
      breedAvgKg: expectedAtDate(today),
    });
  }

  return points;
}

/**
 * Generates an age-based breed growth curve (2 months to adult maturity) from brazilBreeds,
 * placing the active dog's current weight on its matching age milestone for direct visual comparison.
 */
export function buildBreedGrowthComparisonSeries(
  pet: PetProfile,
  breed?: DogBreed
): BreedGrowthPoint[] {
  const effectiveSize = breed?.size || pet.size;
  const adultMin = breed?.weightRange.min ?? Math.max(1, pet.weightKg * 0.85);
  const adultMax = breed?.weightRange.max ?? pet.weightKg * 1.15;
  const adultAvg = getBreedAdultAverageWeight(breed, effectiveSize);
  const maturity = MATURITY_MONTHS_BY_SIZE[effectiveSize] || 12;

  const baseMilestones = [2, 4, 6, 9, 12, 16, 20, 24];
  const petMonths = Math.max(2, Math.min(24, Math.round((pet.ageYears || 1) * 12)));
  const allMilestones = Array.from(new Set([...baseMilestones, petMonths])).sort((a, b) => a - b);

  let petMilestoneAssigned = false;

  return allMilestones.map((ageMonths) => {
    const isPetSlot =
      !petMilestoneAssigned &&
      (ageMonths === petMonths || (petMonths >= 24 && ageMonths === 24));
    if (isPetSlot) petMilestoneAssigned = true;

    const avgKg = getBreedExpectedWeightForAge(adultAvg, effectiveSize, ageMonths);
    const minKg = getBreedExpectedWeightForAge(adultMin, effectiveSize, ageMonths);
    const maxKg = getBreedExpectedWeightForAge(adultMax, effectiveSize, ageMonths);

    let ageLabel = `${ageMonths}m`;
    if (ageMonths === 12) ageLabel = '1 ano';
    else if (ageMonths === 24) ageLabel = '2+ anos';
    else if (ageMonths === maturity) ageLabel = `${ageMonths}m (Adulto)`;

    return {
      ageLabel,
      ageMonths,
      breedAvgKg: avgKg,
      breedMinKg: minKg,
      breedMaxKg: maxKg,
      petWeightKg: isPetSlot ? Number(pet.weightKg.toFixed(1)) : undefined,
    };
  });
}

export function evaluateBreedGrowthComparison(
  pet: PetProfile,
  breed?: DogBreed
): BreedGrowthComparisonSummary {
  const effectiveSize = breed?.size || pet.size;
  const adultAvgKg = getBreedAdultAverageWeight(breed, effectiveSize);
  const ageMonths = Math.max(2, Math.round((pet.ageYears || 1) * 12));
  const expectedNowKg = getBreedExpectedWeightForAge(adultAvgKg, effectiveSize, ageMonths);
  const diffKg = Number((pet.weightKg - expectedNowKg).toFixed(1));
  const diffPct = expectedNowKg > 0 ? Math.round((diffKg / expectedNowKg) * 100) : 0;
  const breedName = breed?.name || 'Referência do porte';

  if (Math.abs(diffPct) <= 12) {
    return {
      breedName,
      expectedNowKg,
      adultAvgKg,
      diffKg,
      diffPct,
      statusLabel: 'Desenvolvimento dentro do esperado para a raça',
      detail: `${pet.name} (${pet.weightKg.toFixed(1)} kg) está próximo da média esperada para ${breedName} nesta fase (${expectedNowKg.toFixed(1)} kg; desvio ${diffKg >= 0 ? '+' : ''}${diffKg.toFixed(1)} kg).`,
      statusTone: 'healthy',
    };
  }

  if (diffPct > 12) {
    return {
      breedName,
      expectedNowKg,
      adultAvgKg,
      diffKg,
      diffPct,
      statusLabel: 'Acima da média esperada para a raça',
      detail: `${pet.name} está ${diffPct}% (+${diffKg.toFixed(1)} kg) acima da curva média de ${breedName} (${expectedNowKg.toFixed(1)} kg). Avalie escore corporal e ajuste calórico.`,
      statusTone: diffPct >= 22 ? 'alert' : 'warning',
    };
  }

  return {
    breedName,
    expectedNowKg,
    adultAvgKg,
    diffKg,
    diffPct,
    statusLabel: 'Abaixo da média esperada para a raça',
    detail: `${pet.name} está ${Math.abs(diffPct)}% (${diffKg.toFixed(1)} kg) abaixo da média de ${breedName} (${expectedNowKg.toFixed(1)} kg). Verifique aporte nutricional.`,
    statusTone: diffPct <= -22 ? 'alert' : 'warning',
  };
}

export function analyzeWeightTrend(
  points: WeightChartPoint[],
  breed?: DogBreed
): WeightTrendAnalysis {
  const currentWeight = points[points.length - 1]?.weightKg ?? 0;
  const firstWeight = points[0]?.weightKg ?? currentWeight;
  const deltaKg = Number((currentWeight - firstWeight).toFixed(2));

  const weights = points.map((p) => p.weightKg);
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);

  const direction: WeightTrendAnalysis['direction'] =
    deltaKg >= 0.3 ? 'up' : deltaKg <= -0.3 ? 'down' : 'stable';

  const aboveMax = breed ? currentWeight > breed.weightRange.max * 1.12 : false;
  const slightlyAboveMax = breed ? currentWeight > breed.weightRange.max : false;
  const belowMin = breed ? currentWeight < breed.weightRange.min * 0.88 : false;

  if (aboveMax) {
    return {
      direction,
      deltaKg,
      minWeight,
      maxWeight,
      currentWeight,
      headline: 'Alerta de sobrepeso / obesidade',
      detail: `${currentWeight.toFixed(1)} kg está acima da faixa de referência da raça (${breed!.weightRange.min}–${breed!.weightRange.max} kg). Reduza petiscos e ajuste as calorias.`,
      statusTone: 'alert',
    };
  }

  if (belowMin) {
    return {
      direction,
      deltaKg,
      minWeight,
      maxWeight,
      currentWeight,
      headline: 'Abaixo da faixa de referência',
      detail: `${currentWeight.toFixed(1)} kg está abaixo do esperado para a raça (${breed!.weightRange.min}–${breed!.weightRange.max} kg). Avalie dieta e check-up.`,
      statusTone: 'warning',
    };
  }

  if (points.length === 1) {
    return {
      direction: 'stable',
      deltaKg: 0,
      minWeight,
      maxWeight,
      currentWeight,
      headline: 'Linha de base inicial registrada',
      detail: 'Registre novas pesagens periodicamente para acompanhar crescimento, manutenção ou ganho excessivo ao longo dos meses.',
      statusTone: slightlyAboveMax ? 'warning' : 'healthy',
    };
  }

  if (direction === 'up') {
    return {
      direction,
      deltaKg,
      minWeight,
      maxWeight,
      currentWeight,
      headline: `Tendência de ganho (+${deltaKg.toFixed(1)} kg)`,
      detail: slightlyAboveMax
        ? 'O peso subiu e encostou no limite superior da raça. Monitore o escore corporal (ECC).'
        : 'Evolução ascendente dentro do esperado; acompanhe se é crescimento saudável ou início de sobrepeso.',
      statusTone: slightlyAboveMax ? 'warning' : 'healthy',
    };
  }

  if (direction === 'down') {
    return {
      direction,
      deltaKg,
      minWeight,
      maxWeight,
      currentWeight,
      headline: `Tendência de redução (${deltaKg.toFixed(1)} kg)`,
      detail: 'Houve redução gradual em relação ao primeiro registro. Confirme se faz parte de plano nutricional controlado.',
      statusTone: 'healthy',
    };
  }

  return {
    direction: 'stable',
    deltaKg,
    minWeight,
    maxWeight,
    currentWeight,
    headline: 'Peso estável no período',
    detail: breed
      ? `Oscilação mínima dentro da faixa saudável de ${breed.weightRange.min}–${breed.weightRange.max} kg.`
      : 'Oscilação mínima entre as pesagens registradas.',
    statusTone: 'healthy',
  };
}
