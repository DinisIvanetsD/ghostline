# Usar a Ghostline na pista

**Porquê:** a app analisa bem descidas importadas, mas no monte gravar é difícil e o resultado não diz o que tentar a seguir. Proposta aprovada em conversa a 2026-12-26.

## O que muda
1. **Gravar num toque.** Botão "Gravar" fixo no telemóvel, que abre um ecrã inteiro. O tempo arranca ao sair da partida e para na chegada. Há sempre arranque e paragem manuais. A run é revista antes de guardar.
2. **Resultado imediato.** Ao guardar: tempo, diferença para o melhor tempo anterior e setor com maior perda.
3. **Próximo objetivo.** O maior ganho possível num só setor, face ao melhor que o rider já fez nele. Objetivo = última run − esse ganho.
4. **Telemóvel compacto.** Tempo no primeiro ecrã, histórico em linhas curtas, botão de partilha com margem.
5. **Dependências** sem vulnerabilidades conhecidas, sem saltos de versão maior.

## Regras
- Nenhuma gravação se perde: há cópia local até a run ser guardada, e abrir o gravador com uma gravação pendente pergunta primeiro.
- Esperar na partida, passar por ela a subir ou voltar atrás e recomeçar não contam para o tempo.
- Sem geometria de pista, o arranque é manual.

## Fora do âmbito
Amigos, MP4, IA, gravação com o ecrã desligado (limite das apps web), mudança de estilo visual.

## Alternativas
- Só cortar depois de gravar: mais simples, mas sem tempo ao vivo e com mais toques.
- **Portões ao vivo com a mesma lógica reaplicável à cópia (escolhida):** serve o ecrã e a recuperação.
- App nativa: permitiria ecrã desligado, mas é outro projeto.
