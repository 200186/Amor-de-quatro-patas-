import { jsPDF } from 'jspdf';
import type { AppState, DiaryEntry, DogBreed, PetProfile } from '../types';

export interface PetMetricsSummary {
  kcalDay: number;
  kibbleGrams: number;
  waterMl: number;
  exerciseMin: number;
  idealWeightLabel: string;
  bmiStatus: string;
}

export function calculatePetMetrics(pet: PetProfile, breed?: DogBreed): PetMetricsSummary {
  const rer = 70 * Math.pow(Math.max(pet.weightKg, 0.5), 0.75);
  const activityFactors: Record<PetProfile['activityLevel'], number> = {
    sedentario: 1.2,
    moderado: 1.5,
    ativo: 1.8,
    atleta: 2.2,
  };
  let factor = activityFactors[pet.activityLevel] || 1.5;
  if (pet.neutered) factor *= 0.9;
  if (pet.ageYears < 1) factor = Math.max(factor, 2.0);
  if (pet.ageYears >= 8) factor *= 0.85;

  const kcalDay = Math.round(rer * factor);
  const kibbleGrams = Math.round(kcalDay / 3.5);
  const waterMl = Math.round(pet.weightKg * 55);
  const baseExercise = breed ? breed.exerciseMinDay : pet.ageYears >= 8 ? 30 : 50;
  const exerciseMin = pet.ageYears >= 9 ? Math.max(20, Math.round(baseExercise * 0.7)) : baseExercise;

  let idealWeightLabel = 'Faixa padrão do porte';
  let bmiStatus = 'Peso dentro da faixa saudável';

  if (breed) {
    idealWeightLabel = `${breed.weightRange.min}–${breed.weightRange.max} kg`;
    if (pet.weightKg > breed.weightRange.max * 1.12) {
      bmiStatus = 'Sobrepeso — ajuste calórico recomendado';
    } else if (pet.weightKg < breed.weightRange.min * 0.88) {
      bmiStatus = 'Abaixo do peso — avaliar nutrição';
    }
  } else if (pet.weightKg > 45 && pet.size !== 'gigante') {
    bmiStatus = 'Atenção ao peso corporal';
  }

  return { kcalDay, kibbleGrams, waterMl, exerciseMin, idealWeightLabel, bmiStatus };
}

/**
 * Normalizes text for jsPDF built-in Helvetica (Windows-1252), preserving Portuguese accents
 * while stripping unsupported glyphs/emojis that would render as garbled symbols.
 */
function toPdfSafeText(input: string): string {
  return (input || '')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const CATEGORY_LABEL: Record<DiaryEntry['category'], string> = {
  consulta: 'Consulta',
  peso: 'Peso',
  exame: 'Exame',
  sintoma: 'Sintoma',
  geral: 'Geral',
};

const ACTIVITY_LABEL: Record<PetProfile['activityLevel'], string> = {
  sedentario: 'Sedentário',
  moderado: 'Moderado',
  ativo: 'Ativo',
  atleta: 'Atleta',
};

function drawDocumentHeader(doc: jsPDF, subtitle: string, tutorName: string): number {
  doc.setFillColor(8, 21, 42);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 33, 210, 1.2, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('AMOR DE QUATRO PATAS', 15, 14);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(220, 229, 240);
  doc.setFontSize(10);
  doc.text(toPdfSafeText(subtitle), 15, 21);
  doc.setFontSize(9);
  doc.text(
    toPdfSafeText(`Emitido em: ${new Date().toLocaleDateString('pt-BR')} | Tutor: ${tutorName || 'Tutor'}`),
    15,
    27
  );
  return 44;
}

function addPageFooters(doc: jsPDF, petName: string): void {
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(15, 284, 195, 284);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      toPdfSafeText(`Amor de Quatro Patas - Prontuário de ${petName}`),
      15,
      289
    );
    doc.text(`Página ${i} de ${totalPages}`, 195, 289, { align: 'right' });
  }
}

function createPdfCursor(doc: jsPDF, initialY: number) {
  let y = initialY;
  const pageBottom = 276;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageBottom) {
      doc.addPage();
      y = 20;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setTextColor(8, 21, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text(toPdfSafeText(title), 15, y);
    y += 2;
    doc.setDrawColor(212, 175, 55);
    doc.line(15, y, 195, y);
    y += 6;
  };

  const addParagraph = (text: string, indent = 15, fontSize = 9.5, color: [number, number, number] = [55, 65, 81]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const maxWidth = 195 - indent;
    const lines = doc.splitTextToSize(toPdfSafeText(text), maxWidth) as string[];
    const lineHeight = fontSize * 0.48;
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, indent, y);
      y += lineHeight;
    }
    y += 1.5;
  };

  const addGap = (mm: number) => {
    y += mm;
  };

  return {
    getY: () => y,
    setY: (nextY: number) => {
      y = nextY;
    },
    ensureSpace,
    addSectionTitle,
    addParagraph,
    addGap,
  };
}

