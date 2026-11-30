// Arquivo gerado a partir de docs/enem-intelligence/04-redacao-cartilha-2026.md
// Contém os 50 temas oficiais de redação do ENEM (1998–2026), os 8 eixos estratégicos 2027+,
// as 10 situações oficiais de nota zero, critérios da Cartilha INEP 2026 e as 5 causas raiz de erro.

export const ENEM_ESSAY_CARTILHA_SOURCE = "Fonte: Cartilha do Participante INEP 2026 / Microdados INEP (1998–2026)";

export interface EnemOfficialEssayTheme {
  id: string;
  year: number;
  applicationType: "REGULAR" | "PPL_REAPLICACAO" | "DIGITAL" | "ESPECIAL";
  applicationLabel: string;
  title: string;
  macroAxis: string;
  socialGroup: string;
  socialProblem: string;
  sourceReference: string;
}

export interface EnemStrategicEssayAxis2027 {
  id: string;
  axisNumber: number;
  title: string;
  historicalGapRationale: string;
  coreSocialProblems: string;
  keyArguments: string;
  productiveRepertoires: string[];
  interventionProposal5Elements: {
    agent: string;
    action: string;
    means: string;
    detail: string;
    effect: string;
  };
  sourceReference: string;
}

export interface EnemZeroScoreSituation {
  code: string;
  label: string;
  description: string;
}

export const ENEM_ZERO_SCORE_SITUATIONS_2026: EnemZeroScoreSituation[] = [
  {
    code: "FUGA_AO_TEMA",
    label: "1. Fuga total ao tema",
    description: "O texto não aborda nem o núcleo temático nem o recorte proposto na frase temática oficial.",
  },
  {
    code: "TIPO_TEXTUAL_INVALIDO",
    label: "2. Não atendimento ao tipo dissertativo-argumentativo",
    description: "Texto predominantemente narrativo, poético, epistolar ou meramente injuntivo.",
  },
  {
    code: "FOLHA_EM_BRANCO",
    label: "3. Folha de redação em branco",
    description: "Ausência total de texto na folha oficial mesmo que haja rascunho no caderno.",
  },
  {
    code: "TEXTO_INSUFICIENTE",
    label: "4. Texto insuficiente (até 7 linhas manuscritas / 10 Braille)",
    description: "Linhas com cópia dos textos motivadores são desconsideradas na contagem do mínimo de 8 linhas.",
  },
  {
    code: "IMPROPERIOS_DESENHOS",
    label: "5. Impropérios, desenhos e outras formas propositais de anulação",
    description: "Ofensas deliberadas, xingamentos, símbolos ou desenhos em qualquer parte da folha.",
  },
  {
    code: "PARTE_DESCONECTADA",
    label: "6. Parte deliberadamente desconectada do tema",
    description: "Inserção de receitas, hinos, recados aos corretores ou trechos alheios ao projeto de texto.",
  },
  {
    code: "IDENTIFICACAO_INDEVIDA",
    label: "7. Assinatura, nome, apelido, iniciais ou rubrica fora do local",
    description: "Quebra de sigilo do participante no corpo ou nas margens da folha de redação.",
  },
  {
    code: "LINGUA_ESTRANGEIRA",
    label: "8. Texto integral ou predominantemente em língua estrangeira",
    description: "Redação escrita fora da língua portuguesa.",
  },
  {
    code: "ILEGIBILIDADE",
    label: "9. Texto ilegível (atestado por dois avaliadores independentes)",
    description: "Caligrafia ou espaçamento que impossibilita a leitura integral pelos avaliadores.",
  },
  {
    code: "TITULO_ANULADOR",
    label: "10. Título passível de anulação",
    description: "Título contendo impropérios, identificação pessoal ou mensagem desconectada.",
  },
];

