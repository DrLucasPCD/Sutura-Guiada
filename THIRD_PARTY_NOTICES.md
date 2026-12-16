# Avisos de terceiros

## Piper: voz `pt_BR-faber-medium`

Os arquivos em `public/audio` foram sintetizados com o modelo
[`Trelis/piper-pt-br-faber-medium`](https://huggingface.co/Trelis/piper-pt-br-faber-medium).
O cartão do modelo declara licença CC0 1.0. O modelo ONNX completo não é
distribuído neste repositório.

Os áudios foram gerados durante o desenvolvimento com `piper-tts`. Essa
ferramenta não faz parte do bundle executado no navegador.

## MediaPipe Hand Landmarker

O arquivo `public/models/hand_landmarker.task` é o modelo de Hand Landmarker
publicado pelo projeto MediaPipe. Consulte a documentação e os termos do
MediaPipe antes de redistribuir uma versão modificada ou comercial do produto:

- https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js
- https://github.com/google-ai-edge/mediapipe

## Dependências JavaScript

As dependências e versões diretas estão registradas em `package.json`; a árvore
resolvida está em `package-lock.json`. Cada dependência permanece sujeita à sua
própria licença.

## Firebase

Autenticação e sincronização usam o SDK Web do Firebase. O vídeo permanece no
dispositivo; somente calibração e resumos de sessão são enviados ao projeto
Firebase configurado pelo responsável pelo aplicativo.

**Postura no treino:** [MediaPipe Pose Landmarker Lite, float16 v1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task), SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`; runtime WASM do pacote instalado @mediapipe/tasks-vision 1.0.1. Distribuição sem alterações, licença Apache 2.0 em `public/models/pose-license.txt`.
