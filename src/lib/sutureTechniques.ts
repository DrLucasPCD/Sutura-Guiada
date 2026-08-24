import { distance, type Point3D } from "./motionAnalysis";

export type SutureTechniqueId =
  | "simple-interrupted"
  | "simple-continuous"
  | "vertical-mattress"
  | "horizontal-mattress"
  | "running-subcuticular";

export type TechniqueInstruction = {
  id: string;
  title: string;
  instruction: string;
  observableCue: string;
};

export type SutureTechnique = {
  id: SutureTechniqueId;
  name: string;
  shortName: string;
  summary: string;
  trainingGoal: string;
  visualPattern: string;
  caution: string;
  steps: TechniqueInstruction[];
};

export type TrajectorySample = {
  point: Point3D;
  speed: number;
  timestamp: number;
};

export type TrajectoryFeatures = {
  durationSeconds: number;
  horizontalRange: number;
  verticalRange: number;
  horizontalDominance: number;
  verticalDominance: number;
  directionChangesX: number;
  directionChangesY: number;
  movementBursts: number;
  pauses: number;
  continuity: number;
  netProgressRatio: number;
  sampleCount: number;
};

export type TechniquePrediction = {
  techniqueId: SutureTechniqueId;
  confidence: number;
  alternatives: Array<{ techniqueId: SutureTechniqueId; score: number }>;
  features: TrajectoryFeatures;
};

export type TechniqueMotionCue = {
  id: string;
  text: string;
};