export function generateWeeklyPdfReport(state: AppState, pet: PetProfile, breed?: DogBreed): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const metrics = calculatePetMetrics(pet, breed);
  const petVaccines = state.vaccines.filter((v) => v.petId === pet.id);
  const petDiary = [...state.diary.filter((d) => d.petId === pet.id)].sort((a, b) =>
    b.date.localeCompare(a.date)
  );
  const petRoutines = state.routines.filter((r) => r.petId === pet.id);

  const avgRoutine =
    state.weeklyHistory.length > 0
      ? Math.round(
          state.weeklyHistory.reduce((acc, p) => acc + p.routinePct, 0) / state.weeklyHistory.length
        )
      : 0;
  const totalExerciseWeek = state.weeklyHistory.reduce((acc, p) => acc + p.exerciseMin, 0);
  const avgWater =
    state.weeklyHistory.length > 0
      ? Math.round(
          state.weeklyHistory.reduce((acc, p) => acc + p.waterPct, 0) / state.weeklyHistory.length
        )
      : 0;

  const startY = drawDocumentHeader(
    doc,
    'Relatório Completo de Saúde, Nutrição e Diário Clínico',
    state.user.displayName
  );
  const cursor = createPdfCursor(doc, startY);

  // 1. Perfil Clínico
  cursor.addSectionTitle(`1. Perfil Clínico: ${pet.name}`);
  cursor.addParagraph(
    `Raça: ${breed?.name || pet.breedId} (${breed?.fciGroup || 'Brasil'} - ${breed?.origin || 'Nacional'})`
  );
  cursor.addParagraph(
    `Peso atual: ${pet.weightKg} kg | Faixa ideal: ${metrics.idealWeightLabel} | Idade: ${pet.ageYears} anos | Porte: ${pet.size}`
  );
  cursor.addParagraph(
    `Nível de atividade: ${ACTIVITY_LABEL[pet.activityLevel]} | Castrado: ${pet.neutered ? 'Sim' : 'Não'} | Status: ${metrics.bmiStatus}`
  );
  cursor.addGap(3);

  // 2. Metas Diárias Personalizadas
  cursor.addSectionTitle('2. Metas Diárias Personalizadas');
  cursor.addParagraph(
    `Energia (MER): ${metrics.kcalDay} kcal/dia | Ração seca estimada: ${metrics.kibbleGrams} g/dia | Hidratação alvo: ${metrics.waterMl} ml/dia | Exercício diário: ${metrics.exerciseMin} min/dia`
  );
  cursor.addGap(3);

  // 3. Desempenho Semanal
  cursor.addSectionTitle('3. Análise de Desempenho Semanal');
  cursor.addParagraph(
    `Adesão média à rotina: ${avgRoutine}% | Exercícios acumulados: ${totalExerciseWeek} min | Hidratação média: ${avgWater}%`
  );
  state.weeklyHistory.forEach((pt) => {
    cursor.addParagraph(
      `* ${pt.day}: Rotina ${pt.routinePct}% | Exercício ${pt.exerciseMin} min | Hidratação ${pt.waterPct}%`,
      18,
      9.2
    );
  });
  cursor.addGap(3);

  // 4. Carteira de Vacinação
  cursor.addSectionTitle('4. Carteira de Vacinação e Prevenção');
  if (petVaccines.length === 0) {
    cursor.addParagraph('Nenhuma vacina registrada no perfil.');
  } else {
    petVaccines.forEach((v) => {
      const status = v.completed ? 'Em dia' : 'Pendente';
      cursor.addParagraph(
        `* ${v.name} (${v.dose}) - Aplicada: ${v.appliedDate || '-'} | Próxima: ${v.nextDueDate} [${status}]`,
        18,
        9.2
      );
    });
  }
  cursor.addGap(3);

  // 5. Rotina Diária
  const doneCount = petRoutines.filter((r) => r.completedToday).length;
  cursor.addSectionTitle('5. Rotina Diária');
  cursor.addParagraph(`Tarefas concluídas hoje: ${doneCount}/${petRoutines.length}`);
  petRoutines.forEach((r) => {
    cursor.addParagraph(
      `* [${r.completedToday ? 'OK' : 'Pendente'}] ${r.time} - ${r.title} (${r.category}, sequência: ${r.streakDays} dias)`,
      18,
      9.2
    );
  });
  cursor.addGap(3);

  // 6. Diário Clínico Completo (todos os registros)
  cursor.addSectionTitle(`6. Diário Clínico Completo (${petDiary.length} registros)`);
  if (petDiary.length === 0) {
    cursor.addParagraph('Nenhum registro salvo no diário clínico.');
  } else {
    petDiary.forEach((entry) => {
      const catLabel = CATEGORY_LABEL[entry.category] || entry.category;
      const weightText = entry.weightKg ? ` | Peso: ${entry.weightKg} kg` : '';
      cursor.ensureSpace(14);
      cursor.addParagraph(
        `[${entry.date}] ${entry.title} (${catLabel}${weightText})`,
        15,
        9.5,
        [8, 21, 42]
      );
      cursor.addParagraph(entry.notes || 'Sem observações adicionais.', 19, 9);
    });
  }

  // 7. Diretrizes da Raça / SRD
  if (breed) {
    cursor.addGap(3);
    cursor.addSectionTitle(`7. Diretrizes Genéticas e Comportamentais (${breed.name})`);
    cursor.addParagraph(`Comportamento: ${breed.behavioralTraits}`);
    cursor.addParagraph(`Necessidades de exercício: ${breed.exerciseNeeds}`);
    cursor.addParagraph(`Predisposições genéticas: ${breed.geneticPredispositions}`);
    cursor.addParagraph(`Clima no Brasil: ${breed.brazilClimateTip}`);
  }

  addPageFooters(doc, pet.name);

  const safeName = toPdfSafeText(pet.name).replace(/[^a-zA-Z0-9_-]/g, '_') || 'Pet';
  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`Relatorio_${safeName}_${dateStamp}.pdf`);
}

