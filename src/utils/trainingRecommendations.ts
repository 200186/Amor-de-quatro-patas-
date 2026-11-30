import type { ActivityLevel, DogBreed, DogSize, PetProfile } from '../types';

export interface TrainingTip {
  id: string;
  title: string;
  description: string;
  durationLabel: string;
}

export interface SizeExerciseSuggestion {
  id: string;
  title: string;
  description: string;
  precaution: string;
}

export interface TrainingAndExercisePlan {
  activityLevel: ActivityLevel;
  activityLabel: string;
  effectiveSize: DogSize;
  sizeLabel: string;
  breedName: string;
  breedExerciseSummary: string;
  trainingTips: TrainingTip[];
  sizeExercises: SizeExerciseSuggestion[];
}

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentario: 'Sedentário',
  moderado: 'Moderado',
  ativo: 'Ativo',
  atleta: 'Atleta',
};

const SIZE_LABELS: Record<DogSize, string> = {
  mini: 'Porte Mini (até 5 kg)',
  pequeno: 'Porte Pequeno (5–10 kg)',
  medio: 'Porte Médio (10–25 kg)',
  grande: 'Porte Grande (25–45 kg)',
  gigante: 'Porte Gigante (+45 kg)',
};

const TRAINING_TIPS_BY_ACTIVITY: Record<ActivityLevel, TrainingTip[]> = {
  sedentario: [
    {
      id: 'sed_1',
      title: 'Micro-treinos de foco (5 min)',
      description:
        'Pratique comandos calmos como "Olha" e "Senta" usando parte da própria ração como recompensa, evitando calorias extras.',
      durationLabel: '5 min · 2x ao dia',
    },
    {
      id: 'sed_2',
      title: 'Tapete de farejo e caça guiada',
      description:
        'Esconda grãos de ração em toalhas dobradas ou caixas baixas para estimular o gasto calórico mental sem exigir impacto articular.',
      durationLabel: '10 min · Baixo impacto',
    },
    {
      id: 'sed_3',
      title: 'Toque de focinho (Target)',
      description:
        'Ensine o cão a encostar o focinho na palma da mão em deslocamentos curtos dentro de casa para reativar a disposição.',
      durationLabel: '3 séries de 5 repetições',
    },
  ],
  moderado: [
    {
      id: 'mod_1',
      title: 'Obediência com pausas de calma',
      description:
        'Combine 10 minutos de "Senta", "Deita" e "Fica" intercalados com farejo livre para equilibrar estímulo mental e físico.',
      durationLabel: '10 min · Diário',
    },
    {
      id: 'mod_2',
      title: 'Treino de chamado com guia longa',
      description:
        'Em praças tranquilas, treine o comando "Vem" com guia de 3 a 5 metros e recompensa imediata ao retornar.',
      durationLabel: '8–10 min · Segurança',
    },
    {
      id: 'mod_3',
      title: 'Andar junto sem puxar',
      description:
        'Recompense cada 5 passos ao lado da sua perna durante o início do passeio antes de liberar o momento de farejo.',
      durationLabel: 'Primeiros 5 min do passeio',
    },
  ],
  ativo: [
    {
      id: 'ati_1',
      title: 'Controle de impulso pré-brincadeira',
      description:
        'Peça "Espera" por 5 a 10 segundos antes de lançar a bolinha ou liberar o passeio, canalizando a excitação com foco.',
      durationLabel: '12 min · Alta atenção',
    },
    {
      id: 'ati_2',
      title: 'Busca direcionada e troca ("Solta")',
      description:
        'Alterne brinquedos para ensinar o comando "Solta" de forma cooperativa, evitando perseguições descontroladas.',
      durationLabel: '10–15 min · Dinâmico',
    },
    {
      id: 'ati_3',
      title: 'Foco sob distração externa',
      description:
        'Treine trocas rápidas de direção e contato visual em calçadas movimentadas para manter atenção constante no tutor.',
      durationLabel: '10 min · Ambiente externo',
    },
  ],
  atleta: [
    {
      id: 'atl_1',
      title: 'Aquecimento e desaquecimento obrigatórios',
      description:
        'Inicie com 5 minutos de caminhada leve e giros amplos antes de corridas ou agility, encerrando com volta à calma gradual.',
      durationLabel: '5 min pré + 5 min pós',
    },
    {
      id: 'atl_2',
      title: 'Encadeamento de comandos e olfato avançado',
      description:
        'Combine sequências ("Senta -> Fica -> Busca objeto específico") para exaurir energia cognitiva além da física.',
      durationLabel: '15–20 min · Alta complexidade',
    },
    {
      id: 'atl_3',
      title: 'Autocontrole em alta velocidade',
      description:
        'Treine paradas imediatas ("Fica" à distância) para prevenir arrancadas bruscas que sobrecarregam ligamentos e coluna.',
      durationLabel: '8–10 min · Prevenção',
    },
  ],
};

