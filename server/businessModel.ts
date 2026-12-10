export interface CompetitorTierBenchmark {
  competitor: 'WriterDuet' | 'Celtx' | 'Final Draft 13';
  planName: string;
  segment: 'entry' | 'pro' | 'studio' | 'education';
  monthlyUsd: number;
  highlights: string;
}

export interface ViaTextoTierPlan {
  id: 'free' | 'writer' | 'pro' | 'studio';
  name: string;
  audience: string;
  billingModel: 'free' | 'subscription';
  marketBaseMonthlyUsd: number;
  lowestCompetitorMonthlyUsd: number;
  discountPct: number;
  viaTextoMonthlyBrl: number;
  viaTextoMonthlyUsd: number;
  estimatedCogsMonthlyUsd: number;
  aiQuotaSummary: string;
  limits: string[];
  strategicRole: string;
}

export interface BusinessModelPayload {
  generatedAt: string;
  referenceFxBrlPerUsd: number;
  targetDiscountPct: number;
  competitors: CompetitorTierBenchmark[];
  viaTextoPlans: ViaTextoTierPlan[];
  unitEconomicsAssumptions: {
    paymentGatewayPct: number;
    paymentFixedFeeUsd: number;
    infraBaseFixedMonthlyUsd: number;
    defaultMonthlyChurnPct: number;
    educationDiscountPct: number;
  };
  scalabilityPillars: Array<{
    index: string;
    title: string;
    mechanism: string;
    financialImpact: string;
  }>;
  livePlatformBaseline: {
    registeredUsers: number;
    totalScripts: number;
    totalMentorQueries: number;
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function calcDiscountPct(marketUsd: number, viaTextoUsd: number): number {
  if (marketUsd <= 0 || viaTextoUsd <= 0) return 0;
  return Math.max(0, Math.round(((marketUsd - viaTextoUsd) / marketUsd) * 100));
}

export function buildBusinessModelData(liveBaseline: {
  registeredUsers: number;
  totalScripts: number;
  totalMentorQueries: number;
}): BusinessModelPayload {
  const fx = 5.8;

  // Verified market benchmark monthly prices in USD (WriterDuet, Celtx, Final Draft 13 equiv.)
  const competitors: CompetitorTierBenchmark[] = [
    {
      competitor: 'WriterDuet',
      planName: 'Plus',
      segment: 'entry',
      monthlyUsd: 9.99,
      highlights: 'Projetos ilimitados, colaboração em tempo real e modo offline',
    },
    {
      competitor: 'Celtx',
      planName: 'Writer',
      segment: 'entry',
      monthlyUsd: 14.99,
      highlights: 'Até 3 projetos, editor de roteiro e nuvem',
    },
    {
      competitor: 'WriterDuet',
      planName: 'Pro',
      segment: 'pro',
      monthlyUsd: 11.99,
      highlights: 'Relatórios, revisões avançadas, bloqueio de páginas e estatísticas',
    },
    {
      competitor: 'WriterDuet',
      planName: 'Premium',
      segment: 'pro',
      monthlyUsd: 13.99,
      highlights: 'Histórico completo linha a linha, tradução e leitura por voz',
    },
    {
      competitor: 'Celtx',
      planName: 'Writer Pro',
      segment: 'pro',
      monthlyUsd: 24.99,
      highlights: 'Projetos ilimitados, desenvolvimento narrativo e pré-produção',
    },
    {
      competitor: 'Celtx',
      planName: 'Team (Sala / Produção)',
      segment: 'studio',
      monthlyUsd: 59.95,
      highlights: 'Equipe colaborativa, decupagem, cronograma e orçamento',
    },
    {
      competitor: 'Final Draft 13',
      planName: 'Referência Desktop (equiv. 24m)',
      segment: 'pro',
      monthlyUsd: 10.42,
      highlights: 'Editor desktop (.fdx padrão da indústria), sem IA nativa incluída',
    },
    {
      competitor: 'Final Draft 13',
      planName: 'Educacional (equiv. 24m)',
      segment: 'education',
      monthlyUsd: 5.42,
      highlights: 'Referência estudantil com comprovação acadêmica',
    },
  ];

  // Segment market base monthly averages
  const entryAvgMonthly = round2((9.99 + 14.99) / 2); // 12.49
  const proAvgMonthly = round2((11.99 + 13.99 + 24.99) / 3); // 16.99
  const studioAvgMonthly = 59.95;

  // Fixed Brazilian Real (BRL) monthly prices defined for Via_texto
  const writerBrl = 25.0;
  const proBrl = 45.0;
  const studioBrl = 85.0;

  const writerUsd = round2(writerBrl / fx);
  const proUsd = round2(proBrl / fx);
  const studioUsd = round2(studioBrl / fx);

  const avgDiscountPct = Math.round(
    (calcDiscountPct(entryAvgMonthly, writerUsd) +
      calcDiscountPct(proAvgMonthly, proUsd) +
      calcDiscountPct(studioAvgMonthly, studioUsd)) /
      3
  );

  const viaTextoPlans: ViaTextoTierPlan[] = [
    {
      id: 'free',
      name: 'Via_texto Livre',
      audience: 'Teste gratuito por 30 dias para novos roteiristas (sem cartão de crédito)',
      billingModel: 'free',
      marketBaseMonthlyUsd: 0,
      lowestCompetitorMonthlyUsd: 0,
      discountPct: 0,
      viaTextoMonthlyBrl: 0,
      viaTextoMonthlyUsd: 0,
      estimatedCogsMonthlyUsd: 0.04,
      aiQuotaSummary: '15 consultas no Mentor IA durante os 30 dias gratuitos',
      limits: [
        'Acesso gratuito limitado a 30 dias corridos a partir do cadastro',
        'Até 3 roteiros sincronizados na nuvem durante o período gratuito',
        'Edição padrão cinema + exportação PDF e Fountain (leitura e exportação garantidas após 30 dias)',
        'Após os 30 dias, assine um plano mensal (a partir de R$ 25,00/mês) para continuar editando',
      ],
      strategicRole:
        'Teste completo de 30 dias com conversão natural para assinaturas mensais em reais.',
    },
    {
      id: 'writer',
      name: 'Via_texto Roteirista',
      audience: 'Para roteiristas independentes e freelancers',
      billingModel: 'subscription',
      marketBaseMonthlyUsd: entryAvgMonthly,
      lowestCompetitorMonthlyUsd: 9.99,
      discountPct: calcDiscountPct(entryAvgMonthly, writerUsd),
      viaTextoMonthlyBrl: writerBrl,
      viaTextoMonthlyUsd: writerUsd,
      estimatedCogsMonthlyUsd: 0.45,
      aiQuotaSummary: '60 consultas/mês no Mentor IA (Flash Lite) · 10 análises de cena/mês',
      limits: [
        'Roteiros ilimitados na nuvem + edição contínua offline (IndexedDB)',
        'Colaboração em tempo real (Yjs) com até 2 coautores por projeto',
        'Exportação completa .FDX (padrão cinema), PDF profissional e Fountain',
        'Backup direto no Google Drive com 1 clique',
      ],
      strategicRole: 'Entrada super acessível em reais (R$ 25/mês) para alta conversão no Brasil.',
    },
    {
      id: 'pro',
      name: 'Via_texto Pro',
      audience: 'Para roteiristas profissionais e showrunners (Mais Popular)',
      billingModel: 'subscription',
      marketBaseMonthlyUsd: proAvgMonthly,
      lowestCompetitorMonthlyUsd: 11.99,
      discountPct: calcDiscountPct(proAvgMonthly, proUsd),
      viaTextoMonthlyBrl: proBrl,
      viaTextoMonthlyUsd: proUsd,
      estimatedCogsMonthlyUsd: 1.35,
      aiQuotaSummary: '300 consultas Mentor IA (Flash Lite) · 50 análises (Flash LOW) · 45 min Voz Live',
      limits: [
        'Tudo do plano Roteirista + Base de Conhecimento (PDF/DOCX + Google Drive)',
        'Análise Profunda de Cena e Inteligência de História (cenas, ritmo, personagens)',
        'Mentor por Voz em tempo real (Gemini 4 Live) com controle de cota mensal',
        'Histórico ilimitado de versões (snapshots) e restauração instantânea',
      ],
      strategicRole: 'Motor principal de MRR (R$ 45/mês) com IA híbrida e margem saudável.',
    },
    {
      id: 'studio',
      name: 'Via_texto Estúdio',
      audience: 'Para salas de roteiro, produtoras e equipes (5 assentos)',
      billingModel: 'subscription',
      marketBaseMonthlyUsd: studioAvgMonthly,
      lowestCompetitorMonthlyUsd: 59.95,
      discountPct: calcDiscountPct(studioAvgMonthly, studioUsd),
      viaTextoMonthlyBrl: studioBrl,
      viaTextoMonthlyUsd: studioUsd,
      estimatedCogsMonthlyUsd: 4.2,
      aiQuotaSummary: '1.500 consultas Mentor IA + 250 análises + 200 min Voz compartilhados (5 assentos)',
      limits: [
        '5 assentos inclusos (apenas R$ 17,00/mês por roteirista da equipe)',
        'Salas simultâneas ilimitadas com comentários por cena e controle de permissões',
        'Base de Conhecimento colaborativa da produtora (Drive compartilhado)',
        'Relatórios de auditoria, exportação em lote e prioridade de suporte',
      ],
      strategicRole: 'Contrato mensal B2B altamente competitivo (R$ 85/mês) para produtoras brasileiras.',
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    referenceFxBrlPerUsd: fx,
    targetDiscountPct: avgDiscountPct,
    competitors,
    viaTextoPlans,
    unitEconomicsAssumptions: {
      paymentGatewayPct: 3.9,
      paymentFixedFeeUsd: 0.15,
      infraBaseFixedMonthlyUsd: 65,
      defaultMonthlyChurnPct: 4.5,
      educationDiscountPct: 50,
    },
    scalabilityPillars: [
      {
        index: '01',
        title: 'Aquisição Orgânica por Produto (PLG)',
        mechanism:
          'Links de colaboração/leitura compartilhada e a versão Livre com 3 roteiros expõem diretores, produtores e coautores ao editor sem custo de anúncio pago.',
        financialImpact: 'Reduz CAC médio e acelera conversão orgânica para os planos mensais em reais.',
      },
      {
        index: '02',
        title: 'Travas de Margem em IA (Roteamento Híbrido + Cotas)',
        mechanism:
          'Chat em gemini-3.1-flash-lite, análise de cena em gemini-4-hydrogen (LOW), voz em gemini-4-live com timeout de 3 min e cache LRU de embeddings mantêm o COGS sob controle rígido.',
        financialImpact: 'Sustenta preços acessíveis em reais (R$ 25 / R$ 45 / R$ 85) preservando margem bruta positiva.',
      },
      {
        index: '03',
        title: 'Precificação Localizada em Reais & Recorrência Mensal',
        mechanism:
          'Valores fixos em reais (R$ 25, R$ 45 e R$ 85/mês) eliminam o impacto do dólar e a barreira de entrada de concorrentes internacionais, gerando adoção em escala no Brasil.',
        financialImpact: 'Aumenta a taxa de conversão inicial e constrói MRR previsível mês a mês.',
      },
      {
        index: '04',
        title: 'Expansão B2B & Educacional (Produtoras e Faculdades de Cinema)',
        mechanism:
          'Desconto educacional mensal de 50% forma roteiristas dentro do Via_texto durante a graduação; ao entrarem em produtoras, migram naturalmente para o plano Estúdio.',
        financialImpact: 'Aumenta LTV e cria padrão de mercado acessível para o audiovisual brasileiro.',
      },
    ],
    livePlatformBaseline: liveBaseline,
  };
}

export interface PublicPlanTier {
  id: 'free' | 'writer' | 'pro' | 'studio';
  name: string;
  tagline: string;
  billingModel: 'free' | 'subscription';
  recommended: boolean;
  monthlyBrl: number;
  monthlyUsd: number;
  marketReferenceMonthlyUsd: number;
  aiQuotaSummary: string;
  features: string[];
  ctaLabel: string;
}

export interface PublicPlansCatalog {
  referenceFxBrlPerUsd: number;
  discountPct: number;
  educationDiscountPct: number;
  contactEmail: string;
  plans: PublicPlanTier[];
  featureMatrix: Array<{
    feature: string;
    free: string;
    writer: string;
    pro: string;
    studio: string;
  }>;
  faq: Array<{
    question: string;
    answer: string;
  }>;
}

/**
 * Customer-facing sanitized monthly plans & pricing payload.
 * Intentionally excludes all internal COGS, margin, churn, and business-model telemetry.
 */
export function buildPublicPlansData(): PublicPlansCatalog {
  const internal = buildBusinessModelData({
    registeredUsers: 0,
    totalScripts: 0,
    totalMentorQueries: 0,
  });

  const ctaById: Record<PublicPlanTier['id'], string> = {
    free: 'Testar 30 Dias Grátis',
    writer: 'Escolher Roteirista',
    pro: 'Escolher Pro',
    studio: 'Contratar Estúdio',
  };

  const taglineById: Record<PublicPlanTier['id'], string> = {
    free: 'Experimente o estúdio no padrão cinema por 30 dias grátis, sem cartão.',
    writer: 'Para roteiristas independentes, séries autorais e freelancers.',
    pro: 'Para profissionais que querem Mentor IA, voz e Base de Conhecimento.',
    studio: 'Para salas de roteiro, produtoras e equipes colaborativas (5 assentos).',
  };

  const plans: PublicPlanTier[] = internal.viaTextoPlans.map((p) => ({
    id: p.id,
    name: p.name,
    tagline: taglineById[p.id],
    billingModel: p.billingModel,
    recommended: p.id === 'pro',
    monthlyBrl: p.viaTextoMonthlyBrl,
    monthlyUsd: p.viaTextoMonthlyUsd,
    marketReferenceMonthlyUsd: p.marketBaseMonthlyUsd,
    aiQuotaSummary: p.aiQuotaSummary,
    features: p.limits,
    ctaLabel: ctaById[p.id],
  }));

  return {
    referenceFxBrlPerUsd: internal.referenceFxBrlPerUsd,
    discountPct: internal.targetDiscountPct,
    educationDiscountPct: internal.unitEconomicsAssumptions.educationDiscountPct,
    contactEmail: 'contato@viatexto.app.br',
    plans,
    featureMatrix: [
      {
        feature: 'Período de uso',
        free: '30 dias corridos',
        writer: 'Assinatura mensal contínua',
        pro: 'Assinatura mensal contínua',
        studio: 'Assinatura mensal contínua',
      },
      {
        feature: 'Roteiros sincronizados na nuvem',
        free: 'Até 3 projetos (por 30 dias)',
        writer: 'Ilimitados',
        pro: 'Ilimitados',
        studio: 'Ilimitados',
      },
      {
        feature: 'Modo offline contínuo no navegador (IndexedDB)',
        free: 'Incluso (30 dias)',
        writer: 'Incluso',
        pro: 'Incluso',
        studio: 'Incluso',
      },
      {
        feature: 'Exportação PDF cinematográfico e Fountain',
        free: 'Incluso',
        writer: 'Incluso',
        pro: 'Incluso',
        studio: 'Incluso',
      },
      {
        feature: 'Exportação / Importação .FDX (compatível com Final Draft)',
        free: '—',
        writer: 'Incluso',
        pro: 'Incluso',
        studio: 'Incluso',
      },
      {
        feature: 'Colaboração simultânea em tempo real',
        free: 'Link de leitura',
        writer: 'Até 2 coautores',
        pro: 'Coautores ilimitados',
        studio: 'Salas ilimitadas',
      },
      {
        feature: 'Mentor IA (Chat + Análise de Cena)',
        free: '5 testes iniciais',
        writer: '60 chats · 10 análises/mês',
        pro: '300 chats · 50 análises/mês',
        studio: '1.500 chats · 250 análises/mês',
      },
      {
        feature: 'Mentor por Voz em tempo real',
        free: '—',
        writer: '—',
        pro: '45 min/mês',
        studio: '200 min/mês',
      },
      {
        feature: 'Base de Conhecimento (PDF/DOCX + Google Drive)',
        free: '—',
        writer: 'Backup Drive 1-clique',
        pro: 'Drive pessoal + RAG',
        studio: 'Drive compartilhado da equipe',
      },
      {
        feature: 'Assentos incluídos',
        free: '1 autor',
        writer: '1 autor',
        pro: '1 autor',
        studio: '5 assentos inclusos',
      },
    ],
    faq: [
      {
        question: 'Os planos têm fidelidade ou multa de cancelamento?',
        answer:
          'Não. Todas as assinaturas do Via_texto são estritamente mensais em reais (R$ 25, R$ 45 ou R$ 85/mês) e sem contrato de fidelidade. Você pode alterar de plano ou cancelar quando quiser.',
      },
      {
        question: 'Posso escrever sem internet nos planos mensais?',
        answer:
          'Sim. Todos os planos mensais suportam edição contínua offline no navegador (IndexedDB) com sincronização automática assim que você voltar a se conectar.',
      },
      {
        question: 'Como funciona o limite de 30 dias da versão gratuita?',
        answer:
          'Ao criar sua conta no plano Livre, você tem 30 dias corridos de uso gratuito para escrever, testar o Mentor IA e experimentar o estúdio sem cadastrar cartão. Após os 30 dias, basta escolher um plano mensal (Roteirista R$ 25, Pro R$ 45 ou Estúdio R$ 85/mês) para continuar criando e editando. Seus roteiros já escritos continuam sempre acessíveis para leitura e exportação em Fountain/PDF.',
      },
      {
        question: 'Existe desconto para estudantes e professores de cinema ou audiovisual?',
        answer:
          'Sim. Estudantes e docentes com comprovação acadêmica têm 50% de desconto na assinatura mensal dos planos Roteirista e Pro.',
      },
      {
        question: 'Como funciona para salas de roteiro com mais de 5 pessoas?',
        answer:
          'O plano Estúdio (R$ 85,00/mês) já inclui 5 assentos com cotas compartilhadas de Mentor IA e Base de Conhecimento da produtora. Assentos extras podem ser adicionados mensalmente sob demanda.',
      },
    ],
  };
}

