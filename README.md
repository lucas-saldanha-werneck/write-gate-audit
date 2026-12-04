# write-gate-audit

Demo independente, sem ligação com a Barte. Independent demo, not affiliated with Barte.

Lê o registro de chamadas de ferramentas de um agente de IA (um arquivo JSONL) e aponta as escritas que o agente fez sem proteção: cobrança, reembolso, e-mail, atualização de ticket.

Escrevi depois de ler a vaga de Forward Deployed Engineer da Barte. A vaga pede testes, tratamento de falhas, rastreabilidade e pontos de aprovação humana. Esta ferramenta checa quatro dessas coisas em um registro real ou de exemplo.

## O que ela checa

| Regra | O que pega |
|---|---|
| `no-idempotency-key` | escrita sem chave de idempotência; uma nova tentativa pode cobrar duas vezes |
| `write-before-approval` | escrita marcada como `requires_approval` sem um `human_approval` anterior para o mesmo alvo |
| `key-reused-with-different-args` | mesma chave usada com argumentos diferentes na mesma execução |
| `retry-storm` | a mesma chamada repetida mais de 3 vezes |

Uma chamada conta como escrita se tiver `"write": true`. Sem esse campo, vale o nome: começa com create, charge, refund, pay, transfer, send, delete, update, cancel ou issue.

## Como rodar

Precisa de Node 20 ou mais novo. Não tem dependências.

```
node src/cli.mjs examples/sample-trace.jsonl
npm test
```

O programa sai com código 1 se achar algo, então serve em CI.

Cada linha do arquivo é um JSON: `run`, `tool`, e opcionalmente `args`, `idempotency_key`, `target`, `requires_approval`, `write`. Uma aprovação é uma linha com `"tool": "human_approval"` e `target`.

## Exemplo

O arquivo `examples/sample-trace.jsonl` tem dados inventados, só para mostrar as regras. Nenhum dado real. Saída:

```
4 execuções, 11 chamadas, 9 escritas, 4 achados
[no-idempotency-key] run=r2 linha=4 create_charge: ...
[write-before-approval] run=r2 linha=4 create_charge: ...
[key-reused-with-different-args] run=r3 linha=7 refund_payment: ...
[retry-storm] run=r4 linha=11 update_ticket: ...
```

## What was tested

- 9 testes automáticos com `node --test`, offline, no CI (GitHub Actions, Node 20).
- Cada regra tem um caso que dispara e um que não dispara.
- O arquivo de exemplo gera exatamente os 4 achados acima.

## What was not tested

- Nenhum registro real de agente. O formato JSONL é inventado por mim; um framework real precisa de um conversor.
- Nenhuma API de pagamento, da Barte ou de outra empresa.
- Arquivos grandes: o programa lê tudo na memória.
- Um agente pode simular uma aprovação; a ferramenta confia no registro.
