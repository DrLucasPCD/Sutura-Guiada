# Rastreamento da ponta e do fio

## Implementação do MVP

O navegador reduz cada frame para 320 pixels de largura e transforma as cores de
RGB para HSV. O usuário calibra duas cores clicando sobre a imagem:

1. marca colorida na agulha exclusiva de treinamento;
2. fio de sutura com contraste em relação ao pad e ao fundo.

O rastreador encontra pixels próximos à tonalidade, saturação e luminosidade
calibradas. A ponta recebe um centro e uma trilha temporal; o fio recebe uma
nuvem visual, centro e extensão aproximada.

## Condições recomendadas

- câmera fixa acima do pad;
- incisão simulada alinhada horizontalmente no modo automático;
- iluminação difusa e estável;
- fundo sem a mesma cor dos marcadores;
- fio colorido e pad de cor neutra;
- marca de alta saturação próxima à ponta da agulha de treino.

## Limites

Mudança de iluminação, reflexos, oclusão pelas mãos e cores semelhantes no fundo
podem causar perda ou falsa detecção. A marca é um proxy da ponta e não uma
medição da posição anatômica da agulha. O fio é acompanhado como região de cor,
sem reconstrução completa de sua curva ou medição de tensão.

O próximo estágio recomendado é anotar vídeos consentidos de treino e treinar um
modelo específico para agulha, porta-agulha, fio e pad.