export const SUTURE_TECHNIQUES: SutureTechnique[] = [
  {
    id: "simple-interrupted",
    name: "Sutura simples interrompida",
    shortName: "Simples interrompida",
    summary: "Pontos independentes, cada um finalizado com o próprio nó.",
    trainingGoal: "Repetir passagens simétricas e independentes, com pausas claras entre os pontos.",
    visualPattern: "Ciclos separados de aproximação, passagem, tração e nó.",
    caution: "Aproxime as bordas sem excesso de tensão e descarte a agulha com segurança ao terminar.",
    steps: [
      {
        id: "simple_prepare",
        title: "Prepare a passagem",
        instruction: "Centralize o primeiro ponto e posicione a agulha perpendicular ao pad.",
        observableCue: "Mão e porta-agulha estáveis antes da entrada.",
      },
      {
        id: "simple_arc",
        title: "Siga a curvatura",
        instruction: "Gire o punho de forma controlada, acompanhando a curva da agulha através do pad.",
        observableCue: "Trajetória contínua, sem empurrar a agulha em linha reta.",
      },
      {
        id: "simple_symmetry",
        title: "Busque simetria",
        instruction: "Faça a saída oposta à entrada, mantendo distância semelhante das duas bordas.",
        observableCue: "Entrada e saída alinhadas em relação à incisão simulada.",
      },
      {
        id: "simple_finish",
        title: "Finalize o ponto",
        instruction: "Aproxime as bordas sem apertar em excesso, faça o nó e pause antes do próximo ponto.",
        observableCue: "Pausa completa entre dois pontos independentes.",
      },
    ],
  },
  {
    id: "simple-continuous",
    name: "Sutura simples contínua",
    shortName: "Simples contínua",
    summary: "Passagens conectadas ao longo da incisão com ritmo uniforme.",
    trainingGoal: "Manter espaçamento, profundidade e tensão consistentes durante toda a linha.",
    visualPattern: "Repetições regulares com progressão contínua ao longo da incisão.",
    caution: "Evite tensão excessiva, que pode comprimir o pad e distorcer as bordas.",
    steps: [
      {
        id: "continuous_anchor",
        title: "Faça a ancoragem",
        instruction: "Comece em uma extremidade e estabilize a primeira passagem antes de avançar.",
        observableCue: "Início firme, sem deslocar o pad.",
      },
      {
        id: "continuous_rhythm",
        title: "Mantenha o ritmo",
        instruction: "Repita as passagens seguindo a curvatura da agulha, avançando de modo uniforme.",
        observableCue: "Cadência regular e poucas interrupções longas.",
      },
      {
        id: "continuous_spacing",
        title: "Padronize os pontos",
        instruction: "Mantenha espaçamento e distância das bordas semelhantes em toda a linha.",
        observableCue: "Progressão constante ao longo da incisão simulada.",
      },
      {
        id: "continuous_tension",
        title: "Controle a tensão",
        instruction: "Ajuste o fio progressivamente, sem franzir ou comprimir o pad.",
        observableCue: "Tração suave entre as passagens.",
      },
    ],
  },
  {
    id: "vertical-mattress",
    name: "Sutura em colchoeiro vertical",
    shortName: "Colchoeiro vertical",
    summary: "Combina uma passagem profunda e distante com outra superficial e próxima.",
    trainingGoal: "Executar o padrão longe-longe, perto-perto com alinhamento vertical.",
    visualPattern: "Duas passagens perpendiculares à incisão, uma ampla e outra curta.",
    caution: "Treine a aproximação suave; tensão excessiva pode marcar ou comprimir as bordas.",
    steps: [
      {
        id: "vertical_far",
        title: "Longe-longe",
        instruction: "Faça a primeira passagem mais distante das bordas e mais profunda no pad.",
        observableCue: "Arco amplo e perpendicular à incisão simulada.",
      },
      {
        id: "vertical_reverse",
        title: "Inverta a direção",
        instruction: "Recarregue a agulha para retornar pelo lado onde a primeira passagem terminou.",
        observableCue: "Pausa curta e reposicionamento seguro do porta-agulha.",
      },
      {
        id: "vertical_near",
        title: "Perto-perto",
        instruction: "Faça a segunda passagem mais próxima das bordas e mais superficial, alinhada à primeira.",
        observableCue: "Arco curto na mesma linha da passagem profunda.",
      },
      {
        id: "vertical_evert",
        title: "Aproxime e everta",
        instruction: "Tracione suavemente até aproximar e elevar as bordas do pad, sem comprimi-las.",
        observableCue: "As duas extremidades retornam ao mesmo lado.",
      },
    ],
  },
  {
    id: "horizontal-mattress",
    name: "Sutura em colchoeiro horizontal",
    shortName: "Colchoeiro horizontal",
    summary: "Duas passagens paralelas que distribuem a tensão ao longo das bordas.",
    trainingGoal: "Construir um retângulo simétrico com duas passagens paralelas.",
    visualPattern: "Ida e volta paralelas, separadas ao longo do eixo da incisão.",
    caution: "Use apenas tensão suficiente para aproximar; apertar demais pode comprimir o tecido.",
    steps: [
      {
        id: "horizontal_first",
        title: "Primeira travessia",
        instruction: "Faça uma passagem simétrica através das duas bordas do pad.",
        observableCue: "Entrada e saída à mesma distância da incisão.",
      },
      {
        id: "horizontal_shift",
        title: "Desloque em paralelo",
        instruction: "Inverta a agulha e desloque o ponto de retorno ao longo da incisão.",
        observableCue: "Pequeno avanço paralelo antes da volta.",
      },
      {
        id: "horizontal_return",
        title: "Faça o retorno",
        instruction: "Cruze novamente as bordas em sentido contrário, paralelamente à primeira passagem.",
        observableCue: "Trajeto retangular, sem cruzar as linhas.",
      },
      {
        id: "horizontal_finish",
        title: "Aproxime suavemente",
        instruction: "Tracione as extremidades de forma equilibrada e finalize sem comprimir o pad.",
        observableCue: "Distribuição uniforme da tensão nas duas passagens.",
      },
    ],
  },
  {
    id: "running-subcuticular",
    name: "Sutura intradérmica contínua",
    shortName: "Intradérmica contínua",
    summary: "Passagens alternadas dentro das bordas, com progressão longitudinal.",
    trainingGoal: "Manter profundidade, nível e avanço semelhantes nos dois lados.",
    visualPattern: "Movimento lateral contínuo e de pequena amplitude, alternando as bordas.",
    caution: "No simulador, priorize simetria e baixa tensão; a câmera não confirma a camada anatômica.",
    steps: [
      {
        id: "subcuticular_anchor",
        title: "Ancore a extremidade",
        instruction: "Estabilize o início e prepare a agulha para trabalhar dentro da borda do pad.",
        observableCue: "Início alinhado com o eixo da incisão.",
      },
      {
        id: "subcuticular_level",
        title: "Mantenha o mesmo nível",
        instruction: "Faça uma passagem curta em uma borda e saia no mesmo nível longitudinal.",
        observableCue: "Pequena amplitude perpendicular à incisão.",
      },
      {
        id: "subcuticular_alternate",
        title: "Alterne as bordas",
        instruction: "Repita na borda oposta, conservando profundidade e comprimento semelhantes.",
        observableCue: "Alternância regular de um lado para o outro.",
      },
      {
        id: "subcuticular_progress",
        title: "Avance sem franzir",
        instruction: "Progrida ao longo da incisão e ajuste o fio gradualmente, sem deformar o pad.",
        observableCue: "Trajetória longitudinal contínua e tensão uniforme.",
      },
    ],
  },
];

