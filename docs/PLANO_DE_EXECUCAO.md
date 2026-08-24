# Plano de execução

## Fase 1 — MVP de movimento da mão

Status: implementado na versão 0.1.

- câmera e enquadramento;
- rastreamento local das mãos;
- calibração individual;
- métricas de velocidade e estabilidade;
- feedback visual e por voz;
- interface responsiva;
- deploy preparado para Netlify.

Critério de saída: build reproduzível, testes automatizados e fluxo funcional em
navegador desktop e celular.

## Fase 2 — Validação do exercício

Status: próximo.

Parte técnica implementada na versão 0.2: biblioteca de cinco técnicas,
instruções por etapa, seleção manual e classificação automática experimental.

- definir o protocolo exato da passagem simples;
- marcar pontos de entrada e saída no pad;
- gravar sessões de teste com consentimento explícito e fora do aplicativo;
- anotar eventos com um instrutor de sutura;
- revisar mensagens com fisioterapia e terapia ocupacional;
- medir falsos alertas, eventos perdidos e latência.

Critério de saída: rubricagem aprovada e taxa de falsos alertas aceitável em um
conjunto de sessões anotadas.

## Fase 3 — Instrumento e fases da sutura

Status: rastreamento por cor implementado; detector treinado permanece planejado.

- calibrar marca visual na agulha de treino e cor do fio;
- detectar trajetória aproximada da ponta e região ocupada pelo fio;
- reconhecer preparação, aproximação, passagem, tração e finalização;
- separar métricas da mão dominante e da mão auxiliar;
- avaliar uma segunda câmera lateral como opção.

Critério de saída: reconhecimento confiável das fases no cenário controlado.

## Fase 4 — Evolução longitudinal

Status: planejado.

- histórico local de sessões;
- metas graduais definidas pelo usuário;
- comparação apenas com o próprio histórico;
- exportação voluntária de um relatório sem vídeo;
- modo de revisão com um profissional.

Critério de saída: relatório compreensível, reversível e sem inferências clínicas
não validadas.

## Fase 5 — Estudo e preparação para uso ampliado

Status: futuro.

- protocolo de usabilidade e acessibilidade;
- avaliação de fadiga e carga cognitiva;
- testes em diferentes navegadores e dispositivos;
- análise de privacidade e segurança;
- revisão regulatória caso o produto passe a alegar benefício terapêutico ou
  avaliação clínica.

## Decisões técnicas pendentes

1. Escolher o suporte de câmera e a distância padrão do pad.
2. Definir se o instrumento receberá fita colorida ou marcador fiducial.
3. Definir a rubrica de passagem simples com o instrutor.
4. Definir metas de latência e taxa de falsos alertas.
5. Decidir se os dados continuarão exclusivamente locais ou se haverá
   sincronização opcional.