export const ENEM_CARTILHA_2026_ALERTS = {
  pocketRepertoireWarning:
    "[C2 — Alerta Cartilha INEP 2026: Repertório de Bolso / Não Produtivo] A Cartilha do Participante 2026 adverte expressamente contra citações genéricas decoradas ('repertórios de bolso') enxertadas sem articulação direta com a discussão temática. Quando o repertório pode ser removido sem alterar o argumento, ele é classificado como não produtivo, travando a Competência 2 em até 120 pontos.",
  observeVsProposeWarning:
    "[C5 — Alerta Cartilha INEP 2026: Constatar vs. Propor] A Cartilha 2026 explicita que 'constatar' uma carência (ex.: 'é preciso mais investimento') não equivale a 'propor' uma intervenção concreta. Certifique-se de articular os 5 elementos obrigatórios: Agente competente, Ação transformadora, Meio/Modo de execução, Efeito esperado e Detalhamento.",
  tangenciamentoWarning:
    "[Alerta de Tangenciamento — Trava C2/C3/C5] Abordar apenas o assunto amplo sem enfrentar o recorte específico da frase temática configura tangenciamento, limitando simultaneamente as Competências 2, 3 e 5 ao nível 1 (40 pontos cada).",
};

export const ENEM_OFFICIAL_ESSAY_THEMES_1998_2026: EnemOfficialEssayTheme[] = [
  {
    "id": "enem-essay-1998-1",
    "year": 1998,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Viver e aprender",
    "macroAxis": "Educação e Inclusão",
    "socialGroup": "Sociedade geral / juventude",
    "socialProblem": "Sentido da vida e aprendizagem contínua (estreia do ENEM)",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-1999-2",
    "year": 1999,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Cidadania e participação social",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Jovens e cidadãos",
    "socialProblem": "Protagonismo juvenil e engajamento cívico pós-redemocratização",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2000-3",
    "year": 2000,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Direitos da criança e do adolescente: como enfrentar esse desafio nacional?",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Crianças e adolescentes",
    "socialProblem": "Efetivação do ECA (10 anos da Lei nº 8.069/1990)",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2001-4",
    "year": 2001,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Desenvolvimento e preservação ambiental: como conciliar interesses em conflito?",
    "macroAxis": "Meio Ambiente",
    "socialGroup": "Sociedade e setor produtivo",
    "socialProblem": "Conflito entre crescimento econômico e sustentabilidade",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2002-5",
    "year": 2002,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "O direito de votar: como fazer dessa conquista um meio para promover as transformações sociais de que o Brasil necessita?",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Eleitores brasileiros",
    "socialProblem": "Ano eleitoral; legado das Diretas Já e democracia representativa",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2003-6",
    "year": 2003,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "A violência na sociedade brasileira: como mudar as regras desse jogo?",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "População urbana vulnerável",
    "socialProblem": "Ciclo de violência urbana, desigualdade e gastos públicos",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2004-7",
    "year": 2004,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Como garantir a liberdade de informação e evitar abusos nos meios de comunicação?",
    "macroAxis": "Tecnologia e Mídia",
    "socialGroup": "Imprensa e cidadãos",
    "socialProblem": "Limites entre liberdade de expressão e abusos midiáticos",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2005-8",
    "year": 2005,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "O trabalho infantil na realidade brasileira",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Crianças trabalhadoras",
    "socialProblem": "Exploração laboral precoce vs. vulnerabilidade e proteção legal",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2006-9",
    "year": 2006,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "O poder de transformação da leitura",
    "macroAxis": "Cultura e Identidade",
    "socialGroup": "Leitores e estudantes",
    "socialProblem": "Acesso à leitura como instrumento de emancipação social",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2007-10",
    "year": 2007,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "O desafio de se conviver com a diferença",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "Minorias e grupos diversos",
    "socialProblem": "Preconceito, intolerância e diversidade cultural (ONU)",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2008-11",
    "year": 2008,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Como preservar a floresta Amazônica: mudanças necessárias para garantir o desenvolvimento do país",
    "macroAxis": "Meio Ambiente",
    "socialGroup": "Região Amazônica / Brasil",
    "socialProblem": "Desmatamento amazônico, fiscalização e incentivos econômicos",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2009-12",
    "year": 2009,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "O indivíduo frente à ética nacional (prova vazada/cancelada: \"Valorização do idoso\")",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Cidadãos e esfera pública",
    "socialProblem": "Relativização da corrupção e responsabilidade ética individual",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2009-13",
    "year": 2009,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL",
    "title": "A família contemporânea e o que ela representa para a sociedade",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Famílias brasileiras",
    "socialProblem": "Novos arranjos familiares e transformação das relações sociais",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2010-14",
    "year": 2010,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "O trabalho na construção da dignidade humana",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Trabalhadores",
    "socialProblem": "Valorização laboral, precarização e futuro do trabalho",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2010-15",
    "year": 2010,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL",
    "title": "Ajuda humanitária",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "Vítimas de desastres/crises",
    "socialProblem": "Solidariedade e proteção de direitos humanos (Haiti/enchentes)",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2011-16",
    "year": 2011,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Viver em rede no século XXI: os limites entre o público e o privado",
    "macroAxis": "Tecnologia e Mídia",
    "socialGroup": "Usuários de redes digitais",
    "socialProblem": "Expansão da internet, exposição e privacidade pessoal",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2011-17",
    "year": 2011,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL",
    "title": "Cultura e mudança social",
    "macroAxis": "Cultura e Identidade",
    "socialGroup": "Comunidades periféricas",
    "socialProblem": "Cultura como vetor de superação de discriminações",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2012-18",
    "year": 2012,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Movimento imigratório para o Brasil no século XXI",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "Imigrantes contemporâneos",
    "socialProblem": "Fluxos migratórios recentes, acolhimento e xenofobia",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2012-19",
    "year": 2012,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "O grupo fortalece o indivíduo?",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Movimentos coletivos",
    "socialProblem": "Ação coletiva, sindicalismo, esportes e participação social",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2013-20",
    "year": 2013,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Efeitos da implantação da Lei Seca no Brasil",
    "macroAxis": "Saúde e Demografia",
    "socialGroup": "Motoristas e sociedade",
    "socialProblem": "Álcool no trânsito, mortalidade e fiscalização de política pública",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2013-21",
    "year": 2013,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Cooperativismo como alternativa social",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Trabalhadores associados",
    "socialProblem": "Economia solidária e geração coletiva de renda",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2014-22",
    "year": 2014,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Publicidade infantil em questão no Brasil",
    "macroAxis": "Tecnologia e Mídia",
    "socialGroup": "Crianças consumidoras",
    "socialProblem": "Consumo precoce, vulnerabilidade infantil e regulação publicitária",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2014-23",
    "year": 2014,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "O que o fenômeno social dos \"rolezinhos\" representa?",
    "macroAxis": "Cultura e Identidade",
    "socialGroup": "Jovens de periferia",
    "socialProblem": "Segregação espacial, lazer e estigmatização juvenil em shoppings",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2014-24",
    "year": 2014,
    "applicationType": "ESPECIAL",
    "applicationLabel": "3ª Aplic. (PE)",
    "title": "Alternativas para a escassez de água no Brasil",
    "macroAxis": "Meio Ambiente",
    "socialGroup": "População brasileira",
    "socialProblem": "Crise hídrica e gestão sustentável de recursos naturais",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2015-25",
    "year": 2015,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "A persistência da violência contra a mulher na sociedade brasileira",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "Mulheres",
    "socialProblem": "Violência doméstica, patriarcado e eficácia da Lei Maria da Penha",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2015-26",
    "year": 2015,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "O histórico desafio de se valorizar o professor",
    "macroAxis": "Educação e Inclusão",
    "socialGroup": "Docentes da educação básica",
    "socialProblem": "Desvalorização salarial, precarização e prestígio docente",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2016-27",
    "year": 2016,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular (1ª)",
    "title": "Caminhos para combater a intolerância religiosa no Brasil",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "Grupos religiosos / matriz afro",
    "socialProblem": "Liberdade de crença, Estado laico e ataques discriminatórios",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2016-28",
    "year": 2016,
    "applicationType": "ESPECIAL",
    "applicationLabel": "2ª Aplic.",
    "title": "Caminhos para combater o racismo no Brasil",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "População negra",
    "socialProblem": "Racismo estrutural e políticas de igualdade racial (ocupações 2016)",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2016-29",
    "year": 2016,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL",
    "title": "Alternativas para a diminuição do desperdício de alimentos no Brasil",
    "macroAxis": "Meio Ambiente",
    "socialGroup": "Cadeia alimentar / sociedade",
    "socialProblem": "Perdas na distribuição e consumo frente à desigualdade alimentar",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2017-30",
    "year": 2017,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Desafios para a formação educacional de surdos no Brasil",
    "macroAxis": "Educação e Inclusão",
    "socialGroup": "Pessoas surdas",
    "socialProblem": "Inclusão escolar, acesso à Libras e barreiras pedagógicas",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2017-31",
    "year": 2017,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Consequências da busca por padrões de beleza idealizados",
    "macroAxis": "Saúde e Demografia",
    "socialGroup": "Sociedade / jovens",
    "socialProblem": "Pressão estética digital, transtornos físicos e saúde emocional",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2018-32",
    "year": 2018,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Manipulação do comportamento do usuário pelo controle de dados na internet",
    "macroAxis": "Tecnologia e Mídia",
    "socialGroup": "Usuários da internet",
    "socialProblem": "Algoritmos, privacidade de dados e bolhas informacionais",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2018-33",
    "year": 2018,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Formas de organização da sociedade para o enfrentamento de problemas econômicos no Brasil",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Famílias e sociedade civil",
    "socialProblem": "Crises econômicas, resiliência social e organização comunitária",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2019-34",
    "year": 2019,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Democratização do acesso ao cinema no Brasil",
    "macroAxis": "Cultura e Identidade",
    "socialGroup": "População de baixa renda / interior",
    "socialProblem": "Concentração espacial das salas e direito social à cultura",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2019-35",
    "year": 2019,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Combate ao uso indiscriminado das tecnologias digitais de informação por crianças",
    "macroAxis": "Tecnologia e Mídia",
    "socialGroup": "Crianças e famílias",
    "socialProblem": "Exposição precoce a telas, riscos cognitivos e mediação parental",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2020-36",
    "year": 2020,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular Imp.",
    "title": "O estigma associado às doenças mentais na sociedade brasileira",
    "macroAxis": "Saúde e Demografia",
    "socialGroup": "Pessoas com transtornos mentais",
    "socialProblem": "Preconceito, invisibilidade da saúde mental e barreiras ao tratamento",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2020-37",
    "year": 2020,
    "applicationType": "DIGITAL",
    "applicationLabel": "Digital",
    "title": "O desafio de reduzir as desigualdades entre as regiões do Brasil",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Regiões menos desenvolvidas",
    "socialProblem": "Assimetrias históricas socioeconômicas e de infraestrutura",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2020-38",
    "year": 2020,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "A falta de empatia nas relações sociais no Brasil",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Sociedade brasileira",
    "socialProblem": "Individualismo, polarização e fragilização dos laços solidários",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2021-39",
    "year": 2021,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Invisibilidade e registro civil: garantia de acesso à cidadania no Brasil",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "Pessoas sem certidão de nascimento",
    "socialProblem": "Sub-registro civil bloqueando acesso a direitos básicos",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2021-40",
    "year": 2021,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Reconhecimento da contribuição das mulheres nas ciências da saúde no Brasil",
    "macroAxis": "Saúde e Demografia",
    "socialGroup": "Mulheres cientistas",
    "socialProblem": "Apagamento histórico de gênero na produção científica (pós-pandemia)",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2022-41",
    "year": 2022,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Desafios para a valorização de comunidades e povos tradicionais no Brasil",
    "macroAxis": "Diversidade e DH",
    "socialGroup": "Indígenas, quilombolas, ribeirinhos",
    "socialProblem": "Ameaças territoriais, apagamento cultural e sustentabilidade",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2022-42",
    "year": 2022,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Medidas para o enfrentamento da recorrência da insegurança alimentar no Brasil",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "População em vulnerabilidade",
    "socialProblem": "Retorno da fome, desigualdade de renda e políticas nutricionais",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2023-43",
    "year": 2023,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Desafios para o enfrentamento da invisibilidade do trabalho de cuidado realizado pela mulher no Brasil",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Mulheres cuidadoras",
    "socialProblem": "Trabalho doméstico/de cuidado não remunerado e desigualdade de gênero",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2023-44",
    "year": 2023,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Desafios para a (re)inserção socioeconômica da população em situação de rua no Brasil",
    "macroAxis": "Cidadania e Estado",
    "socialGroup": "População em situação de rua",
    "socialProblem": "Exclusão extrema, moradia, trabalho e estigma urbano",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2024-45",
    "year": 2024,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Desafios para a valorização da herança africana no Brasil",
    "macroAxis": "Cultura e Identidade",
    "socialGroup": "População afro-brasileira",
    "socialProblem": "Apagamento escolar e cultural da matriz africana na formação do país",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2024-46",
    "year": 2024,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "Desafios para a valorização da arte de periferia no cenário cultural brasileiro",
    "macroAxis": "Cultura e Identidade",
    "socialGroup": "Artistas e jovens periféricos",
    "socialProblem": "Preconceito estético e marginalização da produção cultural periférica",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2025-47",
    "year": 2025,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "Perspectivas acerca do envelhecimento na sociedade brasileira",
    "macroAxis": "Saúde e Demografia",
    "socialGroup": "Pessoas idosas",
    "socialProblem": "Transição demográfica (Censo 2022), etarismo, saúde e previdência",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2025-48",
    "year": 2025,
    "applicationType": "ESPECIAL",
    "applicationLabel": "Belém/COP30",
    "title": "A valorização dos trabalhadores rurais no Brasil",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Trabalhadores do campo",
    "socialProblem": "Invisibilidade rural, condições laborais e segurança alimentar",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2025-49",
    "year": 2025,
    "applicationType": "PPL_REAPLICACAO",
    "applicationLabel": "PPL/Reap.",
    "title": "A idade mínima para o trabalho como forma de proteção à infância",
    "macroAxis": "Trabalho e Desigualdade",
    "socialGroup": "Crianças e adolescentes",
    "socialProblem": "Trabalho infantil estrutural, evasão escolar e marco legal do ECA",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  },
  {
    "id": "enem-essay-2026-50",
    "year": 2026,
    "applicationType": "REGULAR",
    "applicationLabel": "Regular",
    "title": "A valorização do Sistema Único de Saúde (SUS) como direito universal (PPL 2026 em 15–16/12/2026)",
    "macroAxis": "Saúde e Demografia",
    "socialGroup": "Usuários do SUS (84% exclusivos)",
    "socialProblem": "Subfinanciamento, negacionismo e reconhecimento do direito universal",
    "sourceReference": "INEP Provas e Gabaritos (1998–2026) / Relatório 7"
  }
];