export const TECHNIQUE_BY_ID = Object.fromEntries(
  SUTURE_TECHNIQUES.map((technique) => [technique.id, technique]),
) as Record<SutureTechniqueId, SutureTechnique>;

const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

function countDirectionChanges(values: number[]): number {
  let changes = 0;
  let previousDirection = 0;
  for (let index = 1; index < values.length; index += 1) {
    const delta = values[index] - values[index - 1];
    if (Math.abs(delta) < 0.004) continue;
    const direction = Math.sign(delta);
    if (previousDirection !== 0 && direction !== previousDirection) changes += 1;
    previousDirection = direction;
  }
  return changes;
}

export function extractTrajectoryFeatures(
  samples: TrajectorySample[],
): TrajectoryFeatures {
  if (samples.length < 2) {
    return {
      durationSeconds: 0,
      horizontalRange: 0,
      verticalRange: 0,
      horizontalDominance: 1,
      verticalDominance: 1,
      directionChangesX: 0,
      directionChangesY: 0,
      movementBursts: 0,
      pauses: 0,
      continuity: 0,
      netProgressRatio: 0,
      sampleCount: samples.length,
    };
  }

  const xValues = samples.map((sample) => sample.point.x);
  const yValues = samples.map((sample) => sample.point.y);
  const horizontalRange = Math.max(...xValues) - Math.min(...xValues);
  const verticalRange = Math.max(...yValues) - Math.min(...yValues);
  const active = samples.map((sample) => sample.speed > 0.04);
  let movementBursts = active[0] ? 1 : 0;
  let pauses = 0;
  let pauseStartedAt: number | null = active[0] ? null : samples[0].timestamp;

  for (let index = 1; index < active.length; index += 1) {
    if (active[index] && !active[index - 1]) {
      movementBursts += 1;
      if (
        pauseStartedAt !== null &&
        samples[index].timestamp - pauseStartedAt >= 350
      ) {
        pauses += 1;
      }
      pauseStartedAt = null;
    } else if (!active[index] && active[index - 1]) {
      pauseStartedAt = samples[index].timestamp;
    }
  }

  let pathLength = 0;
  for (let index = 1; index < samples.length; index += 1) {
    pathLength += distance(samples[index - 1].point, samples[index].point);
  }
  const netDistance = distance(samples[0].point, samples.at(-1)!.point);

  return {
    durationSeconds:
      (samples.at(-1)!.timestamp - samples[0].timestamp) / 1000,
    horizontalRange,
    verticalRange,
    horizontalDominance: horizontalRange / Math.max(verticalRange, 0.015),
    verticalDominance: verticalRange / Math.max(horizontalRange, 0.015),
    directionChangesX: countDirectionChanges(xValues),
    directionChangesY: countDirectionChanges(yValues),
    movementBursts,
    pauses,
    continuity: active.filter(Boolean).length / active.length,
    netProgressRatio: netDistance / Math.max(pathLength, 0.001),
    sampleCount: samples.length,
  };
}

