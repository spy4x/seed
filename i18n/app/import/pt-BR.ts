import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupImport.notes": {
    "one": "{count} nota",
    "many": "{count} de notas",
    "other": "{count} notas",
  },
  "GroupImport.tags": {
    "one": "{count} etiqueta",
    "many": "{count} de etiquetas",
    "other": "{count} etiquetas",
  },
  "GroupImport.settings": "configurações",
  "GroupImport.newerVersion":
    "Este arquivo vem de uma versão mais nova do app. Atualize o app ou exporte de novo a partir de uma versão compatível.",
  "GroupImport.notExport": "Este não é um arquivo de exportação de grupo.",
  "GroupImport.tooLarge": "O arquivo tem mais de {size} MB.",
  "GroupImport.uploading": "Enviando o arquivo…",
  "GroupImport.checking": "Verificando o arquivo…",
  "GroupImport.contains": "Contém: {contents}.",
  "GroupImport.skipped": "Não será importado, porque está desativado neste app: {contents}.",
  "GroupImport.refused": "Não dá para importar este arquivo. Nada foi salvo.",
  "GroupImport.unchecked": "Não conseguimos verificar o arquivo.",
  "GroupImport.title": "Importar um grupo",
  "GroupImport.back": "Voltar para os grupos",
  "GroupImport.intro":
    "Crie um grupo novo a partir de um arquivo exportado. Os anexos não serão restaurados. Seus grupos atuais continuam como estão.",
  "GroupImport.offlineTitle": "Você está offline",
  "GroupImport.offline":
    "Você precisa de conexão para verificar e importar um arquivo. O arquivo continua selecionado.",
  "GroupImport.file": "Arquivo exportado",
  "GroupImport.fileHint": "Um arquivo .json exportado de um grupo, de até {size} MB.",
  "GroupImport.fileHintAnySize": "Um arquivo .json exportado de um grupo, de qualquer tamanho.",
  "GroupImport.browse": "Escolher arquivo",
  "GroupImport.chooseAnother": "Escolher outro arquivo",
  "GroupImport.retry": "Tentar de novo",
  "GroupImport.uncertain":
    "Não foi possível confirmar a importação. “{name}” talvez já esteja nos seus grupos.",
  "GroupImport.checkGroups": "Verificar grupos",
  "GroupImport.uncheckedHint": "Confira sua conexão e tente de novo. Nada foi salvo.",
  "GroupImport.more": {
    "one": "e mais {count}",
    "many": "e mais {count}",
    "other": "e mais {count}",
  },
  "GroupImport.planTitle": "Este arquivo é grande demais para o plano de um grupo novo",
  "GroupImport.plan": {
    "one":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} nota. Este arquivo tem {notes}.",
    "many":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} de notas. Este arquivo tem {notes}.",
    "other":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} notas. Este arquivo tem {notes}.",
  },
  "GroupImport.planNotes": {
    "one":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} nota. Este arquivo tem mais.",
    "many":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} de notas. Este arquivo tem mais.",
    "other":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} notas. Este arquivo tem mais.",
  },
  "GroupImport.planMembers": {
    "one":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} membro. Este arquivo tem mais.",
    "many":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} de membros. Este arquivo tem mais.",
    "other":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} membros. Este arquivo tem mais.",
  },
  "GroupImport.planFiles": {
    "one":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} arquivo. Este arquivo tem mais.",
    "many":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} de arquivos. Este arquivo tem mais.",
    "other":
      "Todo grupo novo começa no plano gratuito, que aceita até {count} arquivos. Este arquivo tem mais.",
  },
  "GroupImport.planStorage":
    "Todo grupo novo começa no plano gratuito, que aceita até {size} MB de arquivos. Este arquivo tem mais.",
  "GroupImport.failed": "A importação parou e nada foi salvo. Tente de novo.",
  "GroupImport.name": "Nome",
  "GroupImport.importing": "Importando…",
  "GroupImport.submit": "Importar grupo",
  "GroupImport.imported": "Grupo importado",
  "GroupImport.importedBody": "Importamos {contents} para “{name}”.",
  "GroupImport.nameInvalid": "Dê ao grupo um nome de 1 a 100 caracteres.",
  "Import.title": "Importação",
  "Import.file": "Arquivo",
  "Import.fileHint":
    "Um arquivo {types}, de até {size} MB e {rows} linhas. A primeira linha pode nomear as colunas.",
  "Import.optionsFirst": "Preencha primeiro os campos acima.",
  "Import.browse": "Escolher um arquivo",
  "Import.tooLarge": "{name} tem mais de {size} MB.",
  "Import.wrongType": "{name} não é um arquivo {types}.",
  "Import.uploading": "Enviando {file}…",
  "Import.uploadFailed": "Não foi possível enviar o arquivo. Tente de novo.",
  "Import.recent": "Suas importações recentes",
  "Import.statusReading": "Lendo",
  "Import.statusReady": "Colunas a associar",
  "Import.statusRefused": "Ainda não importado",
  "Import.statusFailed": "Falhou",
  "Import.statusNeedsInput": "Precisa da sua resposta",
  "Import.statusCommitting": "Importando",
  "Import.statusCommitted": "Importado",
  "Import.statusUndone": "Desfeito",
  "Import.reading": "Lendo {file}…",
  "Import.readFailed": "Não foi possível ler este arquivo",
  "Import.chooseAnother": "Escolher outro arquivo",
  "Import.needsInput": "Este arquivo precisa de mais informações suas",
  "Import.needsInputNoForm": "Não dá para ler este arquivo aqui. Escolha outro arquivo.",
  "Import.readAgain": "Ler de novo",
  "Import.readingAgain": "Lendo de novo…",
  "Import.match": "Associe as colunas",
  "Import.checked": {
    "one": "{valid} de {count} linha pode ser importada.",
    "many": "{valid} de {count} linhas podem ser importadas.",
    "other": "{valid} de {count} linhas podem ser importadas.",
  },
  "Import.further": "Mais abaixo no arquivo",
  "Import.line": "Linha",
  "Import.emptyCell": "Vazio",
  "Import.problem": "Problema",
  "Import.more": {
    "one": "e mais {count}",
    "many": "e mais {count}",
    "other": "e mais {count}",
  },
  "Import.noValid": "Todas as linhas têm um problema. Corrija o arquivo ou mude as colunas.",
  "Import.allSkipped": "Todas as linhas foram puladas, então nada seria importado.",
  "Import.review": "Confira as linhas",
  "Import.reviewTable": "As linhas do arquivo",
  "Import.toImport": {
    "one": "{count} para importar",
    "many": "{count} para importar",
    "other": "{count} para importar",
  },
  "Import.skipped": {
    "one": "{count} pulada",
    "many": "{count} puladas",
    "other": "{count} puladas",
  },
  "Import.filter": "Quais linhas",
  "Import.filterAll": "Todas",
  "Import.filterToImport": "Para importar",
  "Import.filterSkipped": "Puladas",
  "Import.reviewNone": "Nenhuma linha aqui.",
  "Import.status": "Status",
  "Import.willImport": "Será importada",
  "Import.keep": "Importar mesmo assim",
  "Import.keepLine": "Importar mesmo assim, linha {line}",
  "Import.choiceLine": "{field}, linha {line}",
  "Import.showMore": {
    "one": "Mostrar mais {count}",
    "many": "Mostrar mais {count}",
    "other": "Mostrar mais {count}",
  },
  "Import.committing": "Importando…",
  "Import.leave": "Você pode sair desta página. A importação continua.",
  "Import.leftOut": {
    "one": "{count} linha ficou de fora por causa de um problema.",
    "many": "{count} linhas ficaram de fora por causa de problemas.",
    "other": "{count} linhas ficaram de fora por causa de problemas.",
  },
  "Import.saveFailed": "Nada foi importado",
  "Import.importAnother": "Importar outro arquivo",
  "Import.undo": "Desfazer a importação",
  "Import.undoing": "Desfazendo…",
  "Import.cancel": "Cancelar",
  "Import.cancelImport": "Cancelar a importação",
  "Import.cancelling": "Cancelando…",
  "Import.cancelTitle": "Cancelar esta importação?",
  "Import.cancelText": "O arquivo e a prévia dele são excluídos. Nada dele foi salvo.",
  "Import.cancelKeep": "Manter",
  "Import.undone": "Importação desfeita",
  "Import.gone": "Esta importação não existe mais",
  "Import.goneText": "Um arquivo que nunca foi importado é removido depois de um dia.",
  "Import.keptUntil": "Seu arquivo e suas escolhas ficam guardados até {time}.",
  "WaitingImport.title": "Sua importação está esperando",
  "WaitingImport.text": "{file} está pronto para importar.",
  "WaitingImport.open": "Continuar a importação",
  "Import.viewer":
    "Você é leitor em {group}. Peça a um administrador ou ao dono o papel de editor.",
  "Import.offline": "Você está offline. É preciso conexão para importar um arquivo.",
  "Import.failed": "Algo deu errado e nada mudou. Tente de novo.",
  "ImportNotes.title": "Importar notas",
  "ImportNotes.fieldTitle": "Título",
  "ImportNotes.fieldBody": "Texto",
  "ImportNotes.submit": {
    "one": "Importar {count} nota",
    "many": "Importar {count} notas",
    "other": "Importar {count} notas",
  },
  "ImportNotes.committing": {
    "one": "Importando {count} nota…",
    "many": "Importando {count} notas…",
    "other": "Importando {count} notas…",
  },
  "ImportNotes.committingUncounted": "Importando as notas…",
  "ImportNotes.committed": {
    "one": "{count} nota importada",
    "many": "{count} notas importadas",
    "other": "{count} notas importadas",
  },
  "ImportNotes.undoTitle": {
    "one": "Excluir {count} nota desta importação?",
    "many": "Excluir as {count} notas desta importação?",
    "other": "Excluir as {count} notas desta importação?",
  },
  "ImportNotes.undoText": {
    "one":
      "Elas vão para as notas excluídas, onde qualquer pessoa do grupo pode restaurá-las por {count} dia. As notas que você editou depois da importação também são excluídas.",
    "many":
      "Elas vão para as notas excluídas, onde qualquer pessoa do grupo pode restaurá-las por {count} dias. As notas que você editou depois da importação também são excluídas.",
    "other":
      "Elas vão para as notas excluídas, onde qualquer pessoa do grupo pode restaurá-las por {count} dias. As notas que você editou depois da importação também são excluídas.",
  },
  "ImportNotes.undoConfirm": {
    "one": "Excluir {count} nota",
    "many": "Excluir {count} notas",
    "other": "Excluir {count} notas",
  },
  "ImportNotes.undone": {
    "one": "{count} nota foi para as notas excluídas.",
    "many": "{count} notas foram para as notas excluídas.",
    "other": "{count} notas foram para as notas excluídas.",
  },
  "ImportNotes.showRemoved": "Mostrar notas excluídas",
  "ImportNotes.goTo": "Ir para as notas",
  "ImportNotes.viewerTitle": "Você não pode importar notas aqui",
} satisfies Catalog
