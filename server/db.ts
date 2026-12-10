import crypto from 'crypto';
import { db } from '../src/db/index.ts';
import {
  adminLogs,
  comments,
  scriptMembers,
  scripts,
  snapshots,
} from '../src/db/schema.ts';

export { db };

export async function logAdminEvent(
  eventType: string,
  details: string,
  userId?: string | null
): Promise<void> {
  try {
    await db.insert(adminLogs).values({
      id: crypto.randomUUID(),
      eventType,
      userId: userId ?? null,
      details,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Via_texto] Failed to record audit log:', err);
  }
}

export const SAMPLE_SCRIPT_TITLE = 'Terra Batávica';
export const SAMPLE_SCRIPT_LOGLINE =
  'Em 1621–1622, entre a criação da Companhia das Índias Ocidentais na Holanda e a chegada do novo Bispo a Salvador, figuras políticas, religiosas e cristãos-novos se entrelaçam às vésperas da invasão.';

export const SAMPLE_FOUNTAIN_SCRIPT = `>ROTEIRO — Terra Batávica<

INT. SEDE DA COMPANHIA DAS ÍNDIAS OCIDENTAIS - DIA #1#

Surge letreiro: Holanda / junho de 1621.

19 Homens numa grande bancada conversam amigavelmente, um guarda cerimonialista entra na sala carregando um documento solenemente, todos se calam. O guarda segue ritualístico em direção ao presidente no centro da mesa. Este recebe a pasta, assina e carimba o documento, todos aplaudem o ato. O homem ergue o documento lavrado.

PRESIDENTE
Está criada a Companhia das Índias Ocidentais.

EXT. RUAS DE SALVADOR - DIA #2#

Surge letreiro: Salvador, 1 ano depois.

Frei Inácio (20 anos) caminha apressado pelas ruas da cidade se abanando com o envelope que traz à mão. Ao atravessar a feira vendedores o oferecem mercadorias de todos os tipos: aves exóticas, banhos de folha, fumo, escravos, frutas e peixes. Pedem sua bênção e dinheiro, beijam sua mão. Ele se afasta do assédio sentindo certo asco e segue seu destino. Nessa caminhada é possível perceber que Salvador é um grande e caótico centro urbano.

EXT. FRENTE DO PALÁCIO DO GOVERNO - DIA #3#

O governador Dom Diogo (48 anos) caminha ao lado do chefe da guarda, Lourenço de Brito (47), e do Ouvidor, Pero Casqueiro (52). Uma carruagem e dois soldados aguardam à frente.

DOM DIOGO
Peço que os senhores me representem na recepção do Bispo. Façam o possível para agradá-lo, ele e toda sua comitiva. Preciso estar com Matias para ajudá-lo com os franceses em Olinda.

PERO CASQUEIRO
Vai deixar uma lacuna muito grande a sua presença, governador Dom Diogo. Não teria um jeito de adiar essa vossa viagem?

LOURENÇO DE BRITO
O senhor Ouvidor tem razão, excelência. Realmente é um momento delicado, com essas ameaças pairando no ar.

DOM DIOGO
Boatos, é o que temos! O que os senhores sugerem? Deixo Matias de Albuquerque sozinho enfrentando os franceses, que chegam como moscas? Ou fico aqui esperando vosso reverendíssimo chegar? O Bispo há de ser um homem prudente e compreenderá nossa situação.

PERO CASQUEIRO
Tememos atrito entre a administração e o novo Bispado, Dom Diogo. Voltar aquela velha questão das defesas da cidade e a construção das igrejas...

LOURENÇO DE BRITO
Temos 15 igrejas para cada forte construído. Deus pede o bom combate! Não só rezar para enfrentar o inimigo.

PERO CASQUEIRO
Cuidado com a língua, capitão. O novo bispo já mandou gente pra fogueira por muito menos que isso.

LOURENÇO DE BRITO
Eu sou um homem honrado, senhor Pero Casqueiro. Não admito esse tipo de insinuação.

DOM DIOGO
Por favor, senhores. Comportem-se! Estamos discutindo assuntos de estado. Tenho que embarcar e os senhores resolvam toda essa pendência a bons modos.

O Governador entra na carruagem amparado pelos soldados e segue rumo ao porto.

LOURENÇO DE BRITO
Estamos perdidos, meu caro Ouvidor.

PERO CASQUEIRO
Certamente, Capitão. Certamente...

EXT. PORTÕES DA CIDADE - DIA #4#

Pedro Ávila (30 anos) chega à cidade com Carmem (25). Sua carroça segue um ritmo lento. Duas mulheres e um homem passam caminhando à beira da estrada, eles cochicham e hostilizam os dois, apenas Carmem percebe.

CARMEM
Essa gente é má, não vale nada! São pobres atacando miseráveis.

PEDRO
Do que está falando, mulher? Tem gente em situação bem pior.

CARMEM
Quem, os negros? Aqui é o inferno deles e nosso purgatório.

PEDRO
Olha aqui, eu estou fazendo um favor a você e à sua família. Se quiser nós acabamos o trato agora. Você pega seu dinheiro e devolve a seus pais, segue seu destino. Que provavelmente é ser queimada viva numa fogueira em Lisboa.

CARMEM
Ao menos morreria com minha fé, não seria forçada a renegá-la para ficar viva.

PEDRO
Pare de falar bobagem! Mais uma blasfêmia sua e eu mesmo te entrego ao delegado do santo ofício.

Pedro acelera o ritmo da carroça, Carmem ri.

EXT. PROXIMIDADES DO PORTO DE SALVADOR - DIA #5#

Frei Inácio vê a carruagem do Governador se aproximar, corre para alcançá-lo, leva uma trombada com um escravo que carrega um barril de chorume de peixe, o que lhe cobre o corpo. O frei continua correndo até ser detido por um dos soldados que o derruba no chão.

DOM DIOGO
Mas o que diabos é isso?

SOLDADO
(em dúvida)
Um mendigo, Governador. Ao que parece.

FREI INÁCIO
Sou arauto do bispado, Dom Diogo. Futuro secretário de vosso reverendíssimo Bispo, Dom Marcos Teixeira.

DOM DIOGO
(para o soldado)
Veja o que me arrumaste.
(para o frei)
Levante-se, meu filho. Permissão concedida para o ofício.

FREI INÁCIO
(lendo solenemente)
Em nome do Rei de Espanha e Portugal, vossa majestade Felipe IV, é ordenado que se faça comitiva para tratar da recepção e procissão de posse do santo Bispo, prevista para o dia 14 de julho.

DOM DIOGO
Obrigado meu caro frei! Todas as providências necessárias serão tomadas em nome do Rei.

CORTE PARA:

EXT. ALTO MAR. CONVÉS DE NAVIO - DIA #6#

Sentados em alguns caixotes, o Bispo Dom Marcos Teixeira (44 anos) conversa com o padre Tarso (36) e o padre Veiga (39).

D.MARCOS
(sarcástico)
Digamos que eu tenha receio, meu caro Tarso. Temê-los é mais do que eles merecem. Eu sou o representante do Papa nessas terras distantes, agirei como tal, não temerei obstáculo algum para alcançar o propósito de Deus.

EXT. PORTO DE TEXEL - HOLANDA - DIA #9#

No alto de uma base improvisada o almirante Jacob Willekens (54 anos) observa a formação da armada com o comandante das tropas, Johan Van Dorth (36).

JACOB WILLEKENS
Apresse-se, Comandante. Os investidores não costumam perder tempo, precisaremos de muitos homens. Relaxe os critérios. Para onde vamos precisaremos mais de mercenários que de soldados leais.

INT. CASA DE PEDRO - NOITE #13#

Pedro se revira na cama tendo um pesadelo.

.PESADELO. EXT. CONVÉS DE NAVIO - DIA #14#

Um navio cheio de prisioneiros acorrentados está atracado no porto, o calor é insuportável. Pedro, ainda garoto, vê o pai, Jonas (29 anos), entre os homens acorrentados.

.FIM DO PESADELO. INT. CASA DE PEDRO - NOITE #16#

Pedro acorda assustado e suado de seu pesadelo, levanta-se rapidamente e vai até a cozinha beber água. Com uma caneca na mão abre a parte de cima de sua porta bipartida. Ele vê uma luz de tocha faiscar ao longe, pega seu arcabuz e sai de casa.`;

export function countFountainMetrics(fountainText: string): {
  sceneCount: number;
  pageCount: number;
} {
  const lines = fountainText.split(/\r?\n/);
  let sceneCount = 0;
  for (const raw of lines) {
    const trimmed = raw.trim().toUpperCase();
    if (
      /^(INT\.|EXT\.|INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.)/.test(trimmed) ||
      /^\.\s*[^.]/.test(trimmed)
    ) {
      sceneCount += 1;
    }
  }
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0).length;
  const pageCount = Math.max(1, Math.ceil(nonEmptyLines / 42));
  return { sceneCount, pageCount };
}