export const ENEM_STRATEGIC_ESSAY_AXES_2027_PLUS: EnemStrategicEssayAxis2027[] = [
  {
    "id": "eixo-2027-1",
    "axisNumber": 1,
    "title": "Adaptação Climática, Eventos Extremos e Justiça Ambiental",
    "historicalGapRationale": "Meio ambiente não figura na Regular desde 2008 (hiato de 18 anos), apesar do agravamento de eventos extremos e da realização da COP30 no Brasil34.",
    "coreSocialProblems": "Cidades vulneráveis, racismo ambiental, drenagem deficiente e deslocados climáticos.",
    "keyArguments": "Negligência no planejamento urbano preventivo e segregação socioespacial expõem periferias desproporcionalmente a desastres.",
    "productiveRepertoires": [
      "Relatório de Síntese do IPCC (2023)",
      "conceito de racismo ambiental (Robert Bullard)",
      "Ideias para adiar o fim do mundo (Ailton Krenak)129."
    ],
    "interventionProposal5Elements": {
      "agent": "Ministério das Cidades + Prefeituras \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-2",
    "axisNumber": 2,
    "title": "Inclusão de Pessoas com Deficiência e Neurodivergentes (TEA)",
    "historicalGapRationale": "Último tema correlato foi 2017 (surdos); o INEP criou banca TEA (2020) e cartilha TEA 2026, refletindo forte sensibilidade institucional34.",
    "coreSocialProblems": "Capacitismo estrutural, barreiras físicas e atitudinais, subdiagnóstico e exclusão escolar/laboral.",
    "keyArguments": "A exclusão decorre não da condição individual, mas de ambientes projetados sob padrão normativo excludente (modelo social).",
    "productiveRepertoires": [
      "Lei Brasileira de Inclusão (Lei nº 13.146/2015)",
      "modelo social da deficiência (Debora Diniz)",
      "dados do Censo Escolar INEP sobre atendimento especializado."
    ],
    "interventionProposal5Elements": {
      "agent": "MEC e Secretarias de Educação \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-3",
    "axisNumber": 3,
    "title": "Mobilidade Urbana, Transporte Público e Direito à Cidade",
    "historicalGapRationale": "Eixo urbano jamais cobrado diretamente na Regular (tema mais próximo foi Lei Seca em 2013)34.",
    "coreSocialProblems": "Tempo excessivo de deslocamento periferia-centro, tarifa excludente, poluição e priorização do automóvel.",
    "keyArguments": "O modelo rodoviarista urbano aprofunda a segregação socioespacial e restringe o acesso a emprego, saúde e cultura.",
    "productiveRepertoires": [
      "Conceito de direito à cidade (Henri Lefebvre)",
      "Política Nacional de Mobilidade Urbana (Lei nº 12.587/2012)",
      "estudos de Raquel Rolnik."
    ],
    "interventionProposal5Elements": {
      "agent": "Ministério das Cidades + Consórcios Metropolitanos \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-4",
    "axisNumber": 4,
    "title": "Inteligência Artificial, Exclusão Digital e Relações de Trabalho",
    "historicalGapRationale": "Tecnologia não aparece na Regular desde 2018 (dados); IA entrou com força nas provas objetivas de 202636.",
    "coreSocialProblems": "Automação sem requalificação, gestão algorítmica precarizada, desigualdade de banda larga e vieses digitais.",
    "keyArguments": "Sem regulação ética e inclusão digital crítica, a difusão da IA amplia abismos de produtividade, renda e cidadania.",
    "productiveRepertoires": [
      "Conceito de uberização (Ricardo Antunes)",
      "A Sociedade do Cansaço (Byung-Chul Han)",
      "Marco Civil da Internet e pesquisas TIC Domicílios."
    ],
    "interventionProposal5Elements": {
      "agent": "Ministério do Trabalho + Ministério da Ciência, Tecnologia e Inovação \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-5",
    "axisNumber": 5,
    "title": "Permanência Escolar, Evasão no Ensino Médio e Juventude \"Nem-Nem\"",
    "historicalGapRationale": "Educação não é tema central da Regular desde 2017; em 2026 o ENEM passou a avaliar o ensino médio via Saeb18.",
    "coreSocialProblems": "Abandono escolar por necessidade de renda, desconexão curricular e desemprego juvenil.",
    "keyArguments": "A evasão resulta da vulnerabilidade socioeconômica familiar somada à baixa atratividade da escola frente às demandas juvenis.",
    "productiveRepertoires": [
      "Programa Pé-de-Meia (Lei nº 14.818/2024)",
      "dados da PNAD Contínua/IBGE sobre ocupação e juventude",
      "pedagogia dialógica (Paulo Freire)129."
    ],
    "interventionProposal5Elements": {
      "agent": "MEC + Ministério do Desenvolvimento Social \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-6",
    "axisNumber": 6,
    "title": "Trabalho Análogo à Escravidão Contemporânea",
    "historicalGapRationale": "Baixíssimo risco de polarização contra os direitos humanos e alta compatibilidade com o eixo histórico de Trabalho (2005, 2010, 2023)34.",
    "coreSocialProblems": "Exploração em cadeias rurais e urbanas (têxtil, colheitas, trabalho doméstico), impunidade e reincidência.",
    "keyArguments": "A herança escravocrata e a fragilidade da fiscalização mantêm trabalhadores vulneráveis presos a aliciamento e servidão por dívida.",
    "productiveRepertoires": [
      "Art. 149 do Código Penal",
      "Torto Arado (Itamar Vieira Jr.)",
      "relatórios do Observatório da Erradicação do Trabalho Escravo (MPT/OIT)10."
    ],
    "interventionProposal5Elements": {
      "agent": "Ministério do Trabalho (Auditores-Fiscais) + Ministério Público do Trabalho \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-7",
    "axisNumber": 7,
    "title": "Gestão de Resíduos Sólidos, Reciclagem e Valorização dos Catadores",
    "historicalGapRationale": "Une sustentabilidade e invisibilidade laboral — dois vetores recorrentes no ENEM 2021–202634.",
    "coreSocialProblems": "Persistência de lixões, baixo índice de reciclagem efetiva e informalidade/insalubridade dos catadores.",
    "keyArguments": "O descarte linear e a invisibilidade dos trabalhadores da reciclagem desperdiçam recursos naturais e perpetuam exclusão social.",
    "productiveRepertoires": [
      "Política Nacional de Resíduos Sólidos (Lei nº 12.305/2010)",
      "documentário Lixo Extraordinário (Vik Muniz)",
      "Quarto de Despejo (Carolina Maria de Jesus)129."
    ],
    "interventionProposal5Elements": {
      "agent": "Prefeituras + Ministério do Meio Ambiente \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  },
  {
    "id": "eixo-2027-8",
    "axisNumber": 8,
    "title": "Segurança Alimentar, Soberania Nutricional e Agricultura Familiar",
    "historicalGapRationale": "Já abordado no PPL 2022 e na aplicação Belém/COP30 2025, mas ainda inédito na aplicação regular nacional34.",
    "coreSocialProblems": "Desigualdade de acesso a alimentos in natura, avanço de ultraprocessados (\"desertos alimentares\") e desvalorização do pequeno produtor.",
    "keyArguments": "A fome e a má nutrição em um grande exportador agrícola decorrem de desigualdade de renda e concentração fundiária, não de escassez física de produção.",
    "productiveRepertoires": [
      "Geografia da Fome (Josué de Castro)",
      "Programa Nacional de Alimentação Escolar (PNAE — cota mínima de 30% da agricultura familiar)",
      "dados do IBGE."
    ],
    "interventionProposal5Elements": {
      "agent": "Ministério do Desenvolvimento Agrário + Secretarias Estaduais \\",
      "action": "",
      "means": "",
      "detail": "",
      "effect": ""
    },
    "sourceReference": "Cartilha INEP 2026 / Projeções ENEM 2027+"
  }
];

export type ErrorRootCauseCode =
  | "THEORY_GAP"
  | "INTERPRETATION"
  | "DISTRACTOR"
  | "UNIT_CALC"
  | "TIME_FATIGUE";

export interface ErrorRootCauseDefinition {
  code: ErrorRootCauseCode;
  shortTag: string;
  label: string;
  color: string;
  bgColor: string;
  practicalTip: string;
}

export const ENEM_ERROR_ROOT_CAUSES: ErrorRootCauseDefinition[] = [
  {
    code: "THEORY_GAP",
    shortTag: "Lacuna Teórica",
    label: "Lacuna Teórica de Pré-Requisito",
    color: "#DC2626",
    bgColor: "#FEE2E2",
    practicalTip:
      "Não avance para listas difíceis ainda: revise o resumo de base do Ciclo 1 e resolva 5 questões da Zona Verde (< 600 pts) para blindar o pré-requisito.",
  },
  {
    code: "INTERPRETATION",
    shortTag: "Interpretação / Testlet",
    label: "Erro de Interpretação do Comando ou Testlet",
    color: "#7C3AED",
    bgColor: "#F3E8FF",
    practicalTip:
      "Aplique a leitura em 3 camadas: leia primeiro a fonte e o comando final da questão antes do texto-base e sublinhe o verbo diretivo.",
  },
  {
    code: "DISTRACTOR",
    shortTag: "Distrator ('Verdadeira-Mas')",
    label: "Queda em Distrator ('Verdadeira-Mas' ou Passo Intermediário)",
    color: "#D97706",
    bgColor: "#FEF3C7",
    practicalTip:
      "Em Humanas/Linguagens, descarte opções verdadeiras mas fora do comando. Em Exatas, confira se o valor encontrado não é apenas o penúltimo passo da conta.",
  },
  {
    code: "UNIT_CALC",
    shortTag: "Unidade / Cálculo",
    label: "Armadilha de Unidade, Escala ou Cálculo",
    color: "#0284C7",
    bgColor: "#E0F2FE",
    practicalTip:
      "Destaque grandezas e unidades (dL vs. L, W vs. kWh, escala linear 1:k vs. área 1:k²) antes de montar a equação — o ENEM pré-calcula distratores com erro de potência de 10.",
  },
  {
    code: "TIME_FATIGUE",
    shortTag: "Tempo / Fadiga",
    label: "Falta de Tempo ou Fadiga no Fim de Prova",
    color: "#059669",
    bgColor: "#DCFCE7",
    practicalTip:
      "Se uma questão passar de 3 minutos na 1ª leitura, marque para revisão e garanta primeiro todas as questões acessíveis da Zona Verde.",
  },
];