export function generateDiaryPdfReport(
  state: AppState,
  pet: PetProfile,
  entries: DiaryEntry[],
  breed?: DogBreed
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const metrics = calculatePetMetrics(pet, breed);
  const sortedEntries = [...entries].sort((a, b) => b.date.localeCompare(a.date));

  const startY = drawDocumentHeader(
    doc,
    'Diário Clínico e Histórico de Saúde Canina',
    state.user.displayName
  );
  const cursor = createPdfCursor(doc, startY);

  cursor.addSectionTitle(`Resumo do Paciente: ${pet.name}`);
  cursor.addParagraph(
    `Raça: ${breed?.name || pet.breedId} | Peso atual: ${pet.weightKg} kg (Ideal: ${metrics.idealWeightLabel}) | Idade: ${pet.ageYears} anos`
  );
  cursor.addParagraph(
    `Meta calórica: ${metrics.kcalDay} kcal/dia (${metrics.kibbleGrams} g/dia) | Hidratação: ${metrics.waterMl} ml/dia | Status: ${metrics.bmiStatus}`
  );

  const weightLogs = sortedEntries.filter((e) => typeof e.weightKg === 'number');
  if (weightLogs.length > 0) {
    const weights = weightLogs.map((w) => w.weightKg as number);
    const minW = Math.min(...weights);
    const maxW = Math.max(...weights);
    cursor.addParagraph(
      `Histórico de pesagens no diário (${weightLogs.length} registros): mínima ${minW} kg | máxima ${maxW} kg | último registro ${weightLogs[0].weightKg} kg em ${weightLogs[0].date}.`
    );
  }
  cursor.addGap(4);

  cursor.addSectionTitle(`Registros do Diário (${sortedEntries.length})`);
  if (sortedEntries.length === 0) {
    cursor.addParagraph('Nenhum registro clínico encontrado para este pet.');
  } else {
    sortedEntries.forEach((entry, index) => {
      const catLabel = CATEGORY_LABEL[entry.category] || entry.category;
      const weightText = entry.weightKg ? ` | Peso: ${entry.weightKg} kg` : '';
      cursor.ensureSpace(16);
      cursor.addParagraph(
        `${index + 1}. [${entry.date}] ${entry.title} - ${catLabel}${weightText}`,
        15,
        10,
        [8, 21, 42]
      );
      cursor.addParagraph(entry.notes || 'Sem observações registradas.', 19, 9.2);
    });
  }

  addPageFooters(doc, pet.name);

  const safeName = toPdfSafeText(pet.name).replace(/[^a-zA-Z0-9_-]/g, '_') || 'Pet';
  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`Diario_Clinico_${safeName}_${dateStamp}.pdf`);
}
