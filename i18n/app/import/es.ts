import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupImport.notes": {
    "one": "{count} nota",
    "many": "{count} notas",
    "other": "{count} notas",
  },
  "GroupImport.tags": {
    "one": "{count} etiqueta",
    "many": "{count} etiquetas",
    "other": "{count} etiquetas",
  },
  "GroupImport.settings": "ajustes",
  "GroupImport.newerVersion":
    "Este archivo viene de una versión más nueva de la app. Actualiza la app o vuelve a exportar desde la misma versión.",
  "GroupImport.notExport": "Este no es un archivo de exportación de grupo.",
  "GroupImport.tooLarge": "El archivo ocupa más de {size} MB.",
  "GroupImport.uploading": "Subiendo el archivo…",
  "GroupImport.checking": "Revisando el archivo…",
  "GroupImport.contains": "Contiene: {contents}.",
  "GroupImport.skipped": "No se importará, porque está desactivado en esta app: {contents}.",
  "GroupImport.refused": "Este archivo no se puede importar. No se guardó nada.",
  "GroupImport.unchecked": "No pudimos revisar el archivo.",
  "GroupImport.title": "Importar un grupo",
  "GroupImport.back": "Volver a los grupos",
  "GroupImport.intro":
    "Crea un grupo nuevo a partir de un archivo exportado. Los archivos adjuntos no se restaurarán. Tus grupos actuales no cambian.",
  "GroupImport.offlineTitle": "Estás sin conexión",
  "GroupImport.offline":
    "Necesitas conexión para revisar e importar un archivo. Tu archivo sigue seleccionado.",
  "GroupImport.file": "Archivo exportado",
  "GroupImport.fileHint": "Un archivo .json exportado de un grupo, de hasta {size} MB.",
  "GroupImport.fileHintAnySize": "Un archivo .json exportado de un grupo, de cualquier tamaño.",
  "GroupImport.browse": "Elegir un archivo",
  "GroupImport.chooseAnother": "Elegir otro archivo",
  "GroupImport.retry": "Reintentar",
  "GroupImport.uncertain":
    "No pudimos confirmar la importación. Es posible que «{name}» ya esté en tus grupos.",
  "GroupImport.checkGroups": "Revisar grupos",
  "GroupImport.uncheckedHint": "Revisa tu conexión y vuelve a intentarlo. No se guardó nada.",
  "GroupImport.more": {
    "one": "y {count} más",
    "many": "y {count} más",
    "other": "y {count} más",
  },
  "GroupImport.planTitle": "Este archivo es demasiado grande para el plan de un grupo nuevo",
  "GroupImport.plan": {
    "one":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} nota. Este archivo tiene {notes}.",
    "many":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} notas. Este archivo tiene {notes}.",
    "other":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} notas. Este archivo tiene {notes}.",
  },
  "GroupImport.planNotes": {
    "one":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} nota. Este archivo tiene más.",
    "many":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} notas. Este archivo tiene más.",
    "other":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} notas. Este archivo tiene más.",
  },
  "GroupImport.planMembers": {
    "one":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} miembro. Este archivo tiene más.",
    "many":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} miembros. Este archivo tiene más.",
    "other":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} miembros. Este archivo tiene más.",
  },
  "GroupImport.planFiles": {
    "one":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} archivo. Este archivo tiene más.",
    "many":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} archivos. Este archivo tiene más.",
    "other":
      "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {count} archivos. Este archivo tiene más.",
  },
  "GroupImport.planStorage":
    "Un grupo nuevo empieza en el plan gratuito, que admite como máximo {size} MB de archivos. Este archivo tiene más.",
  "GroupImport.failed": "La importación se detuvo y no se guardó nada. Vuelve a intentarlo.",
  "GroupImport.name": "Nombre",
  "GroupImport.importing": "Importando…",
  "GroupImport.submit": "Importar grupo",
  "GroupImport.imported": "Grupo importado",
  "GroupImport.importedBody": "Se importaron {contents} en «{name}».",
  "GroupImport.nameInvalid": "Ponle al grupo un nombre de 1 a 100 caracteres.",
  "Import.title": "Importación",
  "Import.file": "Archivo",
  "Import.fileHint":
    "Un archivo {types}, de hasta {size} MB y {rows} filas. La primera fila puede nombrar las columnas.",
  "Import.optionsFirst": "Primero completa los campos de arriba.",
  "Import.browse": "Elegir un archivo",
  "Import.tooLarge": "{name} ocupa más de {size} MB.",
  "Import.wrongType": "{name} no es un archivo {types}.",
  "Import.uploading": "Subiendo {file}…",
  "Import.uploadFailed": "No se pudo subir el archivo. Inténtalo de nuevo.",
  "Import.recent": "Tus importaciones recientes",
  "Import.statusReading": "Leyendo",
  "Import.statusReady": "Columnas por relacionar",
  "Import.statusRefused": "Aún sin importar",
  "Import.statusFailed": "Falló",
  "Import.statusNeedsInput": "Necesita tu respuesta",
  "Import.statusCommitting": "Importando",
  "Import.statusCommitted": "Importado",
  "Import.statusUndone": "Deshecho",
  "Import.reading": "Leyendo {file}…",
  "Import.readFailed": "No se pudo leer este archivo",
  "Import.chooseAnother": "Elegir otro archivo",
  "Import.needsInput": "Este archivo necesita algo más de ti",
  "Import.needsInputNoForm": "Este archivo no se puede leer aquí. Elige otro archivo.",
  "Import.readAgain": "Leer de nuevo",
  "Import.readingAgain": "Leyendo de nuevo…",
  "Import.match": "Relaciona las columnas",
  "Import.checked": {
    "one": "Se puede importar {valid} de {count} fila.",
    "many": "Se pueden importar {valid} de {count} filas.",
    "other": "Se pueden importar {valid} de {count} filas.",
  },
  "Import.further": "Más abajo en el archivo",
  "Import.line": "Línea",
  "Import.emptyCell": "Vacío",
  "Import.problem": "Problema",
  "Import.more": {
    "one": "y {count} más",
    "many": "y {count} más",
    "other": "y {count} más",
  },
  "Import.noValid": "Todas las filas tienen un problema. Corrige el archivo o cambia las columnas.",
  "Import.allSkipped": "Se omiten todas las filas, así que no se importaría nada.",
  "Import.review": "Revisa las filas",
  "Import.reviewTable": "Las filas del archivo",
  "Import.toImport": {
    "one": "{count} para importar",
    "many": "{count} para importar",
    "other": "{count} para importar",
  },
  "Import.skipped": {
    "one": "{count} omitida",
    "many": "{count} omitidas",
    "other": "{count} omitidas",
  },
  "Import.filter": "Qué filas",
  "Import.filterAll": "Todas",
  "Import.filterToImport": "Para importar",
  "Import.filterSkipped": "Omitidas",
  "Import.reviewNone": "No hay filas aquí.",
  "Import.status": "Estado",
  "Import.willImport": "Se importará",
  "Import.keep": "Importar igualmente",
  "Import.keepLine": "Importar igualmente, línea {line}",
  "Import.choiceLine": "{field}, línea {line}",
  "Import.showMore": {
    "one": "Mostrar {count} más",
    "many": "Mostrar {count} más",
    "other": "Mostrar {count} más",
  },
  "Import.committing": "Importando…",
  "Import.leave": "Puedes salir de esta página. La importación sigue.",
  "Import.leftOut": {
    "one": "{count} fila se dejó fuera por un problema.",
    "many": "{count} filas se dejaron fuera por problemas.",
    "other": "{count} filas se dejaron fuera por problemas.",
  },
  "Import.saveFailed": "No se importó nada",
  "Import.importAnother": "Importar otro archivo",
  "Import.undo": "Deshacer la importación",
  "Import.undoing": "Deshaciendo…",
  "Import.cancel": "Cancelar",
  "Import.cancelImport": "Cancelar la importación",
  "Import.cancelling": "Cancelando…",
  "Import.cancelTitle": "¿Cancelar esta importación?",
  "Import.cancelText": "Se borran el archivo y su vista previa. No se guardó nada de él.",
  "Import.cancelKeep": "Conservarla",
  "Import.undone": "Importación deshecha",
  "Import.gone": "Esta importación ya no existe",
  "Import.goneText": "Un archivo que nunca se importó se borra al cabo de un día.",
  "Import.keptUntil": "Tu archivo y tus elecciones se guardan hasta el {time}.",
  "WaitingImport.title": "Tu importación está esperando",
  "WaitingImport.text": "{file} está listo para importar.",
  "WaitingImport.open": "Continuar la importación",
  "Import.viewer":
    "En {group} tienes el rol de lector. Pide a un administrador o al propietario el rol de editor.",
  "Import.offline": "No tienes conexión. Necesitas conexión para importar un archivo.",
  "Import.failed": "Algo salió mal y no cambió nada. Inténtalo de nuevo.",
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
  "ImportNotes.committingUncounted": "Importando las notas…",
  "ImportNotes.committed": {
    "one": "{count} nota importada",
    "many": "{count} notas importadas",
    "other": "{count} notas importadas",
  },
  "ImportNotes.undoTitle": {
    "one": "¿Eliminar la nota de esta importación?",
    "many": "¿Eliminar las {count} notas de esta importación?",
    "other": "¿Eliminar las {count} notas de esta importación?",
  },
  "ImportNotes.undoText": {
    "one":
      "Pasan a las notas eliminadas, donde cualquiera del grupo puede restaurarlas durante {count} día. Las notas que editaste después de la importación también se eliminan.",
    "many":
      "Pasan a las notas eliminadas, donde cualquiera del grupo puede restaurarlas durante {count} días. Las notas que editaste después de la importación también se eliminan.",
    "other":
      "Pasan a las notas eliminadas, donde cualquiera del grupo puede restaurarlas durante {count} días. Las notas que editaste después de la importación también se eliminan.",
  },
  "ImportNotes.undoConfirm": {
    "one": "Eliminar {count} nota",
    "many": "Eliminar {count} notas",
    "other": "Eliminar {count} notas",
  },
  "ImportNotes.undone": {
    "one": "{count} nota pasó a las notas eliminadas.",
    "many": "{count} notas pasaron a las notas eliminadas.",
    "other": "{count} notas pasaron a las notas eliminadas.",
  },
  "ImportNotes.showRemoved": "Mostrar notas eliminadas",
  "ImportNotes.goTo": "Ir a las notas",
  "ImportNotes.viewerTitle": "No puedes importar notas aquí",
} satisfies Catalog