const SIZE_EXERCISES: Record<DogSize, SizeExerciseSuggestion[]> = {
  mini: [
    {
      id: 'size_mini_1',
      title: 'Caminhadas curtas em piso regular',
      description:
        'Dois passeios de 15 a 20 minutos em calçadas planas, respeitando o passo curto sem forçar trotes longos.',
      precaution: 'Evitar escadas altas e saltos de sofás para proteger joelhos (luxação patelar).',
    },
    {
      id: 'size_mini_2',
      title: 'Circuito interno de olfato e obstáculos baixos',
      description:
        'Desvie por almofadas baixas ou cones improvisados para estimular coordenação e gasto energético em apartamentos.',
      precaution: 'Em filhotes mini, evitar jejum prolongado antes da atividade.',
    },
  ],
  pequeno: [
    {
      id: 'size_peq_1',
      title: 'Passeio exploratório com peitoral ergonômico',
      description:
        'Duas caminhadas diárias de 20 a 25 minutos priorizando paradas de farejo em gramados seguros.',
      precaution: 'Usar peitoral em H ou Y para não comprimir traqueia nem cervical.',
    },
    {
      id: 'size_peq_2',
      title: 'Cavaletti baixo e cabo-de-guerra horizontal',
      description:
        'Passo lento sobre obstáculos na altura do carpo e brincadeira suave sem elevar as patas dianteiras do chão.',
      precaution: 'Em raças alongadas (como Dachshund ou Shih-Tzu), proibir saltos verticais.',
    },
  ],
  medio: [
    {
      id: 'size_med_1',
      title: 'Caminhada ritmada com variação de terreno',
      description:
        'Dois passeios de 25 a 35 minutos alternando calçada, grama e terra batida para fortalecer tendões e coxins.',
      precaution: 'Levar água fresca e checar temperatura do asfalto nos dias quentes.',
    },
    {
      id: 'size_med_2',
      title: 'Busca controlada e propriocepção',
      description:
        'Faça de 5 a 8 lançamentos curtos (sem freadas bruscas em piso liso) combinados com apoio em superfície macia.',
      precaution: 'Sempre aquecer antes de arremessos rápidos.',
    },
  ],
  grande: [
    {
      id: 'size_gra_1',
      title: 'Trote leve ou caminhada contínua em superfície macia',
      description:
        'Passeios estruturados em grama ou saibro por 30 a 45 minutos, favorecendo massa muscular sem impacto excessivo.',
      precaution: 'Evitar corridas em concreto antes dos 15–18 meses por conta de displasia.',
    },
    {
      id: 'size_gra_2',
      title: 'Natação recreativa ou caminhada em inclinação suave',
      description:
        'Excelente condicionamento cardiovascular e fortalecimento de quadril/posteriores com impacto articular mínimo.',
      precaution: 'Secar bem orelhas após contato com água para prevenir otites.',
    },
  ],
  gigante: [
    {
      id: 'size_gig_1',
      title: 'Passeios moderados e fracionados nos horários frescos',
      description:
        'Caminhadas em ritmo constante de 20 a 30 minutos no início da manhã ou à noite para preservar coração e articulações.',
      precaution: 'Respeitar pausa mínima de 90 min após refeições (prevenção de torção gástrica).',
    },
    {
      id: 'size_gig_2',
      title: 'Fortalecimento lento em piso antiderrapante',
      description:
        'Exercícios de "Senta e Levanta" alinhado e caminhada controlada sobre passadeiras para sustentar o peso corporal.',
      precaution: 'Nunca estimular saltos ou corridas extenuantes no calor.',
    },
  ],
};

export function getTrainingAndExercisePlan(
  pet: PetProfile,
  breed?: DogBreed
): TrainingAndExercisePlan {
  const effectiveSize: DogSize = breed?.size || pet.size;
  const activityLevel: ActivityLevel = pet.activityLevel || 'moderado';

  return {
    activityLevel,
    activityLabel: ACTIVITY_LABELS[activityLevel],
    effectiveSize,
    sizeLabel: SIZE_LABELS[effectiveSize],
    breedName: breed?.name || 'Cão sem raça definida',
    breedExerciseSummary:
      breed?.exerciseNeeds ||
      `Meta ajustada para ${SIZE_LABELS[effectiveSize]} com nível ${ACTIVITY_LABELS[activityLevel].toLowerCase()}.`,
    trainingTips: TRAINING_TIPS_BY_ACTIVITY[activityLevel],
    sizeExercises: SIZE_EXERCISES[effectiveSize],
  };
}
