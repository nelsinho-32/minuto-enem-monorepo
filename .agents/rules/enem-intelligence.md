---
trigger: always_on
description: Regras pedagógicas, psicométricas e de integridade de dados do ENEM para o Minuto Enem.
---

# Inteligência ENEM — Regras de Domínio (Minuto Enem)

Sempre que implementar ou alterar lógica ligada a questões, matérias, TRI, plano de estudos, simulados, redação ou relatórios de turmas/escolas, consulte os arquivos de referência correspondentes antes de escrever código:

- Psicometria, escala TRI e médias oficiais: @docs/enem-intelligence/01-tri-e-psicometria.md
- Taxonomia padronizada (89 conteúdos) e Índice IPE: @docs/enem-intelligence/02-taxonomia-e-ipe.md
- Padrões de cobrança, testlets e distratores: @docs/enem-intelligence/03-padroes-e-distratores.md
- Redação, Cartilha INEP 2026 e 50 temas históricos: @docs/enem-intelligence/04-redacao-cartilha-2026.md
- Plano em 4 ciclos, pré-requisitos e projeções 2027+: @docs/enem-intelligence/05-plano-estudos-e-projecoes.md
- Base auditada (555 questões 2024–2026 Regular Azul): @docs/enem-intelligence/06-banco-555-questoes-2024-2026.md

## Invariantes Obrigatórias (Nunca Violar)
1. **Rastreabilidade de fonte:** Todo dado exibido ao aluno ou professor (taxa de acerto nacional, gabarito, parâmetro TRI, regra de redação) deve carregar metadado explícito de origem (ex.: `INEP Microdados 2024/2025`, `INEP Cartilha 2026`, `IPE Minuto Enem`).
2. **Transparência psicométrica:** Nunca rotule questões inéditas ou criadas por professores como "calibradas pela TRI". Use `estimatedDifficulty` (estimativa pedagógica) e reserve parâmetros `paramA/B/C` ou `nationalAccuracyRate` apenas para dados oficiais do INEP.
3. **Não misturar aplicações:** Questões oficiais devem distinguir `REGULAR`, `PPL_REAPLICACAO`, `ESPECIAL` e `INEDITO`. Nunca conte cadernos de cores diferentes como questões distintas (padrão oficial do banco: Caderno Azul).
4. **Integridade de escopo:** Ao mexer em atividades, simulados ou relatórios de turma/escola, mantenha estrito isolamento por `schoolId` e `classroomId`.
