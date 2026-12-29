/**
 * The plan card's own words, in the three languages of the product.
 *
 * Numbers and sizes arrive already written for the viewer's language
 * ("1,500", "1.500", "50 MB"), so a sentence only places them; `count` is
 * the plain number, for the one-or-many choice.
 *
 * The knowledge is "yours" and the sources are "yours": one person's or a
 * whole company's, the words are the same. The console is called Elephant.
 */
export type PlanCopy = {
  readonly product: string;
  readonly usedOf: (used: string, allowed: string) => string;
  readonly answersLabel: string;
  readonly storageLabel: string;
  /**
   * Whether the day answers run out may be said as a weekday ("on
   * Thursday"); where the sentence would not read right, it is a date.
   */
  readonly saysWeekdays: boolean;

  readonly goodWord: string;
  readonly knowledgeTitle: string;
  readonly knowledge: (
    buckets: number,
    sources: number,
    saidBuckets: string,
    saidSources: string,
  ) => string;
  readonly nothingSaved: string;
  readonly sources: (count: number, said: string) => string;
  readonly moreBuckets: (said: string) => string;
  readonly openKnowledge: string;

  readonly lowWord: string;
  /** `day` is a weekday or a date, or empty when it is not known. */
  readonly lowNote: (count: number, left: string, day: string) => string;
  readonly whichPlan: string;
  /** Sent as the person's next message when they press the button. */
  readonly whichPlanMessage: string;

  readonly holdWord: string;
  readonly monthTitle: string;
  readonly monthText: (allowed: string) => string;
  readonly dayTitle: string;
  /** `allowed` is the day's cap, or empty when it is not known. */
  readonly dayText: (allowed: string) => string;
  readonly storageTitle: string;
  /** `allowed` is the storage of the plan, or empty when it is not known. */
  readonly storageText: (allowed: string) => string;
  readonly questionLabel: string;
  readonly kept: string;
  readonly resumesLabel: string;
  readonly keepAsking: string;
  readonly addMore: string;
  readonly continueInElephant: string;
  readonly compare: string;
  readonly back: string;
  readonly noGuessing: string;
  readonly answers: (count: number, said: string) => string;
  readonly packLine: string;
  readonly planLine: (answers: string, storage: string) => string;
  readonly priceAMonth: (price: string) => string;
  readonly priceOnce: (price: string) => string;
  readonly fitsYou: string;
  readonly yourPlan: string;
  readonly tooSmall: string;

  readonly planChip: (plan: string) => string;
  readonly fitTitle: (perMonth: string) => string;
  readonly fitText: (days: number, perDay: string, storage: string) => string;
  readonly noPaceTitle: string;
  readonly noPaceText: (storage: string) => string;
  readonly includesLabel: string;
  readonly usedLabel: string;
  readonly choose: (plan: string) => string;
  readonly seePlans: string;

  readonly againWord: string;
  readonly againTitle: string;
  /** Said in place of `againTitle` when it was the storage that was full. */
  readonly roomTitle: string;
  readonly onPlanNow: (plan: string, allowed: string) => string;
  readonly onPlanNowRoom: (plan: string, storage: string) => string;
  readonly answersLeftNow: (count: number, left: string) => string;
  /** `storage` is how much is used of how much: "12 of 50 MB". */
  readonly roomNow: (storage: string) => string;
  readonly quoted: (question: string) => string;
  readonly askItNow: string;
};

const quoted = (question: string) => `“${question}”`;

