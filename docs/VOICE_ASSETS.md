# Geração dos áudios Piper

Os áudios incluídos em `public/audio` foram gerados com
`Trelis/piper-pt-br-faber-medium`.

Para regenerar:

1. crie `.venv` e instale `piper-tts`;
2. baixe `model.onnx` e `model.onnx.json` para `.tts-model`;
3. execute `npm run voice:generate`.

As frases ficam em `src/lib/voicePhrases.json`. Se uma frase não tiver arquivo
Piper correspondente, o app usa a voz `pt-BR` disponível no navegador.
