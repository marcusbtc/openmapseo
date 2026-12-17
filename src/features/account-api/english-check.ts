const PORTUGUESE_WORDS = new Set(
  `nome nota notas posicao posicoes dominio dominios feita feitas lida palavra palavras tamanho pontos concorrente concorrentes termo termos por mes meses media
  estrela estrelas coletadas respondidas tempo resposta dias dia com texto fotos foto tipo imagem ultimas ultima sem postar intervalo medio avaliacoes avaliacao
  titulo positivas negativas categoria categorias principal adicional adicionais perfil perfis faltam falta cidade endereco telefone saldo preco custo creditos
  vistas busca buscas cliques ligacoes rotas mensagens reservas acoes inicio fim atual anterior serie vazio periodo origem tendencia concorrencia valor estado
  rotulo detalhe descricao horario servicos servico abre fecha frequencia proxima fase aprovado aprovada autor criada sinal gasto reembolso recarga ajuste saude
  grade ponto citacoes leitura leituras ausente confere diferente trecho pagina paginas incompleta consistente divergente parcial dados quebrada lenta critico
  alto novidade oferta evento rascunho semanal mensal desligado nenhum ligar saber mais reservar pedir sobe cai estavel baixa alta variacao ideia numero pouca
  pouco clique perdeu celular computador motor motores pais dispositivo achadas repetida repetido suspensa desativada revisao verificar conflito desconhecida
  dono gerente analista leitor pendente aceito vencido nova mudou visto aguardando entregue publicada conectado desconectado caiu erro codigo lacuna visao
  organica rodando pronta pronto falhou reivindicado parte postagens conectar completar ao vivo protecao fora proprio publicar empresa`
    .split(/\s+/)
    .filter(Boolean),
);

function words(token: string): string[] {
  return token
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z]+/)
    .map((word) => word.toLowerCase())
    .filter(Boolean);
}

export function portugueseWord(token: string): string | null {
  return words(token).find((word) => PORTUGUESE_WORDS.has(word)) ?? null;
}

const CODE = /^[A-Za-z][A-Za-z0-9_:-]{0,39}$/;

export function portugueseInAnswer(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => portugueseInAnswer(item, `${path}[]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => [...(portugueseWord(key) ? [`key ${path}.${key}`] : []), ...portugueseInAnswer(child, `${path}.${key}`)]);
  }
  return [];
}

export function portugueseCodes(value: unknown, isFreeText: (path: string) => boolean, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => portugueseCodes(item, isFreeText, `${path}[]`));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, child]) => portugueseCodes(child, isFreeText, `${path}.${key}`));
  if (typeof value === "string" && CODE.test(value) && !isFreeText(path) && portugueseWord(value)) return [`value ${path} = ${value}`];
  return [];
}

type JsonSchema = { properties?: Record<string, JsonSchema>; items?: JsonSchema; anyOf?: JsonSchema[]; enum?: unknown[]; const?: unknown; additionalProperties?: JsonSchema | boolean };

export function portugueseInSchema(schema: JsonSchema, path = ""): string[] {
  const found: string[] = [];
  for (const [key, child] of Object.entries(schema.properties ?? {})) {
    if (portugueseWord(key)) found.push(`key ${path}.${key}`);
    found.push(...portugueseInSchema(child, `${path}.${key}`));
  }
  for (const value of [...(schema.enum ?? []), ...(schema.const === undefined ? [] : [schema.const])]) {
    if (typeof value === "string" && portugueseWord(value)) found.push(`value ${path} = ${value}`);
  }
  if (schema.items) found.push(...portugueseInSchema(schema.items, `${path}[]`));
  for (const variant of schema.anyOf ?? []) found.push(...portugueseInSchema(variant, path));
  if (schema.additionalProperties && typeof schema.additionalProperties === "object") found.push(...portugueseInSchema(schema.additionalProperties, `${path}.*`));
  return found;
}