const en: PlanCopy = {
  product: "Elephant",
  usedOf: (used, allowed) => `${used} of ${allowed}`,
  answersLabel: "Answers this month",
  storageLabel: "Storage",
  saysWeekdays: true,

  goodWord: "All good",
  knowledgeTitle: "Your knowledge",
  knowledge: (buckets, sources, saidBuckets, saidSources) =>
    `${saidBuckets} ${buckets === 1 ? "bucket" : "buckets"}, ${saidSources} ${sources === 1 ? "source" : "sources"}.`,
  nothingSaved: "Nothing saved yet.",
  sources: (count, said) => `${said} ${count === 1 ? "source" : "sources"}`,
  moreBuckets: (said) => `and ${said} more`,
  openKnowledge: "Open your knowledge in Elephant",

  lowWord: "Running low",
  lowNote: (count, left, day) =>
    `${left} ${count === 1 ? "answer" : "answers"} left.${day ? ` At this pace they run out on ${day}.` : ""}`,
  whichPlan: "Which plan fits me?",
  whichPlanMessage: "Which Elephant plan fits me?",

  holdWord: "On hold",
  monthTitle: "This month's answers are used",
  monthText: (allowed) =>
    `All ${allowed} are used. Your sources are safe and still searchable in Elephant.`,
  dayTitle: "Today's answers are used",
  dayText: (allowed) =>
    `${allowed ? `All ${allowed} for today are used.` : "All of today's answers are used."} They start again tomorrow, at 00:00 UTC.`,
  storageTitle: "Your storage is full",
  storageText: (allowed) =>
    `${allowed ? `All ${allowed} are used` : "There is no room left"}, so nothing more can be added. Answers still work.`,
  questionLabel: "Your question",
  kept: "kept",
  resumesLabel: "Answers start again",
  keepAsking: "Keep asking now",
  addMore: "Add more now",
  continueInElephant: "Continue in Elephant",
  compare: "Compare all plans",
  back: "Back",
  noGuessing: "I won't answer from general knowledge in the meantime.",
  answers: (count, said) => `${said} ${count === 1 ? "answer" : "answers"}`,
  packLine: "Added once, for this month only",
  planLine: (answers, storage) => `${answers} answers · ${storage}`,
  priceAMonth: (price) => `${price}/mo`,
  priceOnce: (price) => `${price} once`,
  fitsYou: "Fits you",
  yourPlan: "Your plan",
  tooSmall: "too small",

  planChip: (plan) => `${plan} plan`,
  fitTitle: (perMonth) => `About ${perMonth} answers a month`,
  fitText: (days, perDay, storage) =>
    `Going by your last ${days === 1 ? "day" : `${days} days`}: ${perDay} a day. Your sources take ${storage}.`,
  noPaceTitle: "Your answers this month",
  noPaceText: (storage) =>
    `Nothing asked yet this month. Your sources take ${storage}.`,
  includesLabel: "Your plan includes",
  usedLabel: "Used this month",
  choose: (plan) => `Choose ${plan} in Elephant`,
  seePlans: "See the plans in Elephant",

  againWord: "On again",
  againTitle: "Answers are on again",
  roomTitle: "You have room again",
  onPlanNow: (plan, allowed) =>
    `You're on ${plan} now: ${allowed} answers a month.`,
  onPlanNowRoom: (plan, storage) =>
    `You're on ${plan} now: ${storage} of storage.`,
  answersLeftNow: (count, left) =>
    `You have ${left} ${count === 1 ? "answer" : "answers"} left this month.`,
  roomNow: (storage) => `Your sources take ${storage}.`,
  quoted,
  askItNow: "Ask it now",
};

