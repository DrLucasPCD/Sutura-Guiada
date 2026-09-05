# Versão 0.4

- Calibração registra variabilidade de velocidade, proporção de pausas e amplitude relativa. A estabilidade considera o excesso de variabilidade sobre a referência pessoal; continua sendo uma estimativa experimental, não uma nota de técnica.
- Resultados novos incluem versão da métrica e identificação da calibração. A comparação recente exige seis sessões da mesma técnica, fonte, calibração e versão.
- Sugestão automática sempre aguarda confirmação. Foi retirado o percentual que poderia ser confundido com probabilidade validada.
- Seleção da cor compensa recorte e espelhamento do vídeo. A ponta usa uma região próxima à posição anterior; ao mudar entre mão e ponta a trajetória é reiniciada. Continua sendo rastreamento por cor, sujeito a oclusão e objetos semelhantes.
- Voz com velocidade e intervalo ajustáveis, preferências locais, repetição, modo foco e atalhos (Espaço, R, Esc). Esquemas por técnica mostram padrões simplificados, sem representar profundidade ou nós.
- Histórico com paginação de 30 registros, filtros de período e exportação JSON do recorte carregado. O gráfico de distribuição por técnica mantém o total carregado, conforme seu subtítulo.
- MediaPipe em Worker quando disponível, com fallback GPU/CPU na interface caso a inicialização falhe. Vídeo segue processado localmente.
- Troca de aba pausa treino e cancela calibração incompleta. O contador de duração continua avançando durante perda da mão, e a visibilidade considera esses quadros.

## Verificação e limites

Testes automatizados cobrem recorte, espelhamento, referência de variabilidade e regras existentes. Câmera e modo foco foram exercitados no navegador local. Login e paginação dependem do Firebase configurado; a validação com conta real e dispositivos iOS físicos permanece pendente.

Não foi treinado um detector novo de agulha/fio ou de técnica: isso exige vídeos anotados e avaliação de desempenho. A calibração não classifica movimentos como voluntários/involuntários. Amplitude e pausas são armazenadas como referências, sem serem usadas como diagnóstico. As preferências de voz permanecem neste navegador.