export function classifySutureTechnique(
  samples: TrajectorySample[],
): TechniquePrediction | null {
  const features = extractTrajectoryFeatures(samples);
  if (features.sampleCount < 30 || features.durationSeconds < 5) return null;

  const horizontal = clamp((features.horizontalDominance - 1) / 2.5);
  const vertical = clamp((features.verticalDominance - 1) / 2.5);
  const lowPauses = 1 - clamp(features.pauses / 4);
  const manyBursts = clamp((features.movementBursts - 1) / 4);
  const progress = clamp(features.netProgressRatio / 0.5);
  const returnPattern = 1 - progress;

  const scores: Record<SutureTechniqueId, number> = {
    "simple-interrupted": clamp(
      0.18 + manyBursts * 0.35 + clamp(features.pauses / 3) * 0.32 + returnPattern * 0.15,
    ),
    "simple-continuous": clamp(
      0.18 + features.continuity * 0.32 + lowPauses * 0.2 + manyBursts * 0.12 + progress * 0.18,
    ),
    "vertical-mattress": clamp(
      0.2 + vertical * 0.32 + clamp(features.directionChangesY / 5) * 0.28 + returnPattern * 0.2,
    ),
    "horizontal-mattress": clamp(
      0.2 + horizontal * 0.32 + clamp(features.directionChangesX / 5) * 0.28 + returnPattern * 0.2,
    ),
    "running-subcuticular": clamp(
      0.15 + horizontal * 0.28 + features.continuity * 0.23 + progress * 0.22 +
        (features.verticalRange < 0.14 ? 0.12 : 0),
    ),
  };

  const alternatives = (Object.entries(scores) as Array<[SutureTechniqueId, number]>)
    .map(([techniqueId, score]) => ({ techniqueId, score }))
    .sort((a, b) => b.score - a.score);
  const best = alternatives[0];
  const margin = best.score - alternatives[1].score;
  const completeness = clamp(features.durationSeconds / 10);
  const confidence = clamp(
    0.28 + best.score * 0.36 + margin * 0.75 + completeness * 0.12,
    0,
    0.92,
  );

  return {
    techniqueId: best.techniqueId,
    confidence,
    alternatives,
    features,
  };
}

export function getTechniqueMotionCue(
  techniqueId: SutureTechniqueId,
  samples: TrajectorySample[],
): TechniqueMotionCue | null {
  const features = extractTrajectoryFeatures(samples);
  if (features.sampleCount < 35 || features.durationSeconds < 4) return null;

  if (
    techniqueId === "simple-interrupted" &&
    features.continuity > 0.9 &&
    features.pauses === 0
  ) {
    return {
      id: "simple_add_pause",
      text: "Finalize cada ponto e faça uma pausa clara antes de iniciar o próximo.",
    };
  }
  if (
    techniqueId === "simple-continuous" &&
    features.pauses >= 3
  ) {
    return {
      id: "continuous_keep_cadence",
      text: "Tente manter uma cadência mais contínua entre as passagens.",
    };
  }
  if (
    techniqueId === "vertical-mattress" &&
    features.horizontalDominance > 2.2
  ) {
    return {
      id: "vertical_cross_wound",
      text: "Oriente as passagens longe-longe e perto-perto perpendicularmente à incisão.",
    };
  }
  if (
    techniqueId === "horizontal-mattress" &&
    features.verticalDominance > 2.2
  ) {
    return {
      id: "horizontal_parallel_return",
      text: "Desloque o retorno ao longo da incisão para manter as duas passagens paralelas.",
    };
  }
  if (
    techniqueId === "running-subcuticular" &&
    features.verticalRange > 0.24
  ) {
    return {
      id: "subcuticular_reduce_amplitude",
      text: "Reduza a amplitude transversal e progrida no eixo da incisão.",
    };
  }
  return null;
}
