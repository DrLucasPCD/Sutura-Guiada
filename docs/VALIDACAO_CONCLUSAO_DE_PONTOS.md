# Validação do acompanhamento de pontos

## Critério de segurança

Uma sugestão baseada na trajetória não comprova passagem pelo material, execução
do nó, tensão adequada ou qualidade da sutura. O contador deve representar
conclusões confirmadas pelo usuário, não uma avaliação clínica automática.
Uma pausa, sozinha, não deve registrar um ponto. Perda de rastreamento também
não deve ser interpretada como conclusão.

## Roteiro de aceitação em simulador

- Começar sem movimento: o contador permanece zerado.
- Pausar durante uma passagem: não registrar um ponto automaticamente.
- Ocultar a mão/agulha: não transformar a perda do sinal em conclusão.
- Confirmar uma sugestão: registrar uma única conclusão, mesmo com cliques repetidos.
- Rejeitar uma sugestão: não alterar o contador nem sugerir de novo a cada quadro.
- Marcar manualmente e desfazer: verificar contagem e tempo registrados.
- Trocar câmera ou técnica: não reutilizar sinais anteriores para sugerir conclusão.
- Pausar e iniciar outro treino: não duplicar eventos entre sessões.
- Técnicas contínuas: distinguir uma passagem de uma finalização da sutura.
- Entrar novamente na mesma conta: conferir os registros salvos; outra conta
  não deve receber esses registros.
- Abrir histórico antigo: ausência de contagem não significa zero pontos executados.
- Testar controles por toque no Safari de iPhone/iPad, inclusive com sinal perdido.

## Dados e acesso

O histórico existente usa `users/{uid}/sessions`. As regras locais do Firestore
restringem leitura e escrita ao usuário autenticado correspondente. A presença
dessas regras no repositório não comprova que tenham sido publicadas no projeto
Firebase. A validação autenticada deve verificar as regras efetivamente ativas.

Não é necessário armazenar imagens para registrar confirmações e tempos. Os
resultados dependem de confirmação humana e não devem ser usados como medida
de eficácia ou como orientação para procedimentos em pacientes.

## Limites da verificação

Testes automatizados de estados não substituem avaliação com vídeos anotados,
teste físico dos aparelhos ou validação por instrutor. Registrar separadamente
quais cenários foram automatizados e quais foram exercitados com câmera real.

### Implementação entregue

A máquina de estados exige deslocamento mínimo relativo à calibração, movimento
e estabilização observados. Lacunas de mais de um segundo nos quadros descartam
evidência parcial. Depois de confirmar ou rejeitar, exige novo movimento e um
intervalo de rearme. As sugestões dependem da etapa selecionada: na preparação
não há sugestão; em técnicas interrompidas a etapa final habilita sugestões de
ponto, e nas contínuas são sugeridas somente passagens.

As ações manuais têm proteção de 1,2 segundo contra cliques repetidos. Desfazer
remove a última confirmação de ponto ou passagem. Os tempos são relativos ao
início da sessão e incluem a demora para confirmar; não medem exclusivamente o
tempo de execução. Na retomada após pausar, começa uma nova sessão.

Confirmações podem ser salvas mesmo sem dez amostras de movimento. Nesse caso,
as métricas de movimento são ausentes, não zero. Sessões antigas continuam sem
contagem informada. A sincronização depende de login e sincronização habilitada.

Foram executados 26 testes automatizados e a compilação de produção. A suíte
inclui pausas sem movimento, oclusão, perda do sinal primário, lacunas nos quadros,
rearme, calibração, cliques repetidos e apresentação de dados antigos/sem métricas.
Não foi validada esta função com sutura real filmada, aparelho iOS físico ou
gravação autenticada no Firebase.