const es: PlanCopy = {
  product: "Elephant",
  usedOf: (used, allowed) => `${used} de ${allowed}`,
  answersLabel: "Respuestas este mes",
  storageLabel: "Almacenamiento",
  saysWeekdays: true,

  goodWord: "Todo en orden",
  knowledgeTitle: "Tu conocimiento",
  knowledge: (buckets, sources, saidBuckets, saidSources) =>
    `${saidBuckets} ${buckets === 1 ? "bucket" : "buckets"}, ${saidSources} ${sources === 1 ? "fuente" : "fuentes"}.`,
  nothingSaved: "Aún no has guardado nada.",
  sources: (count, said) => `${said} ${count === 1 ? "fuente" : "fuentes"}`,
  moreBuckets: (said) => `y ${said} más`,
  openKnowledge: "Abrir tu conocimiento en Elephant",

  lowWord: "Quedan pocas",
  lowNote: (count, left, day) =>
    `${count === 1 ? `Queda ${left} respuesta.` : `Quedan ${left} respuestas.`}${day ? ` A este ritmo se acaban el ${day}.` : ""}`,
  whichPlan: "¿Qué plan me conviene?",
  whichPlanMessage: "¿Qué plan de Elephant me conviene?",

  holdWord: "En pausa",
  monthTitle: "Las respuestas de este mes se acabaron",
  monthText: (allowed) =>
    `Se usaron las ${allowed}. Tus fuentes están a salvo y puedes seguir buscando en ellas desde Elephant.`,
  dayTitle: "Las respuestas de hoy se acabaron",
  dayText: (allowed) =>
    `${allowed ? `Se usaron las ${allowed} de hoy.` : "Se usaron todas las de hoy."} Vuelven mañana, a las 00:00 UTC.`,
  storageTitle: "Tu almacenamiento está lleno",
  storageText: (allowed) =>
    `${allowed ? `Se usaron los ${allowed}` : "No queda espacio"}, así que no se puede añadir nada más. Las respuestas siguen funcionando.`,
  questionLabel: "Tu pregunta",
  kept: "guardada",
  resumesLabel: "Las respuestas vuelven",
  keepAsking: "Sigue preguntando ahora",
  addMore: "Añade más ahora",
  continueInElephant: "Continuar en Elephant",
  compare: "Comparar todos los planes",
  back: "Volver",
  noGuessing: "Mientras tanto, no responderé con conocimiento general.",
  answers: (count, said) =>
    `${said} ${count === 1 ? "respuesta" : "respuestas"}`,
  packLine: "Se añaden una vez, solo este mes",
  planLine: (answers, storage) => `${answers} respuestas · ${storage}`,
  priceAMonth: (price) => `${price}/mes`,
  priceOnce: (price) => `${price}, una vez`,
  fitsYou: "Te conviene",
  yourPlan: "Tu plan",
  tooSmall: "muy pequeño",

  planChip: (plan) => `Plan ${plan}`,
  fitTitle: (perMonth) => `Unas ${perMonth} respuestas al mes`,
  fitText: (days, perDay, storage) =>
    `Según ${days === 1 ? "tu último día" : `tus últimos ${days} días`}: ${perDay} al día. Tus fuentes ocupan ${storage}.`,
  noPaceTitle: "Tus respuestas este mes",
  noPaceText: (storage) =>
    `Aún no has preguntado nada este mes. Tus fuentes ocupan ${storage}.`,
  includesLabel: "Tu plan incluye",
  usedLabel: "Usadas este mes",
  choose: (plan) => `Elegir ${plan} en Elephant`,
  seePlans: "Ver los planes en Elephant",

  againWord: "Activas de nuevo",
  againTitle: "Las respuestas están activas de nuevo",
  roomTitle: "Vuelves a tener espacio",
  onPlanNow: (plan, allowed) =>
    `Ahora estás en ${plan}: ${allowed} respuestas al mes.`,
  onPlanNowRoom: (plan, storage) =>
    `Ahora estás en ${plan}: ${storage} de almacenamiento.`,
  answersLeftNow: (count, left) =>
    count === 1
      ? `Te queda ${left} respuesta este mes.`
      : `Te quedan ${left} respuestas este mes.`,
  roomNow: (storage) => `Tus fuentes ocupan ${storage}.`,
  quoted,
  askItNow: "Preguntar ahora",
};

