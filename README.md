# Sutura Guiada

Treinador web assistivo para prática de sutura. O aplicativo usa a câmera para
acompanhar movimentos das mãos localmente, cria uma calibração individual e
fornece orientações visuais e por voz durante o exercício.

> Estado atual: MVP 0.1. Esta é uma ferramenta educacional em desenvolvimento,
> não um dispositivo médico e não uma avaliação clínica.

## O que já funciona

- acesso seguro à câmera, sem gravação de vídeo;
- detecção de até duas mãos com MediaPipe Hand Landmarker;
- seleção da mão principal;
- calibração de 10 segundos baseada no padrão motor do usuário;
- estimativas de velocidade, estabilidade e permanência no enquadramento;
- feedback com persistência e intervalo mínimo entre mensagens;
- oito mensagens de voz geradas com `Trelis/piper-pt-br-faber-medium`;
- alternativa pelo sintetizador do navegador se um áudio não puder ser tocado;
- interface responsiva, controles grandes e suporte a movimento reduzido;
- armazenamento da calibração somente no navegador;
- configuração pronta para publicação na Netlify.

## Fluxo do MVP

1. Ative a câmera e posicione o pad em uma superfície estável.
2. Escolha a mão principal.
3. Faça a calibração movimentando o instrumento no seu ritmo confortável.
4. Inicie a sessão de **passagem simples**.
5. O aplicativo acompanha a mão e apresenta uma orientação por vez.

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

## Publicar na Netlify

O arquivo `netlify.toml` já configura o comando de build, a pasta de publicação,
o fallback da aplicação e cabeçalhos de segurança.

1. Importe este repositório na Netlify.
2. Mantenha `npm run build` como build command.
3. Mantenha `dist` como publish directory.
4. Publique e confirme a permissão de câmera no domínio HTTPS criado.

Nenhuma variável de ambiente é necessária para o MVP.

## Arquitetura

```text
Câmera do navegador
        ↓
MediaPipe Hand Landmarker
        ↓
Extração de movimento (punho)
        ↓
Perfil de calibração local
        ↓
Motor determinístico de regras
        ↓
Interface + áudios Piper
```

As imagens não são enviadas a um servidor. O modelo de mãos está versionado em
`public/models`, e os arquivos de voz ficam em `public/audio`.

## Limitações conhecidas

- O MVP rastreia a mão, não a ponta da agulha, o fio ou a pressão no tecido.
- Velocidade e estabilidade são medidas normalizadas pela imagem; não são
  medidas clínicas.
- Uma única câmera não mede com precisão a profundidade nem a tensão do fio.
- A calibração atual é local por navegador e por mão principal.
- O acompanhamento da postura corporal e a detecção do instrumento pertencem às
  próximas etapas.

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