export async function createSampleScriptForUser(
  userId: string,
  authorName: string
): Promise<string> {
  const scriptId = crypto.randomUUID();
  const now = new Date().toISOString();
  const shareEditToken = crypto.randomBytes(16).toString('hex');
  const shareViewToken = crypto.randomBytes(16).toString('hex');
  const { sceneCount, pageCount } = countFountainMetrics(SAMPLE_FOUNTAIN_SCRIPT);

  try {
    await db.insert(scripts).values({
      id: scriptId,
      title: SAMPLE_SCRIPT_TITLE,
      logline: SAMPLE_SCRIPT_LOGLINE,
      authorId: userId,
      yjsState: null,
      contentFountain: SAMPLE_FOUNTAIN_SCRIPT,
      sceneCount,
      pageCount,
      shareEditToken,
      shareViewToken,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(scriptMembers).values({
      scriptId,
      userId,
      permission: 'owner',
      joinedAt: now,
    });

    await db.insert(snapshots).values({
      id: crypto.randomUUID(),
      scriptId,
      userId,
      authorName,
      label: 'Primeiro Rascunho (Exemplo)',
      contentFountain: SAMPLE_FOUNTAIN_SCRIPT,
      yjsState: null,
      createdAt: now,
    });

    await db.insert(comments).values({
      id: crypto.randomUUID(),
      scriptId,
      sceneId: 'scene-1',
      sceneHeading: 'INT. SEDE DA COMPANHIA DAS ÍNDIAS OCIDENTAIS - DIA #1#',
      userId,
      authorName,
      body: 'Avaliar se o carimbo do documento pode ecoar em corte seco para o burburinho da feira em Salvador na cena 2.',
      resolved: 0,
      createdAt: now,
    });

    return scriptId;
  } catch (error) {
    console.error('[Via_texto] Failed to create sample script:', error);
    throw new Error('Não foi possível criar o roteiro exemplo.', { cause: error });
  }
}