const pt: PlanCopy = {
  product: "Elephant",
  usedOf: (used, allowed) => `${used} de ${allowed}`,
  answersLabel: "Respostas neste mês",
  storageLabel: "Armazenamento",
  saysWeekdays: false,

  goodWord: "Tudo certo",
  knowledgeTitle: "Seu conhecimento",
  knowledge: (buckets, sources, saidBuckets, saidSources) =>
    `${saidBuckets} ${buckets === 1 ? "bucket" : "buckets"}, ${saidSources} ${sources === 1 ? "fonte" : "fontes"}.`,
  nothingSaved: "Você ainda não salvou nada.",
  sources: (count, said) => `${said} ${count === 1 ? "fonte" : "fontes"}`,
  moreBuckets: (said) => `e mais ${said}`,
  openKnowledge: "Abrir seu conhecimento no Elephant",

  lowWord: "Acabando",
  lowNote: (count, left, day) =>
    `${count === 1 ? `Resta ${left} resposta.` : `Restam ${left} respostas.`}${day ? ` Neste ritmo, acabam em ${day.replace(/\.$/, "")}.` : ""}`,
  whichPlan: "Qual plano serve para mim?",
  whichPlanMessage: "Qual plano do Elephant serve para mim?",

  holdWord: "Em pausa",
  monthTitle: "As respostas deste mês acabaram",
  monthText: (allowed) =>
    `As ${allowed} foram usadas. Suas fontes estão seguras e você ainda pode pesquisar nelas pelo Elephant.`,
  dayTitle: "As respostas de hoje acabaram",
  dayText: (allowed) =>
    `${allowed ? `As ${allowed} de hoje foram usadas.` : "Todas as de hoje foram usadas."} Elas voltam amanhã, às 00:00 UTC.`,
  storageTitle: "Seu armazenamento está cheio",
  storageText: (allowed) =>
    `${allowed ? `Os ${allowed} foram usados` : "Não há mais espaço"}, então não dá para adicionar mais nada. As respostas continuam funcionando.`,
  questionLabel: "Sua pergunta",
  kept: "guardada",
  resumesLabel: "As respostas voltam",
  keepAsking: "Continue perguntando agora",
  addMore: "Adicione mais agora",
  continueInElephant: "Continuar no Elephant",
  compare: "Comparar todos os planos",
  back: "Voltar",
  noGuessing: "Enquanto isso, não vou responder com conhecimento geral.",
  answers: (count, said) => `${said} ${count === 1 ? "resposta" : "respostas"}`,
  packLine: "Adicionadas uma vez, só neste mês",
  planLine: (answers, storage) => `${answers} respostas · ${storage}`,
  priceAMonth: (price) => `${price}/mês`,
  priceOnce: (price) => `${price}, uma vez`,
  fitsYou: "Serve para você",
  yourPlan: "Seu plano",
  tooSmall: "pequeno demais",

  planChip: (plan) => `Plano ${plan}`,
  fitTitle: (perMonth) => `Cerca de ${perMonth} respostas por mês`,
  fitText: (days, perDay, storage) =>
    `${days === 1 ? "Pelo seu último dia" : `Pelos seus últimos ${days} dias`}: ${perDay} por dia. Suas fontes ocupam ${storage}.`,
  noPaceTitle: "Suas respostas neste mês",
  noPaceText: (storage) =>
    `Você ainda não perguntou nada neste mês. Suas fontes ocupam ${storage}.`,
  includesLabel: "Seu plano inclui",
  usedLabel: "Usadas neste mês",
  choose: (plan) => `Escolher ${plan} no Elephant`,
  seePlans: "Ver os planos no Elephant",

  againWord: "Ativas de novo",
  againTitle: "As respostas estão ativas de novo",
  roomTitle: "Você tem espaço de novo",
  onPlanNow: (plan, allowed) =>
    `Agora você está no ${plan}: ${allowed} respostas por mês.`,
  onPlanNowRoom: (plan, storage) =>
    `Agora você está no ${plan}: ${storage} de armazenamento.`,
  answersLeftNow: (count, left) =>
    count === 1
      ? `Resta ${left} resposta neste mês.`
      : `Restam ${left} respostas neste mês.`,
  roomNow: (storage) => `Suas fontes ocupam ${storage}.`,
  quoted,
  askItNow: "Perguntar agora",
};

const COPY: Readonly<Record<string, PlanCopy>> = { en, es, pt };

/** The copy for a host's locale (`pt-BR`, `es_MX`); English for any other. */
export function planCopy(locale: string | undefined): PlanCopy {
  const language = (locale ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return COPY[language] ?? en;
}
