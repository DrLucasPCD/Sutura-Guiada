# Sutura Guiada

Treinador web assistivo para prática de sutura. O aplicativo usa a câmera para
acompanhar movimentos das mãos localmente, cria uma calibração individual e
fornece orientações visuais e por voz durante o exercício.

> Estado atual: MVP 0.4. Esta é uma ferramenta educacional em desenvolvimento,
> não um dispositivo médico e não uma avaliação clínica.

## O que já funciona

- acesso seguro à câmera e gravação opcional do treino, sem microfone nem upload (prévia temporária, exportável no aparelho);
- alternância entre câmera traseira e frontal em iPhone, iPad e aparelhos compatíveis;
- detecção de até duas mãos com MediaPipe Hand Landmarker;
- seleção da mão principal;
- calibração de 10 segundos baseada no padrão motor do usuário;
- estimativas de velocidade, estabilidade e permanência no enquadramento;
- feedback com persistência e intervalo mínimo entre mensagens;
- 47 mensagens de voz geradas com `Trelis/piper-pt-br-faber-medium`;
- cinco técnicas com instruções específicas e navegação por etapas;
- seleção manual ou sugestão automática do tipo de sutura;
- rastreamento calibrado do corpo visível da agulha de treino e do fio por contraste, cor e forma;
- sugestão experimental de conclusão, com confirmação/rejeição, marcação manual
  e opção de desfazer; pontos e passagens são registrados separadamente;
- login Google com sincronização do perfil motor e histórico no Firestore;
- painel visual de progressão com indicadores, gráfico temporal, filtro por técnica e histórico recente;
- alternativa pelo sintetizador do navegador se um áudio não puder ser tocado;
- interface responsiva, controles grandes e suporte a movimento reduzido;
- ícone do app para aba do navegador, instalação PWA e atalho no iPhone/iPad;
- cópia local da calibração para uso imediato e sincronização opcional na conta;
- configuração pronta para publicação na Netlify.

## Técnicas incluídas

- simples interrompida;
- simples contínua;
- colchoeiro vertical;
- colchoeiro horizontal;
- intradérmica contínua.

O modo automático é experimental. Ele compara ritmo, pausas, direção, retorno e
progressão da trajetória. A ponta calibrada tem prioridade; quando ela não está
disponível, a mão principal é usada e a confiança máxima é reduzida.

## Fluxo do MVP

1. Ative a câmera e posicione o pad em uma superfície estável.
2. Escolha a mão principal.
3. Opcionalmente, selecione o corpo da agulha e o fio na câmera, um por vez,
   em material de bancada com fundo liso, boa luz e contraste.
4. Faça a calibração movimentando o instrumento no seu ritmo confortável.
5. Selecione uma técnica ou use o modo automático.
6. O aplicativo acompanha mão, agulha e fio e apresenta uma orientação por vez.
7. Ao pausar, as métricas agregadas são salvas na conta Google conectada.

## Executar localmente

Requisitos: Node.js 20 ou superior e npm.

```bash
npm install
npm run dev
```

Acesse `http://localhost:5173`. O acesso à câmera funciona em `localhost` ou em
uma página publicada com HTTPS.

## Verificação

```bash
npm run test
npm run build
```

O roteiro de aceitação para o acompanhamento de conclusões está em
[docs/VALIDACAO_CONCLUSAO_DE_PONTOS.md](docs/VALIDACAO_CONCLUSAO_DE_PONTOS.md).
Ele separa a confirmação do usuário da avaliação da qualidade do nó.

## Publicar na Netlify

O arquivo `netlify.toml` já configura o comando de build, a pasta de publicação,
o fallback da aplicação e cabeçalhos de segurança.

1. Importe este repositório na Netlify.
2. Mantenha `npm run build` como build command.
3. Mantenha `dist` como publish directory.
4. Publique e confirme a permissão de câmera no domínio HTTPS criado.

O frontend não exige segredos. A configuração pública do aplicativo Firebase já
está no código. Antes do primeiro uso, o projeto Firebase precisa ter Google
Authentication e Cloud Firestore habilitados. Consulte
[docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md).

## Arquitetura

```text
Câmera do navegador
        ↓
MediaPipe + rastreamento calibrado por contraste, cor e forma
        ↓
Trajetória da mão, agulha e fio
        ↓
Perfil de calibração local
        ↓
Seleção/classificação da técnica + regras específicas
        ↓
Interface + áudios Piper
        ↓
Firebase Auth + Firestore (somente métricas)
```

As imagens não são enviadas a um servidor. O Firestore recebe somente o perfil
numérico de calibração e resumos de sessão. O modelo de mãos está versionado em
`public/models`, e os arquivos de voz ficam em `public/audio`.

## Limitações conhecidas

- A agulha e o fio são rastreados no dispositivo por uma heurística calibrada de
  contraste, cor e forma, não por um detector treinado ou clinicamente validado.
  O amarelo segue a parte visível da agulha, não a posição exata da ponta. A
  câmera não confirma a identidade do objeto; oclusão, reflexos e objetos
  parecidos podem ocultar ou confundir o sinal. Use só materiais de simulação.
- Velocidade e estabilidade são medidas normalizadas pela imagem; não são
  medidas clínicas.
- Uma única câmera não mede com precisão a profundidade nem a tensão do fio.
- A sugestão de conclusão usa movimento, etapa selecionada e visibilidade dos
  sinais calibrados; não reconhece visualmente o nó. Só confirmações humanas
  entram no contador. Nas técnicas contínuas, sugestões representam passagens,
  e a finalização é marcada manualmente. Os tempos incluem a demora da confirmação.
- A calibração atual é local por navegador e por mão principal.
- O acompanhamento da postura corporal e um detector treinado da agulha e do fio
  pertencem às próximas etapas.

Para resultados consistentes, use fundo simples, iluminação uniforme, suporte
fixo para câmera e marcações visuais no pad. Os critérios técnicos e as frases
de orientação devem ser revisados com um instrutor de sutura e profissionais de
reabilitação antes de qualquer estudo de eficácia.

## Próximas etapas

Consulte [docs/PLANO_DE_EXECUCAO.md](docs/PLANO_DE_EXECUCAO.md).

## Modelos e licenças

- Voz: [Trelis/piper-pt-br-faber-medium](https://huggingface.co/Trelis/piper-pt-br-faber-medium), licença CC0 1.0.
- Rastreamento: MediaPipe Hand Landmarker.
- Código deste projeto: licença MIT.

Veja [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) para detalhes.


### Rastreamento das duas mãos
O Sutura Guiada e o Mapa Clínico usam o mesmo arquivo de pesos Hand Landmarker
(SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`).
A associação do Mão ao Vivo foi adaptada para o treino: separa as mãos pelos
punhos, mesmo quando as pontas dos dedos se aproximam. O roxo indica esquerda e
o verde, direita. A câmera não envia quadros; perda de visibilidade não gera
amostras inventadas. A avaliação da agulha, do fio e a confirmação de passagens
continuam independentes do rastreamento das mãos.
